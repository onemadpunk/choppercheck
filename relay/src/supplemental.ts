import { REGIONS } from './relay';

export const SUPPLEMENTAL_MAX_BYTES = 750_000;
export const SUPPLEMENTAL_RETENTION_MS = 600_000;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export interface SupplementalFeed { source: 'adsbhub' | 'opensky' | 'adsb.fi' | 'airplanes.live'; collectedAt: number; ac: any[]; remainingCredits?: number }
export interface SupplementalState { sentAt: number; receivedAt: number; feeds: SupplementalFeed[]; radixwaveResult?: unknown; airplanesResult?: unknown }
export class IngestError extends Error { constructor(message: string, public status: number) { super(message); } }

/** OpenSky's later licence reply does not permit this free public integration.
 * Accept older signed envelope versions without publishing or retaining that source.
 */
export function activeSupplementalState(state: SupplementalState | undefined): SupplementalState | undefined {
  return state && { ...state, feeds: state.feeds.filter(feed => feed.source !== 'opensky') };
}

/** Only the Pi has the signing key. The Worker holds a public verifier, never provider credentials. */
export async function readSupplemental(request: Request, publicKey: string | undefined, now: number): Promise<SupplementalState> {
  if (!publicKey) throw new IngestError('Supplemental collector not configured', 503);
  const signature = request.headers.get('X-ChopperCheck-Signature') ?? '';
  if (!/^[A-Za-z0-9+/]{86}==$/.test(signature)) throw new IngestError('Invalid signature', 401);
  if (Number(request.headers.get('Content-Length')) > SUPPLEMENTAL_MAX_BYTES) throw new IngestError('Payload too large', 413);
  const reader = request.body?.getReader();
  if (!reader) throw new IngestError('Missing payload', 400);
  const chunks: Uint8Array[] = []; let length = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    length += value.byteLength;
    if (length > SUPPLEMENTAL_MAX_BYTES) { await reader.cancel(); throw new IngestError('Payload too large', 413); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  let verified = false;
  try {
    const decode = (v: string) => Uint8Array.from(atob(v), c => c.charCodeAt(0));
    const key = await crypto.subtle.importKey('spki', decode(publicKey), 'Ed25519', false, ['verify']);
    verified = await crypto.subtle.verify('Ed25519', key, decode(signature), bytes);
  } catch { /* Reject malformed credentials without returning their values. */ }
  if (!verified) throw new IngestError('Invalid signature', 401);
  let body: any;
  try { body = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw new IngestError('Invalid JSON', 400); }
  if (body?.version !== 1 || !finite(body.sentAt) || Math.abs(now - body.sentAt) > 30_000 ||
    !Array.isArray(body.feeds) || body.feeds.length > 3) throw new IngestError('Invalid collector envelope', 400);
  const seen = new Set<string>();
  const feeds: SupplementalFeed[] = body.feeds.map((feed: any) => {
    if (!feed || !['adsbhub', 'opensky', 'adsb.fi'].includes(feed.source) || seen.has(feed.source) ||
      !finite(feed.collectedAt) || feed.collectedAt > now + 30_000 || now - feed.collectedAt > SUPPLEMENTAL_RETENTION_MS ||
      !Array.isArray(feed.ac) || feed.ac.length > 2000) throw new IngestError('Invalid supplemental feed', 400);
    seen.add(feed.source);
    const unique = new Map<string, any>();
    for (const a of feed.ac) {
      if (!a || !/^[0-9a-f]{6}$/i.test(a.hex) || !finite(a.lat) || Math.abs(a.lat) > 90 ||
        !finite(a.lon) || Math.abs(a.lon) > 180 || !finite(a.observedAt) || a.observedAt > now + 5_000 ||
        a.observedAt > feed.collectedAt + 5_000 || now - a.observedAt > SUPPLEMENTAL_RETENTION_MS) continue;
      const clean: any = { hex: a.hex.toLowerCase(), lat: a.lat, lon: a.lon, observedAt: a.observedAt };
      for (const field of ['flight', 'r', 't', 'ownOp']) {
        if (typeof a[field] === 'string' && a[field].length <= (field === 'ownOp' ? 100 : 16) && !/[\x00-\x1f]/.test(a[field])) clean[field] = a[field];
      }
      for (const [field, min, max] of [['alt_baro', -2000, 100000], ['alt_geom', -2000, 100000], ['gs', 0, 1500],
        ['track', 0, 360], ['baro_rate', -20000, 20000], ['geom_rate', -20000, 20000]] as const) {
        if (finite(a[field]) && a[field] >= min && a[field] <= max) clean[field] = a[field];
      }
      if (a.alt_baro === 'ground') clean.alt_baro = 'ground';
      if (a.category === 'A7') clean.category = 'A7';
      if (typeof a.squawk === 'string' && /^[0-7]{4}$/.test(a.squawk)) clean.squawk = a.squawk;
      const prior = unique.get(clean.hex);
      if (!prior || clean.observedAt > prior.observedAt) unique.set(clean.hex, clean);
    }
    return { source: feed.source, collectedAt: feed.collectedAt, ac: [...unique.values()],
      ...(finite(feed.remainingCredits) && feed.remainingCredits >= 0 ? { remainingCredits: Math.floor(feed.remainingCredits) } : {}) };
  });
  return activeSupplementalState({ sentAt: body.sentAt, receivedAt: now, feeds,
    ...(body.radixwaveResult && typeof body.radixwaveResult === 'object' ? { radixwaveResult: body.radixwaveResult } : {}),
    ...(body.airplanesResult && typeof body.airplanesResult === 'object' ? { airplanesResult: body.airplanesResult } : {}) })!;
}

function distanceNm(lat: number, lon: number, lat2: number, lon2: number) {
  const rad = Math.PI / 180;
  const a = Math.sin((lat2 - lat) * rad / 2) ** 2 + Math.cos(lat * rad) * Math.cos(lat2 * rad) * Math.sin((lon2 - lon) * rad / 2) ** 2;
  return 3440.065 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function supplementalHealth(state: SupplementalState | undefined, now: number) {
  state = activeSupplementalState(state);
  return { lastUploadAt: state?.receivedAt ?? null, uploadAgeSeconds: state ? Math.max(0, (now - state.receivedAt) / 1000) : null,
    disabledSources: ['opensky'],
    sources: Object.fromEntries((state?.feeds ?? []).map(f => [f.source, { collectedAt: f.collectedAt,
      status: now - state!.receivedAt <= 30_000 && now - f.collectedAt <= sourceMaxAge(f.source) ? 'ok' : 'stale',
      collectionAgeSeconds: Math.max(0, (now - f.collectedAt) / 1000), aircraft: f.ac.length,
      ...(f.remainingCredits === undefined ? {} : { remainingCredits: f.remainingCredits }) }])) };
}

const sourceMaxAge = (source: string) => source === 'opensky' ? 180_000 : source === 'adsb.fi' ? 75_000 : 45_000;

/** Generate a current envelope, but derive every aircraft's age from its original position time. */
export function supplementRegion(base: any, state: SupplementalState | undefined, regionId: string, now: number) {
  state = activeSupplementalState(state);
  if (!state || now - state.receivedAt > SUPPLEMENTAL_RETENTION_MS) return base;
  const region = REGIONS[regionId]; if (!region) return base;
  const feeds = [...(base?.feeds ?? [])];
  const metadata = new Map<string, any>();
  for (const f of feeds) for (const a of f.ac ?? []) if (a.hex) metadata.set(a.hex.toLowerCase(), a);
  const degraded: string[] = [];
  const healthy = new Set<string>();
  for (const f of state.feeds) {
    if (now - f.collectedAt > SUPPLEMENTAL_RETENTION_MS) continue;
    if (now - state.receivedAt > 30_000 || now - f.collectedAt > sourceMaxAge(f.source)) degraded.push(f.source);
    else healthy.add(f.source);
    const ac = f.ac.filter(a => now - a.observedAt <= SUPPLEMENTAL_RETENTION_MS &&
      distanceNm(region.lat, region.lon, a.lat, a.lon) <= region.radiusNm).map(a => {
      const { observedAt, ...raw } = a; const identity = metadata.get(a.hex);
      for (const key of ['r', 't', 'category', 'ownOp']) if (!raw[key] && identity?.[key]) raw[key] = identity[key];
      return { ...raw, seen_pos: Math.max(0, (now - observedAt) / 1000) };
    });
    // The cloud and Pi can supply the same provider. Pool original observation times,
    // keeping one source entry; never let a stale Pi snapshot replace a fresher cloud fix.
    const index = feeds.findIndex(feed => feed.source === f.source);
    if (index >= 0) {
      const existing = feeds.splice(index, 1)[0];
      const existingTime = finite(existing.now) ? (existing.now > 1e12 ? existing.now : existing.now * 1000) : 0;
      if (existingTime <= now + 5_000 && now - existingTime <= sourceMaxAge(f.source)) healthy.add(f.source);
      const merged = new Map<string, any>();
      for (const a of existing.ac ?? []) {
        if (!finite(existing.now) || !finite(a.seen_pos) || a.seen_pos < 0 || !a.hex) continue;
        merged.set(a.hex.toLowerCase(), { ...a, seen_pos: Math.max(0, (now - existingTime) / 1000 + a.seen_pos) });
      }
      for (const a of ac) {
        const prior = merged.get(a.hex);
        const latest = !prior || a.seen_pos < prior.seen_pos ? { ...a } : { ...prior };
        for (const key of ['flight', 'r', 't', 'category', 'ownOp']) if (!latest[key]) latest[key] = a[key] || prior?.[key];
        merged.set(a.hex, latest);
      }
      ac.splice(0, ac.length, ...merged.values());
    }
    feeds.push({ source: f.source, now, ac, total: ac.length, collectedAt: f.collectedAt,
      attribution: f.source === 'adsbhub' ? 'ADSBHub contributors (adsbhub.org); aircraft metadata: adsbdb / PlaneBase' :
        f.source === 'airplanes.live' ? 'Airplanes.live contributors (https://airplanes.live/)' :
        f.source === 'adsb.fi' ? 'adsb.fi contributors (https://adsb.fi/)' :
        'OpenSky Network (opensky-network.org), Schäfer et al., IPSN 2014; aircraft metadata: adsbdb / PlaneBase' });
  }
  if (!feeds.length) return base;
  const unavailableSources = [...new Set([...(base?.unavailableSources ?? []), ...degraded])].filter(source => !healthy.has(source));
  return { ...base, ac: [], now: Math.max(...feeds.map(f => f.now)), total: feeds.reduce((n, f) => n + f.ac.length, 0),
    source: feeds.map(f => f.source).join(' + '), attribution: feeds.map(f => f.attribution).join(' · '), feeds,
    region: regionId, feedAvailable: base?.feedAvailable === true || state.feeds.some(f => !degraded.includes(f.source)),
    partial: !base || base.partial || unavailableSources.length > 0, unavailableSources };
}

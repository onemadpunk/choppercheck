import type { AircraftTarget } from '../types/radar';
import { decodeAircraftType } from '../data/aircraftDecoder';
import { AIRCRAFT_CORRECTIONS } from '../data/aircraftCorrections';

export interface AircraftReference {
  hex: string;
  registration?: string;
  typeCode?: string;
  typeFullName?: string;
  operator?: string;
  sourceName: string;
  sourceUrl: string;
  checkedAt: string;
  validUntil?: string;
}
interface Manifest {
  schemaVersion: number; fetchedAt: string; shards: string[];
  source: { label: string; url: string; revision: string; updatedAt: string };
}
const references = new Map<string, AircraftReference>();
const pending = new Map<string, Promise<void>>();
const loaded = new Map<string, number>();
let manifestPromise: Promise<Manifest | null> | null = null;
let manifestExpires = 0;
const HEX = /^[0-9A-F]{6}$/;
const text = (v: unknown) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 160) : undefined;

export function getAircraftReference(hex: string, now = Date.now()): AircraftReference | undefined {
  const key = hex.toUpperCase();
  const correction = AIRCRAFT_CORRECTIONS[key as keyof typeof AIRCRAFT_CORRECTIONS];
  if (correction && now >= Date.parse(correction.checkedAt) && now < Date.parse(correction.validUntil)) return correction;
  const reference = references.get(key);
  return reference && now < Date.parse(reference.validUntil!) ? reference : undefined;
}

/** Only same-origin static identity files. A selected aircraft loads one small shard, not the database. */
export async function loadAircraftReference(hex: string, fetcher: typeof fetch = fetch): Promise<AircraftReference | undefined> {
  const key = hex.toUpperCase();
  if (!HEX.test(key)) return undefined;
  const known = getAircraftReference(key);
  if (known) return known;
  const now = Date.now();
  if (!manifestPromise || now >= manifestExpires) {
    manifestExpires = now + 5 * 60_000;
    manifestPromise = (async () => {
      try {
        const res = await fetcher('/aircraft-directory/manifest.json', { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return null;
        const m = await res.json() as Manifest;
        if (m.schemaVersion !== 1 || !/^[a-f0-9]{40}$/.test(m.source?.revision) || !Array.isArray(m.shards)
          || !Number.isFinite(Date.parse(m.source.updatedAt))) return null;
        return m;
      } catch { return null; }
    })();
  }
  const manifest = await manifestPromise;
  if (!manifest) return undefined;
  const prefix = key.slice(0, 3);
  if (!manifest.shards.includes(prefix)) return undefined;
  const shardKey = `${manifest.source.revision}/${prefix}`;
  if ((loaded.get(shardKey) ?? 0) > now) return getAircraftReference(key);
  if (!pending.has(shardKey)) {
    const task = (async () => {
      try {
        const res = await fetcher(`/aircraft-directory/${shardKey}.json`, { signal: AbortSignal.timeout(8000) });
        if (!res.ok) return;
        const rows = await res.json();
        for (const [suffix, row] of Object.entries(rows)) {
          if (!/^[A-F0-9]{3}$/.test(suffix) || !Array.isArray(row)) continue;
          const registration = text(row[0]), typeCode = text(row[1]);
          if (!registration && !typeCode) continue;
          references.set(prefix + suffix, { hex: prefix + suffix, registration, typeCode,
            typeFullName: text(row[2]) || (typeCode ? decodeAircraftType(typeCode).fullName : undefined),
            sourceName: 'Mictronics aircraft database', sourceUrl: 'https://github.com/Mictronics/aircraft-database',
            checkedAt: manifest.source.updatedAt, validUntil: new Date(now + 24 * 3600_000).toISOString() });
        }
        loaded.set(shardKey, now + 24 * 3600_000);
        if (references.size > 30_000) {
          for (const oldKey of references.keys()) { if (references.size <= 25_000) break; references.delete(oldKey); }
          loaded.clear();
        }
      } catch { /* A missing directory must never interrupt aircraft positions. */ }
    })().finally(() => pending.delete(shardKey));
    pending.set(shardKey, task);
  }
  await pending.get(shardKey);
  return getAircraftReference(key);
}

/** Fill gaps only. A reference cannot override a reported identity or change any observation field. */
export function applyAircraftReference(flight: AircraftTarget, reference = getAircraftReference(flight.hex)): AircraftTarget {
  if (!reference || reference.hex.toUpperCase() !== flight.hex.toUpperCase()) return flight;
  if (reference.validUntil && Date.now() >= Date.parse(reference.validUntil)) return flight;
  const normalReg = (reg: string) => reg.replace(/[-\s]/g, '').toUpperCase();
  if (flight.registration !== 'Unknown' && reference.registration && normalReg(flight.registration) !== normalReg(reference.registration)) return flight;
  if (flight.typeCode !== 'ACFT' && reference.typeCode && flight.typeCode !== reference.typeCode) return flight;
  const fields: string[] = [];
  const out = { ...flight };
  if (flight.registration === 'Unknown' && reference.registration) { out.registration = reference.registration; fields.push('registration'); }
  if (flight.typeCode === 'ACFT' && reference.typeCode) {
    const decoded = decodeAircraftType(reference.typeCode, reference.typeFullName);
    out.typeCode = decoded.code; out.typeFullName = reference.typeFullName || decoded.fullName;
    out.isRotary = flight.isRotary || decoded.isRotary;
    if (out.isRotary && out.category === 'commercial_fixed_wing') out.category = 'offshore_heli';
    fields.push('type');
  }
  if (flight.typeCode === 'ACFT' && !reference.typeCode && reference.typeFullName) {
    out.typeFullName = reference.typeFullName; fields.push('model');
  }
  if (flight.operator === 'Operator not reported' && reference.operator) { out.operator = reference.operator; fields.push('operator'); }
  if (fields.length) out.identityReference = { sourceName: reference.sourceName, sourceUrl: reference.sourceUrl,
    checkedAt: reference.checkedAt, fields };
  return out;
}

export function resetAircraftDirectory() {
  references.clear(); loaded.clear(); pending.clear(); manifestPromise = null; manifestExpires = 0;
}

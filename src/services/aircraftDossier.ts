import { loadAircraftReference, type AircraftReference } from './aircraftDirectory';

export interface EnrichedAircraftDossier {
  reference?: AircraftReference;
  metadataReference?: AircraftReference;
  registration?: string;
  typeCode?: string;
  operator?: string;
  photoUrl?: string;
  photoLink?: string;
  photographer?: string;
  photoSource?: string;
  photoStatus?: 'available' | 'missing' | 'unavailable';
  manufacturer?: string;
  fullTypeModel?: string;
  registeredOwner?: string;
  ownerCountry?: string;
  airlineName?: string;
  origin?: {
    icao: string;
    iata?: string;
    name: string;
    city?: string;
    country?: string;
    lat?: number;
    lon?: number;
  };
  destination?: {
    icao: string;
    iata?: string;
    name: string;
    city?: string;
    country?: string;
    lat?: number;
    lon?: number;
  };
}

const dossierCache = new Map<string, { value: EnrichedAircraftDossier; expires: number }>();
const safeUrl = (v: unknown): string | undefined => {
  try { const u = new URL(String(v)); return u.protocol === 'https:' ? u.href : undefined; } catch { return undefined; }
};
const normalReg = (v: string) => v.replace(/[-\s]/g, '').toUpperCase();
export const resetAircraftDossiers = () => dossierCache.clear();

export async function fetchAircraftDossier(
  hex: string,
  callsign: string,
  registration: string,
  signal: AbortSignal,
  onProgress?: (partial: EnrichedAircraftDossier) => void,
  reportedTypeCode?: string
): Promise<EnrichedAircraftDossier> {
  const cacheKey = `${hex}:${callsign}:${registration}:${reportedTypeCode || ''}`;
  const cached = dossierCache.get(cacheKey);
  if (cached && cached.expires > Date.now()) return cached.value;

  const result: EnrichedAircraftDossier = {};
  // Aborted lookups are never cached. Errors back off briefly; a missing result must not become
  // "no photo, no route" for the rest of the visit.
  let incomplete = false;
  const report = () => {
    if (!signal.aborted) onProgress?.({ ...result });
  };
  const cleanHex = hex.trim().toLowerCase();
  const cleanCallsign = callsign.trim().toUpperCase();
  const cleanReg = registration && registration !== 'Unknown' ? registration.trim().toUpperCase() : '';
  const request = (url: string) => fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
  let photoFailed = false;
  let backupPhoto: string | undefined;
  const applyPhoto = (data: any) => {
    const photo = data?.photos?.[0];
    const image = safeUrl(photo?.thumbnail_large?.src || photo?.thumbnail?.src);
    const link = safeUrl(photo?.link);
    if (image && link && typeof photo.photographer === 'string' && photo.photographer.trim()) {
      result.photoUrl = image; result.photoLink = link; result.photographer = photo.photographer;
      result.photoSource = 'Planespotters.net'; result.photoStatus = 'available'; report();
    }
  };

  const tasks: Promise<void>[] = [];

  // 1. Start the hex photo in parallel. Registration fallback waits for identity resolution below.
  tasks.push(
    (async () => {
      try {
        const res = await request(`https://api.planespotters.net/pub/photos/hex/${encodeURIComponent(cleanHex)}`);
        if (!res.ok && res.status !== 404) { incomplete = true; photoFailed = true; }
        if (res.ok) applyPhoto(await res.json());
      } catch {
        incomplete = true; photoFailed = true;
      }
    })()
  );

  // 2. Our shared static directory first, then independent metadata/backup photo from ADSBDB.
  tasks.push(
    (async () => {
      const reference = await loadAircraftReference(cleanHex);
      if (reference && (!cleanReg || !reference.registration || normalReg(cleanReg) === normalReg(reference.registration))
          && (!reportedTypeCode || !reference.typeCode || reference.typeCode === reportedTypeCode)) {
        result.reference = reference;
        result.registration = reference.registration;
        result.typeCode = reference.typeCode;
        result.fullTypeModel = reference.typeFullName;
        result.operator = reference.operator;
        report();
      }
      try {
        const res = await request(`https://api.adsbdb.com/v0/aircraft/${encodeURIComponent(cleanHex)}`);
        if (!res.ok) {
          if (res.status !== 404) incomplete = true;
          return;
        }
        const data = await res.json();
        const ac = data?.response?.aircraft;
        if (ac && typeof ac === 'object') {
          if (ac.mode_s && String(ac.mode_s).toLowerCase() !== cleanHex) return;
          if (reportedTypeCode && ac.icao_type && ac.icao_type !== reportedTypeCode) return;
          const resolvedReg = cleanReg || result.registration;
          if (resolvedReg && ac.registration && normalReg(String(ac.registration)) !== normalReg(resolvedReg)) return;
          if (result.typeCode && ac.icao_type && result.typeCode !== ac.icao_type) return;
          if (!result.registration && ac.registration) result.registration = String(ac.registration);
          if (!result.typeCode && ac.icao_type) result.typeCode = String(ac.icao_type);
          if (ac.manufacturer) result.manufacturer = String(ac.manufacturer);
          if (!result.fullTypeModel && ac.type) result.fullTypeModel = String(ac.type);
          if (ac.registered_owner) result.registeredOwner = String(ac.registered_owner);
          if (ac.registered_owner_country_name) result.ownerCountry = String(ac.registered_owner_country_name);
          backupPhoto = safeUrl(ac.url_photo_thumbnail || ac.url_photo);
          result.metadataReference = { hex: cleanHex.toUpperCase(), registration: ac.registration ? String(ac.registration) : undefined,
            typeCode: ac.icao_type ? String(ac.icao_type) : undefined, typeFullName: ac.type ? String(ac.type) : undefined, sourceName: 'ADSBDB aircraft reference',
            sourceUrl: 'https://www.adsbdb.com/', checkedAt: new Date().toISOString() };
          report();
        }
      } catch {
        incomplete = true;
      }
    })()
  );

  // 3. Published Origin -> Destination route from ADSBDB callsign endpoint
  if (cleanCallsign && cleanCallsign !== hex.toUpperCase()) {
    tasks.push(
      (async () => {
        try {
          const res = await request(`https://api.adsbdb.com/v0/callsign/${encodeURIComponent(cleanCallsign)}`);
          if (!res.ok) {
            if (res.status !== 404) incomplete = true;
            return;
          }
          const data = await res.json();
          const route = data?.response?.flightroute;
          if (route && typeof route === 'object') {
            if (route.airline?.name) result.airlineName = String(route.airline.name);
            if (route.origin?.icao_code) {
              result.origin = {
                icao: String(route.origin.icao_code),
                iata: route.origin.iata_code ? String(route.origin.iata_code) : undefined,
                name: String(route.origin.name || route.origin.icao_code),
                city: route.origin.municipality ? String(route.origin.municipality) : undefined,
                country: route.origin.country_name ? String(route.origin.country_name) : undefined,
                lat: typeof route.origin.latitude === 'number' ? route.origin.latitude : undefined,
                lon: typeof route.origin.longitude === 'number' ? route.origin.longitude : undefined,
              };
            }
            if (route.destination?.icao_code) {
              result.destination = {
                icao: String(route.destination.icao_code),
                iata: route.destination.iata_code ? String(route.destination.iata_code) : undefined,
                name: String(route.destination.name || route.destination.icao_code),
                city: route.destination.municipality ? String(route.destination.municipality) : undefined,
                country: route.destination.country_name ? String(route.destination.country_name) : undefined,
                lat: typeof route.destination.latitude === 'number' ? route.destination.latitude : undefined,
                lon: typeof route.destination.longitude === 'number' ? route.destination.longitude : undefined,
              };
            }
            report();
          }
        } catch {
          incomplete = true;
        }
      })()
    );
  }

  await Promise.allSettled(tasks);
  // A newly discovered registration must get its photo lookup, even when the feed had none.
  const photoReg = cleanReg || result.registration;
  if (!signal.aborted && !result.photoUrl && photoReg) {
    try {
      const res = await request(`https://api.planespotters.net/pub/photos/reg/${encodeURIComponent(photoReg)}`);
      if (res.ok) applyPhoto(await res.json());
      else if (res.status !== 404) { incomplete = true; photoFailed = true; }
    } catch { incomplete = true; photoFailed = true; }
  }
  if (!result.photoUrl && backupPhoto) {
    result.photoUrl = backupPhoto; result.photoLink = backupPhoto; result.photoSource = 'Airport-Data via ADSBDB';
  }
  result.photoStatus = result.photoUrl ? 'available' : photoFailed ? 'unavailable' : 'missing';
  if (!signal.aborted) {
    const entry = { value: result, expires: Date.now() + (incomplete ? 1 : result.photoUrl ? 30 : 5) * 60_000 };
    dossierCache.set(cacheKey, entry);
    if (result.registration) dossierCache.set(`${hex}:${callsign}:${result.registration}:${reportedTypeCode || ''}`, entry);
    while (dossierCache.size > 200) dossierCache.delete(dossierCache.keys().next().value!);
  }
  return result;
}


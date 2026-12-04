import type { FieldOperator, InstallationOrAirport } from '../types/radar';

export const INSTALLATION_FILTER_KEY = 'choppercheck_map_installations_v1';
export type InstallationFilter = {
  mode: 'all' | 'favourites' | 'companies';
  companies: FieldOperator[];
};

export const isOffshoreInstallation = (facility: InstallationOrAirport): boolean =>
  ['FPSO', 'Fixed Platform', 'Semi-Sub', 'Jack-Up'].includes(facility.assetType);

export function installationCompanies(facilities: InstallationOrAirport[]): FieldOperator[] {
  return [...new Set(facilities.filter(isOffshoreInstallation).map(f => f.fieldOperator))]
    .sort((a, b) => a.localeCompare(b));
}

export function parseInstallationFilter(raw: string | null, available: FieldOperator[]): InstallationFilter {
  const fallback: InstallationFilter = { mode: 'all', companies: [] };
  if (!raw) return fallback;
  try {
    const value = JSON.parse(raw);
    if (!value || !['all', 'favourites', 'companies'].includes(value.mode)) return fallback;
    return {
      mode: value.mode,
      companies: Array.isArray(value.companies)
        ? [...new Set(value.companies.filter((company: unknown): company is FieldOperator =>
          typeof company === 'string' && available.includes(company as FieldOperator)))] as FieldOperator[]
        : [],
    };
  } catch {
    return fallback;
  }
}

export function matchesInstallationFilter(
  facility: InstallationOrAirport, filter: InstallationFilter, favouriteIds: string[],
): boolean {
  // Shore bases, SAR locations and custom reference points remain available as context.
  if (!isOffshoreInstallation(facility) || filter.mode === 'all') return true;
  return filter.mode === 'favourites'
    ? favouriteIds.includes(facility.id)
    : filter.companies.includes(facility.fieldOperator);
}

export function filterMapInstallations(
  facilities: InstallationOrAirport[], filter: InstallationFilter, favouriteIds: string[],
  selected: InstallationOrAirport, singleRigFocus: boolean,
): InstallationOrAirport[] {
  return facilities.filter(facility => singleRigFocus
    ? facility.id === selected.id || facility.code.toUpperCase() === selected.primaryShoreBase.toUpperCase()
    : facility.id === selected.id || matchesInstallationFilter(facility, filter, favouriteIds));
}

type LabelCandidate = { id: string; x: number; y: number; width: number; priority: number };

// Greedy screen-space collision avoidance. Symbols stay visible even when names do not fit.
export function nonOverlappingFacilityLabels(candidates: LabelCandidate[]): Set<string> {
  const occupied: Array<{ left: number; right: number; top: number; bottom: number }> = [];
  const labels = new Set<string>();
  for (const candidate of [...candidates].sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id))) {
    const bounds = { left: candidate.x - candidate.width / 2, right: candidate.x + candidate.width / 2,
      top: candidate.y + 8, bottom: candidate.y + 32 };
    if (occupied.some(box => bounds.left < box.right && bounds.right > box.left && bounds.top < box.bottom && bounds.bottom > box.top)) continue;
    occupied.push(bounds);
    labels.add(candidate.id);
  }
  return labels;
}

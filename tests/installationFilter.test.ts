import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import { filterMapInstallations, installationCompanies, isOffshoreInstallation, nonOverlappingFacilityLabels, parseInstallationFilter } from '../src/utils/installationFilter';

const facilities = INSTALLATIONS_AND_AIRPORTS;
const companies = installationCompanies(facilities);
const selected = facilities.find(f => f.id === 'wos-glen-lyon-fpso')!;

test('multi-company installation selection preserves shore context and an explicitly selected outside rig', () => {
  const filter = { mode: 'companies' as const, companies: ['EnQuest' as const, 'Shell' as const] };
  const result = filterMapInstallations(facilities, filter, [], selected, false);
  assert.ok(result.some(f => f.fieldOperator === 'EnQuest'));
  assert.ok(result.some(f => f.fieldOperator === 'Shell'));
  assert.ok(result.some(f => f.assetType === 'SAR Base'));
  assert.ok(result.some(f => f.assetType === 'Norwegian Hub'));
  assert.ok(result.some(f => f.id === selected.id));
  assert.ok(result.filter(isOffshoreInstallation).every(f => f.id === selected.id || filter.companies.includes(f.fieldOperator as 'EnQuest' | 'Shell')));
  assert.ok(!companies.includes('HM Coastguard / SAR'));
  assert.ok(!companies.includes('Avinor / Norway Hub'));
});

test('favourites across different companies are displayed without replacing the saved list', () => {
  const favourites = ['apache-forties-charlie', 'uk-kraken-fpso'];
  const original = [...favourites];
  const result = filterMapInstallations(facilities, { mode: 'favourites', companies: [] }, favourites, selected, false);
  assert.deepEqual(result.filter(isOffshoreInstallation).map(f => f.id).sort(), [...favourites, selected.id].sort());
  assert.deepEqual(favourites, original);
});

test('empty favourites and empty company selection never silently reveal all installations', () => {
  for (const mode of ['favourites', 'companies'] as const) {
    const result = filterMapInstallations(facilities, { mode, companies: [] }, [], selected, false);
    assert.deepEqual(result.filter(isOffshoreInstallation).map(f => f.id), [selected.id]);
    assert.ok(result.some(f => f.assetType === 'UK Airport'));
  }
});

test('single-rig focus retains the existing selected rig and its shore base only', () => {
  const result = filterMapInstallations(facilities, { mode: 'all', companies: [] }, [], selected, true);
  assert.ok(result.some(f => f.id === selected.id));
  assert.ok(result.some(f => f.code === selected.primaryShoreBase));
  assert.ok(result.every(f => f.id === selected.id || f.code.toUpperCase() === selected.primaryShoreBase.toUpperCase()));
});

test('browser preferences accept valid multi-company choices and reject malformed or obsolete values', () => {
  assert.deepEqual(parseInstallationFilter('{"mode":"companies","companies":["bp","EnQuest","bp","Bristow",42]}', companies), { mode: 'companies', companies: ['bp', 'EnQuest'] });
  assert.deepEqual(parseInstallationFilter('{"mode":"favourites","companies":[]}', companies), { mode: 'favourites', companies: [] });
  for (const raw of [null, '{', 'null', '[]', '{"mode":"other"}']) {
    assert.deepEqual(parseInstallationFilter(raw, companies), { mode: 'all', companies: [] });
  }
});

test('dense names give the selected installation priority while leaving room for separate labels', () => {
  const labels = nonOverlappingFacilityLabels([
    { id: 'nearby', x: 105, y: 100, width: 130, priority: 0 },
    { id: 'selected', x: 100, y: 100, width: 120, priority: 1000 },
    { id: 'separate', x: 320, y: 100, width: 120, priority: 0 },
  ]);
  assert.deepEqual([...labels].sort(), ['selected', 'separate']);
});

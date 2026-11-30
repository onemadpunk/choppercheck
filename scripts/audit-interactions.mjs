// Isolated local-preference, export and offline checks against the deployed site.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const date = new Date().toISOString().slice(0, 10);
const root = resolve(`docs/audits/${date}-interactions`);
await mkdir(root, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const report = { startedAt: new Date().toISOString(), base: 'https://choppercheck.com', errors: [], checks: [] };
try {
  const context = await browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true });
  await context.addInitScript(() => { localStorage.setItem('choppercheck_wx_view_mode', 'detailed'); });
  const page = await context.newPage();
  page.on('pageerror', (error) => report.errors.push(error.message));
  await page.goto(`${report.base}/?new=0&rig=wos-glen-lyon-fpso`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(12_000);
  await page.getByRole('button', { name: 'Weather & Marine', exact: true }).click();
  await page.getByRole('button', { name: /Deck Restrictions \/ Hdg/ }).click();
  const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem('choppercheck_rig_overrides') || '{}')['wos-glen-lyon-fpso'] ?? null);
  const ceiling = page.getByLabel('Min Cloud Ceiling (ft)', { exact: true });
  await ceiling.fill('500');
  await page.waitForTimeout(300);
  const ceilingSaved = await stored();
  report.checks.push({ name: 'ceiling-only override', requested: 500, displayed: await ceiling.inputValue(), saved: ceilingSaved, passed: ceilingSaved?.minCeilingFt === 500 });
  for (const [label, value, field] of [['Max Pitch/Roll (±°)', '1', 'maxPitchRollDeg'], ['Max Inclination INC (°)', '1.5', 'maxInclinationDeg'], ['Max Heave SHR (m/s)', '0.4', 'maxShrMs']]) {
    const resetButton = page.getByRole('button', { name: 'Reset All', exact: true });
    if (await resetButton.isVisible()) await resetButton.click();
    const input = page.getByLabel(label, { exact: true });
    if (await input.count()) {
      await input.fill(value);
      await page.waitForTimeout(200);
      const saved = await stored();
      report.checks.push({ name: `${label} alone`, requested: value, displayed: await input.inputValue(), saved, passed: saved?.[field] === Number(value) });
    } else {
      report.checks.push({ name: `${label} alone`, passed: null, detail: 'Control not found; not tested.' });
    }
  }
  await page.getByLabel('Max Wind/Gust (kt)', { exact: true }).fill('40');
  await ceiling.fill('500');
  const combined = await stored();
  report.checks.push({ name: 'wind and ceiling together', saved: combined, passed: combined?.maxGustKts === 40 && combined?.minCeilingFt === 500 });
  await page.getByRole('button', { name: 'Reset All', exact: true }).click();
  const reset = await stored();
  report.checks.push({ name: 'reset overrides', saved: reset, passed: reset === null });
  await page.screenshot({ path: resolve(root, 'pro-weather.png'), fullPage: true });
  const card = page.getByRole('button', { name: 'Share or download weather card PNG', exact: true });
  if (await card.count() && await card.isEnabled()) {
    try {
      const downloadPromise = page.waitForEvent('download', { timeout: 6000 });
      await card.click();
      const download = await downloadPromise;
      await download.saveAs(resolve(root, 'weather-card.png'));
      report.checks.push({ name: 'PNG weather-card download', downloaded: true, failure: await download.failure(), passed: !(await download.failure()) });
    } catch (error) {
      report.checks.push({ name: 'PNG weather-card download', downloaded: false, detail: error.message, passed: false });
    }
  } else {
    report.checks.push({ name: 'PNG weather-card download', passed: null, detail: 'Export absent or disabled; no loaded day summaries in this session.' });
  }
  const serviceWorker = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    const registration = await navigator.serviceWorker.ready;
    return Boolean(registration.active);
  });
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 15_000 });
  await page.waitForTimeout(2000);
  const offline = await page.evaluate(() => ({
    rootChildren: document.getElementById('root')?.childElementCount ?? 0,
    online: navigator.onLine,
    text: document.body.innerText.slice(-4000),
  }));
  report.checks.push({ name: 'offline shell reload', serviceWorker, ...offline, passed: serviceWorker && offline.rootChildren > 0 && !offline.online });
  await page.screenshot({ path: resolve(root, 'offline.png'), fullPage: true });
  await context.close();
} catch (error) {
  report.errors.push(error.message);
} finally {
  await browser.close();
  report.completedAt = new Date().toISOString();
  await writeFile(resolve(root, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.errors.length || report.checks.some((c) => c.passed === false) ? 1 : 0;

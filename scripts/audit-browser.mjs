// Read-only browser audit of the deployed site. Uses isolated browser profiles.
// CHROMIUM_PATH can point to an existing Chrome/Chromium installation.
import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const date = new Date().toISOString().slice(0, 10);
const root = resolve(`docs/audits/${date}-browser`);
await mkdir(root, { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const report = { startedAt: new Date().toISOString(), base: 'https://choppercheck.com', cases: [] };
try {
  for (const [name, viewport, preview] of [
    ['phone', { width: 390, height: 844 }, false],
    ['desktop', { width: 1366, height: 900 }, false],
    ['phone-preview', { width: 390, height: 844 }, true],
  ]) {
    const context = await browser.newContext({ viewport, isMobile: name.startsWith('phone'), hasTouch: name.startsWith('phone') });
    const page = await context.newPage();
    const entry = { name, errors: [], requests: [], failedRequests: [], actions: [] };
    page.on('pageerror', (error) => entry.errors.push(error.message));
    page.on('response', (response) => {
      const url = new URL(response.url());
      if (/workers\.dev|open-meteo|airplanes\.live|planespotters|rainviewer/.test(url.hostname)) {
        entry.requests.push({ host: url.hostname, path: url.pathname, region: url.searchParams.get('regions'), status: response.status() });
      }
    });
    page.on('requestfailed', (request) => {
      const url = new URL(request.url());
      if (/workers\.dev|open-meteo|airplanes\.live|planespotters|rainviewer/.test(url.hostname)) {
        entry.failedRequests.push({ host: url.hostname, path: url.pathname, reason: request.failure()?.errorText });
      }
    });
    try {
      await page.goto(`${report.base}/?new=${preview ? '1' : '0'}&rig=wos-glen-lyon-fpso`, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await page.waitForTimeout(15_000);
      entry.initial = await page.evaluate(() => ({
        title: document.title,
        rootChildren: document.getElementById('root')?.childElementCount ?? 0,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        text: document.body.innerText.slice(0, 6500),
        buttons: [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.innerText || b.getAttribute('aria-label') || b.title).trim()).filter(Boolean),
        selectedRig: document.querySelector('select[aria-label="Choose rig or airport"]')?.value ?? null,
      }));
      await page.screenshot({ path: resolve(root, `${name}-initial.png`), fullPage: true });
      entry.initialScreenshot = `${name}-initial.png`;
      if (preview) {
        const map = page.getByRole('button', { name: 'Map', exact: true }).first();
        if (await map.isVisible()) {
          await map.click();
          await page.waitForTimeout(4000);
          entry.actions.push('Opened Map from preview Today screen');
        }
      }
      const detail = page.getByRole('button', { name: /7-day weather|More detail/i }).first();
      if (await detail.isVisible()) {
        await detail.click();
        await page.waitForTimeout(5000);
        entry.actions.push('Opened seven-day weather');
      }
      entry.afterActions = await page.evaluate(() => ({
        rootChildren: document.getElementById('root')?.childElementCount ?? 0,
        horizontalOverflow: document.documentElement.scrollWidth > innerWidth,
        text: document.body.innerText.slice(0, 11000),
      }));
      await page.screenshot({ path: resolve(root, `${name}.png`), fullPage: true });
      entry.screenshot = `${name}.png`;
    } catch (error) {
      entry.errors.push(error.message);
    }
    report.cases.push(entry);
    console.log(JSON.stringify({ name, errors: entry.errors, rootChildren: entry.initial?.rootChildren, actions: entry.actions, requests: entry.requests.length }));
    await context.close();
  }
} finally {
  await browser.close();
  report.completedAt = new Date().toISOString();
  await writeFile(resolve(root, 'report.json'), JSON.stringify(report, null, 2) + '\n');
}
process.exitCode = report.cases.some((c) => c.errors.length || !c.initial?.rootChildren || !c.afterActions?.rootChildren) ? 1 : 0;

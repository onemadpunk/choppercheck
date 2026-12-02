// Local synthetic regression cases; no operator or aircraft provider receives these test requests.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base = process.env.CREW_SMOKE_BASE || 'http://127.0.0.1:4176';
if (!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Crew fixtures require a local test server');
const output = 'tmp/crew-smoke';
await mkdir(output, { recursive: true });
let serverOutput = '';
const server = process.env.CREW_SMOKE_BASE ? null : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', '4176', '--strictPort', '--host', '127.0.0.1'], { stdio: ['ignore','pipe','pipe'] });
server?.stdout.on('data', chunk => { serverOutput = (serverOutput + chunk).slice(-4000); });
server?.stderr.on('data', chunk => { serverOutput = (serverOutput + chunk).slice(-4000); });
const report = { fixture: 'Synthetic aircraft, operator schedule and weather data; not operational evidence.', cases: [] };
let browser;
const forecast = url => {
  const time = Array.from({ length: 168 }, (_, index) => new Date(new Date().setUTCHours(0,0,0,0) + index * 3600_000).toISOString().slice(0,16));
  const values = { wind_speed_10m: 14, wind_gusts_10m: 20, wind_direction_10m: 240,
    wind_speed_80m: 18, wind_direction_80m: 240, wind_speed_950hPa: 20, wind_direction_950hPa: 250,
    wind_speed_850hPa: 25, wind_direction_850hPa: 260, temperature_950hPa: 5,
    freezing_level_height: 2000, temperature_2m: 9, dew_point_2m: 5, relative_humidity_2m: 70,
    visibility: 15000, precipitation: 0, showers: 0, cape: 0, weather_code: 1,
    pressure_msl: 1012, cloud_cover_low: 0, cloud_cover_mid: 0, cloud_cover_high: 0,
    wave_height: 2, wave_period: 8, wave_direction: 240, sea_surface_temperature: 10,
    swell_wave_height: 1, swell_wave_period: 8, swell_wave_direction: 240 };
  const fields = (url.searchParams.get('hourly') || '').split(',');
  const point = () => ({ latitude: 60, longitude: -4, elevation: 0, hourly: Object.fromEntries([['time',time], ...fields.map(field => [field, time.map(() => values[field] ?? 0)])]),
    current: { time: Date.now()/1000, temperature_2m: 9, wind_speed_10m: 14, wind_direction_10m: 240, wind_gusts_10m: 20, visibility: 15000, pressure_msl: 1012 }, utc_offset_seconds: 0 });
  const count = (url.searchParams.get('latitude') || '').split(',').length;
  return count > 1 ? Array.from({ length: count }, point) : point();
};
try {
  let ready = false;
  for (let i=0;i<60;i++) { try { if ((await fetch(base)).ok) { ready = true; break; } } catch {} await new Promise(resolve => setTimeout(resolve,250)); }
  if (!ready) throw new Error('Local crew-test server did not start: ' + serverOutput);
  browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  for (const [name, viewport] of [['phone',{width:390,height:844}],['desktop',{width:1366,height:900}]]) {
    const context = await browser.newContext({ viewport, isMobile: name === 'phone', hasTouch: name === 'phone', serviceWorkers: 'block' });
    await context.addInitScript(() => localStorage.setItem('choppercheck_wx_view_mode', 'detailed'));
    const page = await context.newPage();
    const entry = { name, errors: [], checks: [], gridRequestsBeforeMap: 0 };
    page.on('pageerror', error => entry.errors.push(error.message));
    let onCrewLanding = true;
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      const json = body => route.fulfill({ status:200, contentType:'application/json', headers:{ 'Access-Control-Allow-Origin':'*' }, body:JSON.stringify(body) });
      if (url.pathname === '/api/flights' || url.hostname === 'api.airplanes.live') return json({ source:'airplanes.live', now: Date.now(), ac:[
        {hex:'A00101',flight:'TEST101',r:'TEST-FRESH',t:'S92',lat:60.37,lon:-4.06,seen_pos:1,alt_baro:2000,gs:120,track:90},
        {hex:'A00202',flight:'TEST202',r:'TEST-OLD',t:'S92',lat:60.38,lon:-4.06,seen_pos:90,alt_baro:2000,gs:120,track:90},
        {hex:'A00303',flight:'TEST303',r:'TEST-GROUND',t:'S92',lat:60.365,lon:-4.065,seen_pos:1,alt_baro:'ground',gs:0,track:0},
        {hex:'A00404',flight:'TEST404',r:'TEST-OLD-GROUND',t:'EC75',lat:60.39,lon:-4.07,seen_pos:90,alt_baro:'ground',gs:0,track:0},
      ] });
      if (url.pathname === '/api/schedules') {
        const operator = url.searchParams.get('operator');
        return json({ operator, base:url.searchParams.get('base'), date:url.searchParams.get('date'), fetchedAt:Date.now(), sourceUpdatedLabel:null,
          sourceUrl:operator === 'OHS' ? 'https://ultimate-aviation.net/flight-times/' : 'https://www.bristowgroup.com/flight-status',
          flights:[{id:'synthetic-1',flightNumber:'TEST64B',route:'Sumburgh / Glen Lyon / Sumburgh',scheduledDeparture:'10:00',actualDeparture:null,estimatedArrival:'12:00',actualArrival:null,status:'Delayed',notes:null}] });
      }
      if (url.pathname === '/api/weather') return json({});
      if (url.pathname.startsWith('/api/om/') || /open-meteo\.com$/.test(url.hostname)) {
        if (onCrewLanding && (url.searchParams.get('latitude') || '').split(',').length > 10) entry.gridRequestsBeforeMap++;
        return json(forecast(url));
      }
      if (url.pathname === '/api/buoys') return json({ stations:[] });
      if (url.pathname === '/api/rigs') return json({ positions:{} });
      if (url.pathname === '/api/vessels') return json({ vessels:[] });
      if (url.origin === base) return route.continue();
      return route.fulfill({ status:200, contentType:'application/json', body:'{}' });
    });
    await page.goto(base+'/?new=1&rig=wos-glen-lyon-fpso');
    await page.getByRole('button',{name:'Flights',exact:true}).waitFor();
    await page.getByRole('button',{name:/Weather detail Full rig.*Forecast checked/}).waitFor({timeout:15000});
    assert.equal(entry.gridRequestsBeforeMap,0);
    assert.equal(await page.getByRole('region',{name:'Ground helicopter reports'}).count(),0);
    entry.checks.push('The Today rig summary does not assign general ground helicopter reports to the selected rig.');
    entry.checks.push('Explicit crew link opens the crew view despite a saved Pro preference; no background map-grid requests.');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.screenshot({path:`${output}/${name}-today.png`,fullPage:true});
    // Open details before the map has ever been visible: the original route mounted a hidden Leaflet
    // viewport and crashed in flyTo with Invalid LatLng (NaN, NaN).
    onCrewLanding = false;
    await page.getByRole('button',{name:'Full rig details for Glen Lyon FPSO',exact:true}).click();
    await page.getByRole('button',{name:'Deck Restrictions / Hdg',exact:true}).waitFor();
    assert.match(await page.locator('aside').innerText(),/SAR REFERENCE/);
    assert.match(await page.locator('aside').innerText(),/5-Model Agreement/);
    assert.match(await page.locator('aside').innerText(),/ESTIMATED DECK MOTION/i);
    assert.deepEqual(entry.errors,[]);
    entry.checks.push('Glen Lyon title opens full weather, deck motion, five-model and SAR-reference details directly, before visiting the map, without a hidden-map crash.');
    await page.getByRole('button',{name:'Today',exact:true}).click();
    await page.getByRole('button',{name:'Flights',exact:true}).click();
    await page.getByRole('button',{name:/TEST101.*Details/}).waitFor();
    const ground = page.getByRole('region',{name:'Ground helicopter reports'});
    await ground.getByRole('button',{name:/TEST303/}).waitFor();
    assert.match(await ground.innerText(),/Reported on ground/);
    assert.match(await ground.innerText(),/Last reported on ground/);
    assert.match(await ground.innerText(),/Current status unknown/);
    assert.match(await ground.innerText(),/does not confirm a departure, your flight or a rig assignment/);
    await ground.getByRole('button',{name:/TEST404/}).click();
    assert.match(await ground.innerText(),/not a current position/);
    entry.checks.push('Fresh and retained ground reports are separate from airborne and last-seen aircraft, with ages and fixed report details.');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.screenshot({path:`${output}/${name}-positions.png`,fullPage:true});
    await page.getByRole('button',{name:/TEST202.*Report/}).click();
    assert.match(await page.getByRole('region',{name:'Helicopter positions'}).innerText(),/This report is not a live position/);
    await page.getByRole('searchbox',{name:'Find a helicopter'}).fill('TEST-OLD');
    assert.equal(await page.getByRole('button',{name:/TEST101.*Details/}).count(),0);
    entry.checks.push('Search by registration works; a 90-second report is separate from fresh traffic and opens only historical report details.');
    await page.getByRole('button',{name:'Operator board',exact:true}).click();
    await page.getByText('TEST64B',{exact:true}).first().waitFor();
    assert.match(await page.getByRole('region',{name:'Operator departures'}).innerText(),/Delayed/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    entry.checks.push('Operator schedule row, route, status and published times render without horizontal overflow.');
    await page.screenshot({path:`${output}/${name}-schedule.png`,fullPage:true});
    onCrewLanding = false;
    await page.getByRole('button',{name:'Map',exact:true}).click();
    await page.getByLabel('Show last seen helicopter reports').waitFor();
    await page.locator('.leaflet-tooltip').filter({hasText:/TEST303.*reported on ground/}).waitFor();
    await page.locator('.leaflet-tooltip').filter({hasText:/TEST404.*last reported on ground/}).waitFor();
    entry.checks.push('Fixed fresh and retained ground markers are visible on the map without enabling the airborne last-seen layer.');
    assert.equal(await page.locator('aside').isVisible(),false);
    await page.getByLabel('Show last seen helicopter reports').click();
    assert.equal(await page.getByLabel('Show last seen helicopter reports').getAttribute('aria-pressed'),'true');
    entry.checks.push('Crew map uses full width and offers a separate last-seen layer.');
    await page.screenshot({path:`${output}/${name}-map.png`,fullPage:true});
    // Leaflet's icon wrapper is zero-sized; the visible label inside it is the pointer target.
    await page.getByRole('button',{name:'Glen Lyon FPSO (GL)',exact:true}).getByText('Glen Lyon FPSO (GL)',{exact:true}).click();
    await page.getByRole('button',{name:'Deck Restrictions / Hdg',exact:true}).waitFor();
    assert.match(await page.locator('aside').innerText(),/SAR REFERENCE/);
    entry.checks.push('Tapping the Glen Lyon map marker opens its full details; crew navigation remains available.');
    await page.getByRole('button',{name:'Deck Restrictions / Hdg',exact:true}).click();
    for (const [label,value,field] of [['Min Cloud Ceiling (ft)','500','minCeilingFt'],['Max Pitch/Roll (±°)','1','maxPitchRollDeg'],['Max Inclination INC (°)','1.5','maxInclinationDeg'],['Max Heave SHR (m/s)','0.4','maxShrMs']]) {
      const reset = page.getByRole('button',{name:'Reset All',exact:true});
      if (await reset.isVisible()) await reset.click();
      await page.getByLabel(label,{exact:true}).fill(value);
      const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('choppercheck_rig_overrides') || '{}')['wos-glen-lyon-fpso']);
      assert.equal(stored[field],Number(value));
      assert.equal(await page.getByLabel(label,{exact:true}).inputValue(),value);
    }
    entry.checks.push('Ceiling, pitch/roll, inclination and heave restrictions each persist when edited alone.');
    assert.deepEqual(entry.errors,[]);
    report.cases.push(entry);
    console.log(JSON.stringify({name,passed:true,checks:entry.checks.length}));
    await context.close();
  }
} catch (error) {
  report.error = error.stack;
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill();
    await new Promise(resolve => { server.once('exit', resolve); setTimeout(resolve,1000); });
  }
  report.completedAt = new Date().toISOString();
  await writeFile(`${output}/report.json`,JSON.stringify(report,null,2)+'\n');
}

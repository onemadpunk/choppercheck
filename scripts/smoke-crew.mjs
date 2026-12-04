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
        {hex:'A00505',flight:'BHL64B',r:'TEST-BOARD-MATCH',t:'S92',lat:60.65,lon:-3.5,seen_pos:90,alt_baro:2000,gs:130,track:225},
      ] });
      if (url.pathname === '/api/schedules') {
        const operator = url.searchParams.get('operator');
        const sourceUrls = { 'Sumburgh Airport':'https://www.hial.co.uk/sumburgh-airport', Bristow:'https://www.bristowgroup.com/flight-status', OHS:'https://ultimate-aviation.net/flight-times/', NHV:'https://flights.nhv.be/' };
        const airportFlights = [
          { id:'airport-out', flightNumber:'BHL60A', route:'Sumburgh → Glen Lyon', direction:'departure', scheduledDeparture:'08:00', scheduledArrival:null, actualDeparture:null, estimatedArrival:null, actualArrival:null, status:'On Time', notes:null },
          { id:'airport-in', flightNumber:'BHL60A', route:'Glen Lyon → Sumburgh', direction:'arrival', scheduledDeparture:null, scheduledArrival:'09:00', actualDeparture:null, estimatedArrival:null, actualArrival:null, status:'On Time', notes:null },
          { id:'airport-actual', flightNumber:'ULR81A', route:'Sumburgh → Ninian Central', direction:'departure', scheduledDeparture:'08:45', scheduledArrival:null, actualDeparture:'08:49', estimatedArrival:null, actualArrival:null, status:'Departed at 08:49', notes:null },
        ];
        return json({ operator, base:url.searchParams.get('base'), date:url.searchParams.get('date'), fetchedAt:Date.now(), sourceUpdatedLabel:null,
          sourceUrl:sourceUrls[operator],
          flights:operator === 'Sumburgh Airport' ? airportFlights : operator === 'NHV' ? [] : [
            {id:'synthetic-1',flightNumber:'TEST64B',route:'Sumburgh / Glen Lyon / Sumburgh',scheduledDeparture:'10:00',actualDeparture:null,estimatedArrival:'12:00',actualArrival:null,status:'Delayed',notes:null},
            ...(operator === 'Bristow' ? [{id:'synthetic-board-match',flightNumber:'64B',route:'EGPB / GL / EGPB',scheduledDeparture:'10:00',actualDeparture:null,estimatedArrival:'12:00',actualArrival:null,status:'Delayed',notes:null}] : []),
          ] });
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
    await page.getByRole('searchbox',{name:'Find a helicopter'}).fill('TEST-BOARD-MATCH');
    await page.getByRole('button',{name:/BHL64B.*Report/}).click();
    const matchCard = page.getByRole('region',{name:'Published flight-board match'});
    await matchCard.waitFor();
    assert.match(await matchCard.innerText(),/current leg is not established/i);
    await page.getByLabel('Known destination for BHL64B',{exact:true}).selectOption('wos-glen-lyon-fpso');
    await matchCard.getByText(/Estimated position during coverage gap/).waitFor();
    await page.screenshot({path:`${output}/${name}-board-match-gap.png`,fullPage:true});
    entry.checks.push('A current operator-scoped board match preserves a multi-stop route and only projects a user-known destination, separately from live aircraft.');
    await page.getByRole('button',{name:'Flight boards',exact:true}).click();
    await page.getByText('TEST64B',{exact:true}).first().waitFor();
    assert.match(await page.getByRole('region',{name:'Operator departures'}).innerText(),/Delayed/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    entry.checks.push('Operator schedule row, route, status and published times render without horizontal overflow.');
    await page.screenshot({path:`${output}/${name}-schedule.png`,fullPage:true});
    const boardRegion = page.getByRole('region',{name:'Operator departures'});
    const airport = page.locator('article').filter({has:page.getByRole('heading',{name:'Sumburgh Airport',exact:true})});
    await airport.getByText('Departure from Sumburgh',{exact:true}).first().waitFor();
    assert.equal(await airport.getByText('BHL60A',{exact:true}).count(),2);
    const returnRow = airport.locator('li').filter({hasText:'Arrival at Sumburgh'});
    assert.match(await returnRow.innerText(),/Scheduled arrival\s+09:00/);
    assert.match(await returnRow.innerText(),/Actual arrival\s+—/);
    assert.doesNotMatch(await returnRow.innerText(),/Scheduled departure/);
    assert.match(await boardRegion.innerText(),/Sources may disagree/);
    await page.getByRole('searchbox',{name:'Find a published flight or destination'}).fill('Glen Lyon');
    await page.getByRole('button',{name:'Airport arrivals',exact:true}).click();
    assert.equal(await airport.locator('li').count(),1);
    assert.equal(await page.getByRole('heading',{name:'Bristow',exact:true}).count(),0);
    await page.screenshot({path:`${output}/${name}-airport-arrivals.png`,fullPage:true});
    await page.getByRole('button',{name:'Bristow',exact:true}).click();
    await page.getByText('TEST64B',{exact:true}).waitFor();
    assert.match(await boardRegion.innerText(),/Delayed/);
    entry.checks.push('Airport arrival/departure rows stay separate; destination search works and source filtering preserves conflicting operator status.');
    await page.getByRole('button',{name:'Sumburgh Airport',exact:true}).click();
    // Date inputs have no textbox role in Chromium.
    const selectedDate = await page.getByLabel('Schedule date',{exact:true}).inputValue();
    const previousDate = new Date(Date.parse(selectedDate+'T12:00:00Z')-86400_000).toISOString().slice(0,10);
    await page.getByLabel('Schedule date',{exact:true}).fill(previousDate);
    await airport.getByText('Current-day board only · no board imported for this date',{exact:true}).waitFor();
    assert.equal(await airport.locator('li').count(),0);
    await page.getByLabel('Schedule date',{exact:true}).fill(selectedDate);
    await page.getByLabel('Schedule shore base',{exact:true}).selectOption('EGPD');
    const nhv = page.locator('article').filter({has:page.getByRole('heading',{name:'NHV',exact:true})});
    await nhv.getByText(/No helicopter entries returned/).waitFor();
    assert.match(await boardRegion.innerText(),/CHC board is not imported/);
    assert.equal(await airport.count(),0);
    await page.getByRole('searchbox',{name:'Find a published flight or destination'}).fill('');
    await page.screenshot({path:`${output}/${name}-aberdeen-boards.png`,fullPage:true});
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    entry.checks.push('Other-day airport data is hidden, Aberdeen NHV empty data is explicit, and CHC retains an honest official-source fallback.');
    onCrewLanding = false;
    await page.getByRole('button',{name:'Map',exact:true}).click();
    await page.getByLabel('Show last seen helicopter reports').waitFor();
    const installationControls = page.getByRole('region',{name:'Map installations',exact:true});
    await installationControls.getByRole('button',{name:'All',exact:true}).waitFor();
    const marker = id => page.locator(`[data-facility-id="${id}"]`);
    await marker('apache-forties-charlie').waitFor({state:'attached'});
    const companyButton = installationControls.getByRole('button',{name:/^Companies/});
    await companyButton.click();
    await installationControls.getByRole('checkbox',{name:'BP',exact:true}).check();
    await installationControls.getByRole('checkbox',{name:'EnQuest',exact:true}).check();
    await installationControls.getByRole('checkbox',{name:'BP',exact:true}).uncheck();
    assert.match(await installationControls.innerText(),/Selected location also shown: Glen Lyon/);
    assert.equal(await marker('wos-glen-lyon-fpso').count(),1);
    await installationControls.getByRole('checkbox',{name:'BP',exact:true}).check();
    if (name === 'phone') {
      await page.setViewportSize({width:320,height:760});
      await page.screenshot({path:`${output}/${name}-companies-320.png`,fullPage:true});
      const bounds = await installationControls.boundingBox();
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 320);
      for (const button of await installationControls.locator('.cc-installation-choices > button').all()) {
        const rect = await button.boundingBox();
        assert.ok(rect.x >= bounds.x && rect.x + rect.width <= bounds.x + bounds.width);
        assert.equal(await button.evaluate(element => element.scrollWidth <= element.clientWidth),true);
      }
      const options = await installationControls.getByRole('group',{name:'Installation companies'}).boundingBox();
      assert.ok(options.width > bounds.width - 30);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
      await page.setViewportSize(viewport);
    }
    await installationControls.getByRole('button',{name:'Done',exact:true}).click();
    await marker('apache-forties-charlie').waitFor({state:'detached'});
    assert.equal(await marker('uk-kraken-fpso').count(),1);
    assert.equal(await marker('wos-glen-lyon-fpso').count(),1);
    assert.equal(await marker('apt-egpd').count(),1);
    // Installation choices do not filter out the synthetic helicopters.
    assert.equal(await page.locator('.leaflet-tooltip').filter({hasText:/TEST303.*reported on ground/}).count(),1);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.screenshot({path:`${output}/${name}-map-companies.png`,fullPage:true});
    await page.reload();
    await page.getByRole('button',{name:'Map',exact:true}).click();
    await companyButton.click();
    assert.equal(await installationControls.getByRole('checkbox',{name:'BP',exact:true}).isChecked(),true);
    assert.equal(await installationControls.getByRole('checkbox',{name:'EnQuest',exact:true}).isChecked(),true);
    await page.keyboard.press('Escape');
    assert.equal(await companyButton.getAttribute('aria-expanded'),'false');
    await installationControls.getByRole('button',{name:'Favourites',exact:true}).click();
    await marker('apache-forties-charlie').waitFor({state:'attached'});
    assert.equal(await marker('uk-kraken-fpso').count(),0);
    await installationControls.getByRole('button',{name:'All',exact:true}).click();
    await marker('uk-kraken-fpso').waitFor({state:'attached'});
    await companyButton.click();
    assert.equal(await installationControls.getByRole('checkbox',{name:'BP',exact:true}).isChecked(),true);
    await installationControls.getByRole('button',{name:'Done',exact:true}).click();
    entry.checks.push('Map favourites, all and multiple companies work on phone/desktop; companies persist across reload, bases stay visible and aircraft reports are unaffected.');
    // Select the retained matched report through Flights, then verify its gap model on the map.
    await page.getByRole('button',{name:'Flights',exact:true}).click();
    await page.getByRole('button',{name:'Helicopters',exact:true}).click();
    await page.getByRole('searchbox',{name:'Find a helicopter'}).fill('TEST-BOARD-MATCH');
    await page.getByRole('button',{name:/BHL64B.*Report/}).click();
    // Reload above correctly resets this page-local, user-known destination.
    await page.getByLabel('Known destination for BHL64B',{exact:true}).selectOption('wos-glen-lyon-fpso');
    await page.getByRole('button',{name:'View report and route context on map',exact:true}).click();
    await page.getByText(/Coverage gap · current position unknown/).waitFor();
    await page.locator('.leaflet-tooltip').filter({hasText:/ESTIMATE.*last real report/}).waitFor();
    assert.equal(await page.locator('.leaflet-tooltip').filter({hasText:/BHL64B/}).filter({hasNotText:/ESTIMATE/}).count(),0);
    if (name === 'phone') await page.waitForFunction(() => {
      const estimate = [...document.querySelectorAll('.leaflet-tooltip')].find(el => el.textContent.includes('ESTIMATE'));
      const panel = document.querySelector('section[aria-label="Published flight-board match"]')?.closest('.fixed');
      return estimate && panel && estimate.getBoundingClientRect().bottom < panel.getBoundingClientRect().top;
    });
    await page.screenshot({path:`${output}/${name}-board-estimate-map.png`,fullPage:true});
    await page.getByRole('button',{name:'Close flight details',exact:true}).click();
    entry.checks.push('A retained report opens an explicitly labelled map estimate without becoming a live aircraft marker.');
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
    await page.goto(base+'/?new=0&rig=wos-glen-lyon-fpso',{waitUntil:'domcontentloaded'});
    const proFlights = page.getByRole('button',{name:/^(?:\d+\s+)?Flights(?:\s+\(\d+\))?$/}).first();
    await proFlights.click();
    await page.getByRole('button',{name:'Flight boards',exact:true}).click();
    await page.getByRole('region',{name:'Operator departures'}).getByRole('heading',{name:'Sumburgh Airport',exact:true}).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),true);
    await page.screenshot({path:`${output}/${name}-pro-boards.png`,fullPage:true});
    entry.checks.push('The same published boards are reachable from the existing Pro flight panel on phone and desktop.');
    if (name === 'phone') await page.getByRole('button',{name:'Radar',exact:true}).click();
    await page.getByRole('button',{name:'Focus Only GL',exact:true}).click();
    assert.match(await installationControls.innerText(),/Single-rig focus is on/);
    assert.equal(await page.locator('[data-facility-id]').count(),2);
    await installationControls.getByRole('button',{name:'All',exact:true}).click();
    await marker('uk-kraken-fpso').waitFor({state:'attached'});
    assert.equal(await page.evaluate(() => localStorage.getItem('choppercheck_single_rig_focus')),'false');
    await installationControls.getByRole('button',{name:'Favourites',exact:true}).click();
    await page.evaluate(() => localStorage.setItem('choppercheck_favorite_rigs','[]'));
    // A shared ?rig link intentionally saves that rig; ordinary reopening must preserve an empty list.
    await page.goto(base+'/?new=1');
    await page.getByRole('button',{name:'Map',exact:true}).click();
    assert.match(await installationControls.innerText(),/No favourite installations saved yet/);
    assert.equal(await marker('apache-forties-charlie').count(),0);
    assert.equal(await marker('wos-glen-lyon-fpso').count(),1);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('choppercheck_favorite_rigs'))),[]);
    entry.checks.push('The existing focus-only feature remains available; selecting a map mode exits focus explicitly, and an empty favourites list survives a reload.');
    await page.goto(base+'/?new=1&rig=apache-forties-charlie');
    await page.getByRole('button',{name:'Map',exact:true}).click();
    await installationControls.getByRole('button',{name:'All',exact:true}).click();
    await page.getByRole('button',{name:'Center on Active Rig or Airport',exact:true}).click();
    await page.waitForTimeout(1000); // The existing map camera transition lasts 700ms.
    const labelLayout = await page.locator('.cc-facility-label').evaluateAll(elements => {
      const labels = elements.map(element => ({text:element.textContent.trim(),rect:element.getBoundingClientRect()}));
      const overlaps = [];
      for (let i=0;i<labels.length;i++) for (let j=i+1;j<labels.length;j++) {
        const a=labels[i].rect,b=labels[j].rect;
        if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlaps.push([labels[i].text,labels[j].text]);
      }
      return {count:labels.length,overlaps};
    });
    assert.ok(labelLayout.count > 1);
    assert.deepEqual(labelLayout.overlaps,[]);
    if (name === 'desktop') {
      const spot = await page.getByRole('group',{name:'Map coordinates and spot weather'}).boundingBox();
      const feed = await page.getByRole('status',{name:'Aircraft feed summary'}).boundingBox();
      assert.ok(spot.y + spot.height <= feed.y);
    }
    await page.screenshot({path:`${output}/${name}-map-dense-labels.png`,fullPage:true});
    entry.checks.push('Dense Forties-area installation labels do not overlap; the selected location stays labelled and other symbols remain selectable.');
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

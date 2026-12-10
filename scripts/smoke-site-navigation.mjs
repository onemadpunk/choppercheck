import {spawn} from 'node:child_process';import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';import {chromium} from 'playwright';
import {forecastFixture,forecastNow} from './fixtures/weather.mjs';
const base='http://127.0.0.1:4184',output='tmp/site-navigation-smoke';await mkdir(output,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4184','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const report={scope:'Disposable contexts and synthetic aircraft/weather only; no upstream requests.',cases:[]};let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 for(const mode of ['crew','pro'])for(const[width,height]of[[320,760],[360,680],[390,844],[1366,900],[1920,1080]]){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),page=await context.newPage(),errors=[];
  await context.addInitScript(()=>{localStorage.setItem('choppercheck_wx_view_mode','detailed');localStorage.setItem('choppercheck_home_rig_id','wos-glen-lyon-fpso');});
  await page.clock.setFixedTime(new Date(forecastNow));page.on('pageerror',e=>errors.push(e.message));
  let releaseRelay,relayPending=false,relayReleased=false;const holdRelay=mode==='pro'&&width===360;
  const relayWait=new Promise(resolve=>releaseRelay=resolve);let announceRelay;const relayStarted=new Promise(resolve=>announceRelay=resolve);
  await context.route('**/*',route=>{
   const url=new URL(route.request().url()),json=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname.startsWith('/api/om/')||/open-meteo\.com$/.test(url.hostname))return json(forecastFixture(url));
   if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return (async()=>{if(holdRelay&&url.pathname==='/api/flights'&&!relayReleased){relayPending=true;announceRelay();await relayWait;}return json({source:'fixture',now:forecastNow,ac:[{hex:'407abc',flight:'HKS777',r:'G-TEST',t:'S92',lat:60.2,lon:-3.8,seen_pos:1,alt_baro:2000,gs:130,track:90},{hex:'478aaa',flight:'HKS-GROUND',t:'S92',lat:60.3,lon:-3.9,seen_pos:1,alt_baro:'ground',gs:0}]});})();
   if(url.pathname==='/api/rigs')return json({positions:{}});if(url.pathname==='/api/buoys')return json({stations:[]});if(url.pathname==='/api/vessels')return json({vessels:[]});
   if(url.origin===base)return route.continue();return json({});
  });
  await page.goto(`${base}/?new=${mode==='crew'?'1':'0'}&rig=wos-glen-lyon-fpso`);
  const nav=page.getByRole('navigation',{name:'Main',exact:true}),header=page.locator('header.cc-site-header');
  const geometry=async()=>({logo:await header.locator('[data-site-logo]').evaluate(el=>el.outerHTML),tools:await header.locator('summary').boundingBox(),nav:await nav.boundingBox(),context:await header.locator('.cc-site-context-slot').boundingBox()});
  await nav.getByRole('button',{name:'Map',exact:true}).click();const initial=await geometry();
  if(holdRelay){await relayStarted;await page.locator('.leaflet-marker-icon[title^="HKS777"]').waitFor({state:'attached'});assert.ok(relayPending&&!relayReleased,'fast positions are drawn while the relay is still pending');relayReleased=true;releaseRelay();}
  for(const name of ['Flights','Rigs','Today','Weather','Map']){
   await nav.getByRole('button',{name,exact:true}).click();
   assert.equal(await nav.getByRole('button',{name,exact:true}).getAttribute('aria-current'),'page');
   assert.deepEqual(await nav.getByRole('button').allTextContents(),['Map','Flights','Rigs','Weather','Today','Compass']);
   assert.deepEqual(await geometry(),initial,'logo and navigation/control positions stay identical across pages');
   assert.equal(await page.locator('[data-site-logo]').count(),1);
   if(name==='Today')await page.getByRole('region',{name:'Today',exact:true}).waitFor();
   if(width===360||width===1366)await page.screenshot({path:`${output}/${mode}-${width}-${name.toLowerCase()}.png`,fullPage:true});
   if(name==='Weather'){
    const panel=page.locator('[data-weather-panel]');await page.getByRole('group',{name:'Forecast days'}).getByRole('button').nth(6).waitFor();
    await panel.evaluate(el=>el.scrollTop=el.scrollHeight);
    await header.getByRole('button',{name:'Back to map',exact:true}).click();
    assert.equal(await nav.getByRole('button',{name:'Map',exact:true}).getAttribute('aria-current'),'page');
    const mapBox=await page.locator('.radar-map-root').boundingBox();assert.ok(mapBox.width>0&&mapBox.height>0);
   }
  }
  await nav.getByRole('button',{name:'Today',exact:true}).click();
  await page.getByRole('button',{name:/Departures & returns/}).click();
  await page.getByRole('button',{name:'Flight boards',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Flight boards',exact:true}).getAttribute('aria-pressed'),'true','Today opens the published boards rather than losing the requested subsection');
  await nav.getByRole('button',{name:'Map',exact:true}).click();
  const map=page.locator('.radar-map-root'),toggle=map.getByRole('button',{name:'Flights-only map',exact:true});
  const card=map.getByRole('button',{name:'Minimise rig card',exact:true});if(await card.isVisible())await card.click();
  await page.locator('[data-facility-id]').first().waitFor({state:'attached'});
  const aircraft=page.locator('.leaflet-marker-icon[title^="HKS777"]');await aircraft.waitFor({state:'attached'});
  await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  assert.equal(await page.locator('[data-facility-id]').count(),0,'all place markers, including the selected rig and airports, are detached');
  assert.equal(await aircraft.count(),1,'aircraft remain on the map when places are hidden');
  await map.locator('.leaflet-tooltip').filter({hasText:/reported on ground/}).waitFor({state:'detached'});
  assert.equal(await map.getByRole('region',{name:'Map installations'}).count(),0,'irrelevant place controls also leave the map in flights-only mode');
  assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_map_places')),'false');
  await page.screenshot({path:`${output}/${mode}-${width}-flights-only.png`,fullPage:true});
  await page.reload();await nav.getByRole('button',{name:'Map',exact:true}).click();
  assert.equal(await toggle.getAttribute('aria-pressed'),'true','flights-only preference survives reopening');
  assert.equal(await page.locator('[data-facility-id]').count(),0);
  await toggle.click();await page.locator('[data-facility-id]').first().waitFor({state:'attached'});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  report.cases.push({mode,width,height,checks:12,errors});console.log(JSON.stringify({mode,width,passed:true}));await context.close();
 }
}catch(error){report.error=error.stack;console.error(error);process.exitCode=1;}
finally{await browser?.close();server.kill();await writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');}

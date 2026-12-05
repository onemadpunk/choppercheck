// Isolated synthetic clock/traffic fixtures. No upstream provider or user browser is used.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base='http://127.0.0.1:4180', output='tmp/tracking-gap-smoke';
await mkdir(output,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4180','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const report={fixture:'Synthetic aircraft/clock, not evidence of prediction accuracy or live coverage.',cases:[]};
let browser;
try {
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  for(const [name,viewport] of [['phone',{width:390,height:844}],['phone-small',{width:320,height:760}],['desktop',{width:1366,height:900}]]){
    const context=await browser.newContext({viewport,serviceWorkers:'block'}),page=await context.newPage();
    const errors=[],paths=[],at=Date.now(); let fixtureNow=at, ground=false;
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date(at));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
      if(url.pathname.startsWith('/api/'))paths.push(url.pathname);
      if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now:fixtureNow,
        offshoreCheck:{region:'north-sea',state:'scheduled',mode:'scout',nextSharedCheckAt:at+60000,targetIntervalSeconds:60,sharedAreas:2,checkedAt:fixtureNow},
        ac:[{hex:'407abc',flight:'HKS900',r:'G-TEST',t:'S92',lat:59.8,lon:-3.2,seen_pos:ground?0:(fixtureNow-at)/1000,
          alt_baro:ground?'ground':2000,gs:ground?0:130,track:90},
          {hex:'407abf',flight:'LOW900',t:'EC45',lat:59.82,lon:-3.2,seen_pos:(fixtureNow-at)/1000,alt_baro:300,gs:100,track:90}]});
      if(url.pathname==='/api/schedules')return json({flights:[]});
      if(url.pathname==='/api/rigs')return json({positions:{}});
      if(url.pathname==='/api/buoys')return json({stations:[]});
      if(url.pathname==='/api/vessels')return json({vessels:[]});
      if(url.hostname==='api.adsbdb.com'||url.hostname==='api.planespotters.net')return json({},404);
      if(url.origin===base)return route.continue();
      return json({});
    });
    await page.goto(base+'/?new=1&rig=wos-glen-lyon-fpso');
    await page.getByRole('button',{name:'Flights',exact:true}).click();
    await page.getByLabel('Offshore coverage check').waitFor();
    assert.match(await page.getByLabel('Offshore coverage check').innerText(),/shared between 2 areas/);
    await page.getByRole('button',{name:'Loaded coverage',exact:true}).click();
    await page.getByRole('button',{name:/HKS900.*Details/}).click();
    const panel=page.getByRole('region',{name:'Aircraft details for HKS900'});
    await panel.waitFor();
    fixtureNow=at+20000;await page.clock.setFixedTime(new Date(fixtureNow));
    const estimate=page.locator('[data-estimated-hex="407ABC"]');
    await estimate.waitFor();
    assert.match(await panel.getByLabel('Tracking status').innerText(),/Estimated movement.*20s ago/s);
    assert.equal(await page.locator('[data-estimated-hex="407ABF"]').count(),0);
    const firstPosition=await estimate.locator('..').getAttribute('style');
    fixtureNow=at+60000;await page.clock.setFixedTime(new Date(fixtureNow));
    await page.waitForTimeout(2400);
    assert.notEqual(await estimate.locator('..').getAttribute('style'),firstPosition,'marker advances while the original report ages');
    assert.match(await panel.getByLabel('Tracking status').innerText(),/last real report 1m 0s ago/);
    if(viewport.width<1024){
      const markerBox=await estimate.boundingBox(),panelBox=await panel.boundingBox();
      if(!(markerBox && panelBox && markerBox.y>=64 && markerBox.y+markerBox.height<panelBox.y)){
        console.log(JSON.stringify({markerBox,panelBox}));await page.screenshot({path:`${output}/${name}-placement-failure.png`,fullPage:true});
      }
      assert.ok(markerBox && panelBox && markerBox.y>=64 && markerBox.y+markerBox.height<panelBox.y,'estimate stays above the mobile details sheet');
    }
    await page.screenshot({path:`${output}/${name}-estimate.png`,fullPage:true});
    const toggle=page.getByRole('button',{name:'Show estimated helicopter movement'});
    await toggle.click();assert.equal(await toggle.getAttribute('aria-pressed'),'false');
    assert.equal(await estimate.count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_motion_estimates')),'false');
    await page.reload();await page.getByRole('button',{name:'Map',exact:true}).click();
    assert.equal(await toggle.getAttribute('aria-pressed'),'false');
    await toggle.click();await estimate.waitFor();
    fixtureNow=at+121000;await page.clock.setFixedTime(new Date(fixtureNow));await page.waitForTimeout(2400);
    assert.equal(await estimate.count(),0,'estimate must disappear after two minutes');
    // A fresh observation recovers normal display; an explicit ground report removes it.
    ground=true;fixtureNow=at+122000;await page.clock.setFixedTime(new Date(fixtureNow));await page.waitForTimeout(6500);
    assert.equal(await estimate.count(),0);
    assert.equal(paths.includes('/health'),false,'status must use the existing flight response');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(name==='phone'){await page.setViewportSize({width:320,height:760});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
    assert.deepEqual(errors,[]);
    report.cases.push({name,checks:10,errors});console.log(JSON.stringify({name,passed:true,checks:10}));
    await context.close();
  }
}catch(error){report.error=error.stack;console.error(error);process.exitCode=1;}
finally{await browser?.close();server.kill();await writeFile(`${output}/report.json`,JSON.stringify(report,null,2)+'\n');}

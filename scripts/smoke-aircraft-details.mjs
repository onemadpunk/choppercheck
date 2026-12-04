// Isolated aircraft identity/photo fixtures. No flight/photo provider receives these requests.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const base='http://127.0.0.1:4179';
const output='tmp/aircraft-details-smoke';
await mkdir(output,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4179','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const report={fixture:'Synthetic identity, aircraft and photo responses; not real flights or photo permissions.',cases:[]};
let browser;
const revision='a'.repeat(40);
const image=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="160"><rect width="320" height="160" fill="#164e63"/><text x="90" y="85" fill="white">TEST IMAGE</text></svg>');
try {
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  for(const [name,viewport] of [['phone',{width:390,height:844}],['desktop',{width:1366,height:900}]]){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    const page=await context.newPage();
    const errors=[],requests=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
      if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now:Date.now(),ac:[
        ['4082a1','GXSAS'],['abc001','STATIC01'],['def001','PHOTO01'],['def002','BROKEN01'],['abc003','UNKNOWN01']
      ].map(([hex,flight],i)=>({hex,flight,category:'A7',lat:60.37+i*.01,lon:-4.06,seen_pos:1,alt_baro:2000,gs:140,track:21}))});
      if(url.pathname.startsWith('/aircraft-directory/')){
        requests.push(url.pathname);
        if(url.pathname.endsWith('manifest.json'))return json({schemaVersion:1,source:{revision,updatedAt:'2026-11-29T00:00:00Z'},shards:['ABC']});
        if(url.pathname.endsWith('/ABC.json'))return json({'001':['D-STATIC','EC45','AIRBUS HELICOPTERS H145']});
        return json({},404);
      }
      if(url.hostname==='api.adsbdb.com'){
        requests.push(url.href);
        if(url.pathname.endsWith('/aircraft/def001')||url.pathname.endsWith('/aircraft/def002')){
          const broken=url.pathname.endsWith('def002');
          return json({response:{aircraft:{mode_s:broken?'DEF002':'DEF001',registration:broken?'G-BROK':'G-PHOTO',icao_type:'EC45',type:'H145',registered_owner:'Fixture Leasing Company'}}});
        }
        return json({},404);
      }
      if(url.hostname==='api.planespotters.net'){
        requests.push(url.href);
        if(url.pathname.includes('/hex/'))return json({photos:[]});
        const reg=url.pathname.split('/').at(-1);
        if(reg==='G-XSAS')return json({},403);
        if(['D-STATIC','G-PHOTO','G-BROK'].includes(reg))return json({photos:[{thumbnail_large:{src:`https://fixture.test/${reg}.png`},link:'https://fixture.test/photo/1',photographer:'Fixture Photographer'}]});
        return json({photos:[]});
      }
      if(url.hostname==='fixture.test')return url.pathname.includes('G-BROK')?json({},404):route.fulfill({status:200,contentType:'image/svg+xml',body:image});
      if(url.pathname==='/api/rigs')return json({positions:{}});
      if(url.pathname==='/api/buoys')return json({stations:[]});
      if(url.pathname==='/api/vessels')return json({vessels:[]});
      if(url.pathname==='/api/schedules')return json({flights:[]});
      if(url.origin===base)return route.continue();
      return json({});
    });
    await page.goto(base+'/?new=1&rig=wos-glen-lyon-fpso');
    const open=async callsign=>{
      await page.getByRole('button',{name:'Flights',exact:true}).click();
      await page.getByRole('button',{name:new RegExp(`${callsign}.*Details`)}).click();
      const panel=page.getByRole('region',{name:`Aircraft details for ${callsign}`,exact:true});
      await panel.waitFor();return panel;
    };
    let panel=await open('GXSAS');
    await panel.getByText(/Aircraft photo unavailable/).waitFor();
    assert.match(await panel.innerText(),/G-XSAS/);assert.match(await panel.innerText(),/EC45/);assert.match(await panel.innerText(),/Gama Aviation/);
    assert.match(await panel.innerText(),/Checked ChopperCheck aircraft record/);
    assert.equal(await panel.locator('img').count(),0);
    await page.screenshot({path:`${output}/${name}-g-xsas.png`,fullPage:true});
    panel=await open('STATIC01');
    await panel.getByText('D-STATIC',{exact:true}).waitFor();
    let photo=panel.getByRole('img');await photo.scrollIntoViewIfNeeded();
    await photo.evaluate(img=>img.complete&&img.naturalWidth>0||new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;}));
    assert.match(await panel.innerText(),/Mictronics aircraft database/);assert.match(await panel.innerText(),/ODC-By/);
    assert.match(await panel.innerText(),/Photo © Fixture Photographer/);
    panel=await open('PHOTO01');
    await panel.getByText('G-PHOTO',{exact:true}).waitFor();
    photo=panel.getByRole('img');await photo.scrollIntoViewIfNeeded();
    await photo.evaluate(img=>img.complete&&img.naturalWidth>0||new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;}));
    assert.ok(requests.some(url=>url.endsWith('/photos/reg/G-PHOTO')));
    assert.match(await panel.innerText(),/Registered owner: Fixture Leasing Company/);
    assert.match(await panel.innerText(),/Operator not reported/);
    await page.screenshot({path:`${output}/${name}-resolved-photo.png`,fullPage:true});
    panel=await open('BROKEN01');
    if(await panel.getByRole('img').count()) await panel.getByRole('img').scrollIntoViewIfNeeded({timeout:1500}).catch(()=>{});
    await panel.getByText(/Aircraft photo unavailable/).waitFor();
    panel=await open('UNKNOWN01');
    await panel.getByText(/No aircraft photo returned/).waitFor();
    assert.match(await panel.innerText(),/Helicopter \(model unavailable\)/);
    assert.equal(requests.filter(url=>url.endsWith('/ABC.json')).length,1);
    assert.equal(requests.filter(url=>url.endsWith('/manifest.json')).length,1);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    if(name==='phone'){
      await page.setViewportSize({width:320,height:760});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.screenshot({path:`${output}/phone-unknown-320.png`,fullPage:true});
    }
    assert.deepEqual(errors,[]);
    report.cases.push({name,checks:8,errors,staticDirectoryRequests:requests.filter(url=>url.startsWith('/aircraft-directory/'))});
    console.log(JSON.stringify({name,passed:true,checks:8}));
    await context.close();
  }
}catch(error){report.error=error.stack;console.error(error);process.exitCode=1;}
finally{await browser?.close();server.kill();report.completedAt=new Date().toISOString();await writeFile(`${output}/report.json`,JSON.stringify(report,null,2)+'\n');}

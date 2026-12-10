// Isolated display/interaction regression: every non-local request is intercepted.
import {spawn} from 'node:child_process';import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';import {chromium} from 'playwright';
const base='http://127.0.0.1:4182',output='tmp/flight-panel-smoke';await mkdir(output,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4182','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const result={scope:'Synthetic aircraft and isolated preferences; no provider or user-profile traffic.',cases:[]};let browser;
try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 for(const[name,width]of[['small-phone',320],['phone',390],['tablet',768],['desktop',1366],['wide',1920]]){
  const height=width===320?760:width===390?844:900;
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),page=await context.newPage(),errors=[];
  await context.addInitScript(()=>localStorage.setItem('choppercheck_wx_view_mode','detailed'));
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),json=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now:Date.now(),ac:[
    {hex:'407abc',flight:'BHL64B',r:'G-TEST',t:'S92',lat:60.4,lon:-3.9,seen_pos:1,alt_baro:2000,gs:130,track:90},
    {hex:'478abc',flight:'HKS777',r:'LN-TEST',t:'EC75',lat:60.3,lon:-3.8,seen_pos:1,alt_baro:2500,gs:135,track:90},
    {hex:'407bbb',flight:'BAW111',r:'G-PLANE',t:'A320',lat:60.2,lon:-3.7,seen_pos:1,alt_baro:35000,gs:430,track:90}]});
   if(url.pathname==='/api/rigs')return json({positions:{}});if(url.pathname==='/api/buoys')return json({stations:[]});if(url.pathname==='/api/vessels')return json({vessels:[]});
   if(url.origin===base)return route.continue();return json({});
  });
  await page.goto(base+'/?new=0&rig=wos-glen-lyon-fpso');
  const tools=page.locator('header details').filter({has:page.getByText('Tools',{exact:true})}),summary=tools.locator('summary');
  await summary.click();const panel=tools.locator('[aria-label="Header tools"]');await panel.waitFor();
  const box=await panel.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=width&&box.y+box.height<=height-56);
  assert.equal(await panel.getByLabel('Choose rig or airport').inputValue(),'wos-glen-lyon-fpso');
  await panel.getByRole('button',{name:'Centre on My GPS',exact:true}).waitFor();
  // The menu must receive real pointer input above the map, not just exist behind it.
  const regionBox=await panel.getByLabel('Map region',{exact:true}).boundingBox();
  assert.ok(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('[aria-label="Header tools"]')!==null,{x:regionBox.x+10,y:regionBox.y+10}));
  await page.keyboard.press('Escape');assert.equal(await tools.getAttribute('open'),null);assert.equal(await summary.evaluate(el=>el===document.activeElement),true);
  await summary.click();await panel.getByLabel('Map region',{exact:true}).selectOption('norway_ncs');assert.equal(await tools.getAttribute('open'),null);
  await summary.click();await panel.getByLabel('Choose rig or airport').selectOption('wos-glen-lyon-fpso');
  assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_home_rig_id')),'wos-glen-lyon-fpso');
  const nav=page.getByRole('button',{name:'Flights',exact:true});if(await nav.isVisible())await nav.click();else await page.getByRole('button',{name:/^Flights \(/}).click();
  const aside=page.locator('aside'),cards=aside.getByRole('article',{name:/^Aircraft report /});
  await cards.nth(2).waitFor();assert.equal(await cards.count(),3);
  const category=aside.getByLabel('Flight aircraft filter'),operator=aside.getByLabel('Flight helicopter operator');
  await category.selectOption('offshore_heli');assert.equal(await cards.count(),2);
  await operator.selectOption('Bristow');assert.equal(await cards.count(),1);assert.match(await cards.first().innerText(),/BHL64B/);
  await aside.getByRole('searchbox',{name:'Search aircraft'}).fill('NO-MATCH');assert.equal(await cards.count(),0);
  await aside.getByRole('button',{name:'Clear filters',exact:true}).click();assert.equal(await cards.count(),3);assert.equal(await operator.inputValue(),'all');
  if(await page.getByLabel('Aircraft filter',{exact:true}).isVisible())assert.equal(await page.getByLabel('Aircraft filter',{exact:true}).inputValue(),'all');
  const report=aside.getByRole('article',{name:'Aircraft report BHL64B',exact:true});
  await report.getByRole('button',{name:'Pin tracked aircraft',exact:true}).click();await report.getByRole('button',{name:'Unpin tracked aircraft',exact:true}).waitFor();
  assert.equal(await page.getByRole('region',{name:'Aircraft details for BHL64B'}).count(),0);
  await page.screenshot({path:`${output}/${name}-flights.png`,fullPage:true});
  await summary.click();await panel.getByRole('button',{name:/BHL64B/}).waitFor();await page.mouse.click(2,200);assert.equal(await tools.getAttribute('open'),null);
  await report.getByRole('button',{name:'View aircraft report BHL64B',exact:true}).focus();await page.keyboard.press('Enter');
  await page.getByRole('region',{name:'Aircraft details for BHL64B'}).waitFor();await page.getByRole('button',{name:'Close flight details',exact:true}).click();
  await summary.click();await panel.getByRole('button',{name:'Sky Compass',exact:true}).click();
  await page.getByRole('button',{name:'Close sky compass',exact:true}).click();
  await summary.click();await panel.getByRole('button',{name:'Install App',exact:true}).click();
  await page.getByRole('button',{name:'Back to Live Radar',exact:true}).click();
  await summary.click();await panel.getByLabel('Site view',{exact:true}).selectOption('simple');
  assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_wx_view_mode')),'simple');
  await summary.click();await panel.getByLabel('Site view',{exact:true}).selectOption('detailed');
  assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_wx_view_mode')),'detailed');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  const header=page.locator('header.cc-app-header:visible');const hb=await header.boundingBox();assert.ok(hb.x>=0&&hb.width<=width);
  await summary.click();await page.screenshot({path:`${output}/${name}-tools.png`,fullPage:true});await page.keyboard.press('Escape');
  await context.setOffline(true);await header.getByText('OFFLINE',{exact:true}).waitFor();await context.setOffline(false);
  assert.deepEqual(errors,[]);result.cases.push({name,width,height,checks:16,errors});console.log(JSON.stringify({name,passed:true,checks:16}));await context.close();
 }
}catch(error){result.error=error.stack;console.error(error);process.exitCode=1;}
finally{await browser?.close();server.kill();await writeFile(output+'/report.json',JSON.stringify(result,null,2)+'\n');}

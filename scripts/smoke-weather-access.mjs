// Isolated click-path checks: the week must be visible, not merely somewhere in the DOM.
import {spawn} from 'node:child_process';import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';import {chromium} from 'playwright';
const base='http://127.0.0.1:4183',output='tmp/weather-access-smoke';await mkdir(output,{recursive:true});
import {forecastFixture as forecast, forecastNow as frozenNow} from './fixtures/weather.mjs';
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4183','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const report={scope:'Synthetic seven-day forecasts in disposable contexts; not operational weather evidence.',cases:[]};let browser;

try{
 for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
 const cases=[...['crew','pro'].flatMap(mode=>[[mode,320,760],[mode,390,844],[mode,1366,900]]),['pro',390,680],['gaps',390,680],['simple',390,844],['unavailable',390,844]];
 for(const[mode,width,height]of cases){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block'}),page=await context.newPage(),errors=[];
  await context.addInitScript(mode=>localStorage.setItem('choppercheck_wx_view_mode',mode==='simple'?'simple':'detailed'),mode);
  await page.clock.setFixedTime(new Date(frozenNow));page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url()),json=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname.startsWith('/api/om/')||/open-meteo\.com$/.test(url.hostname))return mode==='unavailable'?route.fulfill({status:503,body:'Unavailable fixture'}):json(forecast(url,mode==='gaps'));
   if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now:frozenNow,ac:[]});
   if(url.pathname==='/api/rigs')return json({positions:{}});if(url.pathname==='/api/buoys')return json({stations:[]});if(url.pathname==='/api/vessels')return json({vessels:[]});
   if(url.origin===base)return route.continue();return json({});
  });
  await page.goto(base+'/?new='+(mode==='crew'?'1':'0')+'&rig=wos-glen-lyon-fpso');
  const week=page.getByRole('region',{name:'Seven-day weather outlook',exact:true}),days=week.getByRole('group',{name:'Forecast days'}).getByRole('button');
  const visibleWeek=async()=>{
   await days.nth(6).waitFor();assert.equal(await days.count(),7);
   for(const day of await days.all()){
    const box=await day.boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height-56,'all seven days visible without scrolling or a drawer');
    assert.equal(await day.evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.bottom-2));}),true,'day card bottom is not clipped or covered by the footer');
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  };
  // Exactly one weather click from the rig's home screen or persistent Pro header.
  const shortcut=page.getByRole('button',{name:/^7-day weather for Glen Lyon/}).first();await shortcut.click();
  if(mode==='unavailable'){
   await week.getByText(/seven-day forecast is unavailable/).waitFor();assert.equal(await days.count(),0);
   assert.deepEqual(errors,[]);await page.screenshot({path:`${output}/unavailable.png`,fullPage:true});
   report.cases.push({mode,width,height,checks:3,errors});console.log(JSON.stringify({mode,width,passed:true,checks:3}));await context.close();continue;
  }
  await visibleWeek();
  if(mode==='gaps'){
   assert.match(await days.first().innerText(),/no gust data/);assert.match(await days.first().innerText(),/CAUTION/);
  }else if(mode!=='simple'){assert.match(await days.first().innerText(),/[1-9]\d*kt/);assert.match(await days.first().innerText(),/2m/);}
  await days.nth(1).click();assert.equal(await days.nth(1).getAttribute('aria-pressed'),'true');
  await page.screenshot({path:`${output}/${mode}-${width}-week.png`,fullPage:true});
  const scroller=page.locator('[data-weather-panel]');await scroller.evaluate(el=>el.scrollTop=el.scrollHeight);
  if(mode!=='simple'){assert.ok(await scroller.evaluate(el=>el.scrollTop)>500);assert.match(await page.locator('aside').innerText(),/Deck Restrictions/);}
  if(mode==='crew'){
   await page.getByRole('button',{name:'Map',exact:true}).click();
   await page.getByRole('button',{name:'Glen Lyon FPSO (GL)',exact:true}).getByText('Glen Lyon FPSO (GL)',{exact:true}).click();await visibleWeek();
  }else{
   await page.locator('header').getByRole('button',{name:/^7-day weather for Glen Lyon/}).click();await visibleWeek();
   assert.equal(await scroller.evaluate(el=>el.scrollTop),0);
   const radar=page.getByRole('button',{name:'Map',exact:true});if(await radar.isVisible())await radar.click();else await page.locator('header').getByRole('button',{name:'Back to map',exact:true}).click();
   if(mode==='pro'){
    await page.getByRole('button',{name:'Minimise rig card',exact:true}).click();
    const map=page.locator('.radar-map-root');
    if(width<640){
     const filters=map.getByRole('region',{name:'Map installations',exact:true});
     const all=filters.getByRole('button',{name:'All',exact:true});await all.click();
     const filterBox=await filters.boundingBox(),mapBox=await map.boundingBox();
     assert.ok(filterBox.height<=54,'installation choices occupy a single slim row');
     assert.ok(mapBox.y<=120,'a single toolbar row leaves the map starting within 120px');
     assert.ok(mapBox.height>=height*.73,'map retains at least 73% of the phone viewport');
     for(const name of [`Focus only on Glen Lyon FPSO (GL)`,'Favourites','All','Companies']){
      const control=filters.getByRole('button',{name,exact:true}),b=await control.boundingBox();
      assert.ok(b.height>=44&&b.x>=0&&b.x+b.width<=width,'filters stay visible with touch targets');
     }
     const focus=filters.getByRole('button',{name:'Focus only on Glen Lyon FPSO (GL)',exact:true});
     await focus.click();assert.equal(await focus.getAttribute('aria-pressed'),'true');
     assert.ok((await filters.boundingBox()).height<=54,'focus does not add another instruction row');
     await all.click();assert.equal(await focus.getAttribute('aria-pressed'),'false');
     const aircraft=page.getByLabel('Aircraft filter',{exact:true});await aircraft.selectOption('offshore_heli');
     assert.equal(await aircraft.inputValue(),'offshore_heli');await aircraft.selectOption('all');
     const tools=page.locator('header details summary');await tools.click();await page.getByRole('button',{name:'Toggle page alerts',exact:true}).click();await tools.click();await page.getByRole('button',{name:'Toggle page alerts',exact:true}).click();
     await filters.getByRole('button',{name:'Companies',exact:true}).click();
     await filters.getByRole('group',{name:'Installation companies'}).waitFor();await page.keyboard.press('Escape');
     const controls=map.locator('.map-controls'),controlsBox=await controls.boundingBox();
     assert.ok(controlsBox.height<=192,'map controls use four rows, not five');
     for(const name of ['Zoom In','Zoom Out','Center on Active Rig or Airport','Centre map on my GPS']){
      const control=controls.getByRole('button',{name,exact:true}),b=await control.boundingBox();
      assert.ok(b.width>=44&&b.height>=44&&b.y>=mapBox.y&&b.y+b.height<=mapBox.y+mapBox.height-60);
      assert.equal(await control.evaluate(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));}),true,'control is not covered');
     }
     const weather=page.locator('header').getByRole('button',{name:/^7-day weather for Glen Lyon/}),b=await weather.boundingBox();
     assert.ok(b.x>=0&&b.x+b.width<=width,'rig weather shortcut is not clipped');
     await page.screenshot({path:`${output}/pro-${width}-map.png`,fullPage:true});
     report.cases.push({mode:'phone-map',width,height,mapHeight:mapBox.height,filterHeight:filterBox.height,controlsHeight:controlsBox.height});
    }
    await (width<640?page.locator('header'):map).getByRole('button',{name:/^7-day weather for Glen Lyon/}).click();await visibleWeek();
   }else{
    await page.locator('header').getByRole('button',{name:/^7-day weather for Glen Lyon/}).click();await visibleWeek();
   }
   if(width>=1024){
    const quick=page.getByLabel('Quick rig or airport',{exact:true});assert.equal(await quick.isVisible(),true);assert.equal(await quick.inputValue(),'wos-glen-lyon-fpso');
    const baseValue=await quick.locator('option').filter({hasText:/^Sumburgh/}).first().getAttribute('value');assert.ok(baseValue);
    await quick.selectOption(baseValue);await page.locator('header').getByRole('button',{name:/^7-day weather for Sumburgh/}).waitFor();
    await quick.selectOption('wos-glen-lyon-fpso');await page.locator('header').getByRole('button',{name:/^7-day weather for Glen Lyon/}).click();await visibleWeek();
   }
  }
  assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_home_rig_id')),'wos-glen-lyon-fpso');
  assert.deepEqual(errors,[]);report.cases.push({mode,width,height,checks:9,errors});console.log(JSON.stringify({mode,width,passed:true,checks:9}));await context.close();
 }
 // Reproduce the user's saved Arran selection / Glen Lyon favourite, without a
 // shared rig URL overriding it. Closing a tab must not disguise the layout.
 {
  const context=await browser.newContext({viewport:{width:360,height:680},serviceWorkers:'block'});
  await context.addInitScript(()=>{
   const defaults={choppercheck_wx_view_mode:'detailed',choppercheck_new_look:'0',choppercheck_home_rig_id:'sar-goatfell-arran',choppercheck_favorite_rigs:'["wos-glen-lyon-fpso"]',choppercheck_rig_card_collapsed:'true'};
   for(const[key,value]of Object.entries(defaults))if(localStorage.getItem(key)===null)localStorage.setItem(key,value);
  });
  await context.route('**/*',route=>{
   const url=new URL(route.request().url()),json=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
   if(url.pathname.startsWith('/api/om/')||/open-meteo\.com$/.test(url.hostname))return json(forecast(url));
   if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now:frozenNow,ac:[]});
   if(url.pathname==='/api/rigs')return json({positions:{}});if(url.pathname==='/api/buoys')return json({stations:[]});if(url.pathname==='/api/vessels')return json({vessels:[]});
   if(url.origin===base)return route.continue();return json({});
  });
  let page=await context.newPage();await page.clock.setFixedTime(new Date(frozenNow));await page.goto(base);
  const focusName='Focus only on Arran / Goatfell MRT (ARRAN)';
  await page.getByRole('button',{name:focusName,exact:true}).click();
  assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_single_rig_focus')),'true');
  await page.close();page=await context.newPage();await page.clock.setFixedTime(new Date(frozenNow));await page.goto(base);
  await page.locator('header').getByRole('button',{name:'7-day weather for Arran / Goatfell MRT (ARRAN)',exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:focusName,exact:true}).getAttribute('aria-pressed'),'true');
  assert.ok((await page.locator('.radar-map-root').boundingBox()).y<=120);
  assert.ok((await page.getByRole('region',{name:'Map installations'}).boundingBox()).height<=54);
  await page.screenshot({path:`${output}/arran-reopened-360.png`,fullPage:true});
  await page.locator('header').getByRole('button',{name:/^7-day weather for Arran/}).click();
  const days=page.getByRole('group',{name:'Forecast days'}).getByRole('button');await days.nth(6).waitFor();
  assert.equal(await days.evaluateAll(elements=>elements.every(el=>{const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.bottom-2));})),true);
  await page.getByRole('button',{name:'Map',exact:true}).click();
  await page.locator('[aria-label="Saved locations"]').getByRole('button',{name:'Glen Lyon FPSO (GL)',exact:true}).click();
  await page.locator('header').getByRole('button',{name:/^7-day weather for Glen Lyon/}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  report.cases.push({mode:'saved-arran-reopened',width:360,height:680,checks:8});await context.close();
 }
}catch(error){report.error=error.stack;console.error(error);process.exitCode=1;}
finally{await browser?.close();server.kill();await writeFile(output+'/report.json',JSON.stringify(report,null,2)+'\n');}

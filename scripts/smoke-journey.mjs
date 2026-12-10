// Isolated journey fixtures: no operator/aircraft requests reach upstream providers.
import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base='http://127.0.0.1:4181',output='tmp/journey-smoke';await mkdir(output,{recursive:true});
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4181','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const result={fixture:'Synthetic schedules, aircraft and user-entered connections; not actual flight/connection evidence.',cases:[]};let browser;
try{
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  for(const[name,viewport]of[['phone',{width:390,height:844}],['small-phone',{width:320,height:760}],['desktop',{width:1366,height:900}]]){
    const context=await browser.newContext({viewport,serviceWorkers:'block'}),page=await context.newPage(),errors=[];
    let now=new Date().setUTCHours(12,0,0,0),status='On Time';const day=new Date(now).toISOString().slice(0,10);
    page.on('pageerror',e=>errors.push(e.message));await page.clock.setFixedTime(new Date(now));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
      if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now,ac:[
        {hex:'407abc',flight:'BHL64B',r:'G-TEST',t:'S92',lat:60.1,lon:-2.8,seen_pos:1,alt_baro:'ground',gs:0,track:0},
        {hex:'407bbb',flight:'LOG900',r:'G-PLANE',t:'DHC6',lat:60.2,lon:-2.7,seen_pos:1,alt_baro:9000,gs:160,track:30},
      ]});
      if(url.pathname==='/api/schedules'){
        const operator=url.searchParams.get('operator'),urls={'Sumburgh Airport':'https://www.hial.co.uk/sumburgh-airport',Bristow:'https://www.bristowgroup.com/flight-status',OHS:'https://ultimate-aviation.net/flight-times/',NHV:'https://flights.nhv.be/'};
        return json({operator,base:url.searchParams.get('base'),date:url.searchParams.get('date'),fetchedAt:now,sourceUrl:urls[operator],sourceUpdatedLabel:null,
          flights:operator==='Bristow'?[{id:'out-64',flightNumber:'64B',route:'EGPB / GL',scheduledDeparture:'10:00',actualDeparture:null,estimatedArrival:'12:30',actualArrival:null,status,notes:'Follow your employer’s check-in instruction.'}]:[]});
      }
      if(url.pathname==='/api/rigs')return json({positions:{}});if(url.pathname==='/api/buoys')return json({stations:[]});if(url.pathname==='/api/vessels')return json({vessels:[]});
      if(url.hostname==='api.adsbdb.com'||url.hostname==='api.planespotters.net')return json({},404);
      if(url.origin===base)return route.continue();return json({});
    });
    await page.goto(base+'/?new=1&rig=wos-glen-lyon-fpso');
    await page.getByRole('button',{name:'Flights',exact:true}).click();await page.getByRole('button',{name:/^My journey/}).click();
    const journey=page.getByRole('region',{name:'My journey',exact:true});await journey.waitFor();
    await journey.getByRole('button',{name:'Add a connection',exact:true}).click();
    const form=page.getByRole('form',{name:'Add journey connection'});
    await form.getByLabel('Flight number or callsign (optional)',{exact:true}).fill('LOG900');
    await form.getByLabel('From',{exact:true}).fill('Aberdeen');await form.getByLabel('To',{exact:true}).fill('Sumburgh');
    await form.getByRole('button',{name:'Add connection',exact:true}).click();
    assert.match(await journey.innerText(),/Fixed wing/);assert.match(await journey.innerText(),/Your entry/);
    await page.getByRole('button',{name:'Map',exact:true}).click();
    await page.getByLabel('Aircraft filter',{exact:true}).selectOption('offshore_heli');
    await page.getByRole('button',{name:'Flights',exact:true}).click();await page.getByRole('button',{name:/^My journey/}).click();
    await journey.getByRole('button',{name:'View aircraft report →',exact:true}).click();
    await page.getByRole('region',{name:'Aircraft details for LOG900'}).waitFor();
    // Leaflet's icon wrapper is deliberately zero-sized; the attached child draws the aircraft.
    await page.locator('.leaflet-marker-icon[title^="LOG900 ·"]').waitFor({state:'attached'});
    assert.equal(await page.getByLabel('Aircraft filter',{exact:true}).inputValue(),'offshore_heli');
    await page.getByRole('button',{name:'Flights',exact:true}).click();await page.getByRole('button',{name:/^My journey/}).click();
    await journey.getByRole('button',{name:'Find a published flight',exact:true}).click();
    await page.getByRole('button',{name:'Save Bristow 64B to my journey',exact:true}).click();await journey.waitFor();
    const legs=journey.getByRole('list',{name:'Saved journey legs'}).locator(':scope > li');
    await page.waitForFunction(()=>document.querySelector('[aria-label="My journey"]')?.textContent.includes('Reported on ground'));
    assert.equal(await legs.count(),2);assert.match(await legs.nth(1).innerText(),/Published flight/);
    assert.match(await legs.nth(1).innerText(),/Ground status does not confirm/);assert.match(await legs.nth(1).innerText(),/On Time/);
    assert.equal(await legs.nth(1).getByText('Actual departure',{exact:true}).count(),0);
    await page.screenshot({path:`${output}/${name}-connections.png`,fullPage:true});
    await journey.getByRole('button',{name:'Move leg 2 earlier',exact:true}).click();assert.match(await legs.first().innerText(),/64B/);
    await journey.getByRole('button',{name:'Edit leg 2',exact:true}).click();
    const edit=page.getByRole('form',{name:'Edit journey connection'});
    await edit.getByLabel('Flight number or callsign (optional)',{exact:true}).fill('LOG901');await edit.getByRole('button',{name:'Save changes',exact:true}).click();
    assert.match(await legs.nth(1).innerText(),/LOG901/);
    await page.reload();await page.getByRole('button',{name:'Flights',exact:true}).click();await page.getByRole('button',{name:/^My journey/}).click();
    await journey.waitFor();assert.equal(await legs.count(),2);assert.match(await legs.first().innerText(),/64B/);
    assert.match(await legs.nth(1).innerText(),/LOG901/);
    // Save the same board selection again: plan stays at two legs.
    await journey.getByRole('button',{name:'Find a published flight',exact:true}).click();await page.getByRole('button',{name:'View saved Bristow 64B in my journey',exact:true}).click();
    assert.equal(await legs.count(),2);
    await legs.first().getByRole('button',{name:'View aircraft report →',exact:true}).click();
    const panel=page.getByRole('region',{name:'Aircraft details for BHL64B'});await panel.waitFor();
    assert.match(await panel.getByLabel('Tracking status').innerText(),/Reported on ground/);
    assert.equal(await panel.getByText(/~\d+m GS/).count(),0);
    await page.getByRole('button',{name:'Flights',exact:true}).click();await page.getByRole('button',{name:/^My journey/}).click();
    // Expire the shared browser cache, then read a real changed source state from the fixture.
    now+=130000;status='Cancelled';await page.clock.setFixedTime(new Date(now));
    await journey.getByRole('button',{name:'Find a published flight',exact:true}).click();await page.getByRole('button',{name:'View saved Bristow 64B in my journey',exact:true}).click();
    await journey.getByText('Cancelled',{exact:true}).waitFor();assert.equal(await legs.first().getByRole('button',{name:'View aircraft report →',exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_home_rig_id')),'wos-glen-lyon-fpso');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.screenshot({path:`${output}/${name}-journey.png`,fullPage:true});
    await journey.getByRole('button',{name:'Remove leg 2',exact:true}).click();assert.equal(await legs.count(),1);
    assert.match(await legs.first().innerText(),/64B/);
    await journey.getByRole('button',{name:/Weather for selected location/}).click();
    await page.getByRole('button',{name:'Deck Restrictions / Hdg',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('choppercheck_home_rig_id')),'wos-glen-lyon-fpso');
    await page.getByRole('button',{name:'Flights',exact:true}).click();await page.getByRole('button',{name:/^My journey/}).click();
    await page.locator('header details summary').click();await page.getByLabel('Site view',{exact:true}).selectOption('detailed');
    const flightsNav=page.getByRole('button',{name:'Flights',exact:true});
    if(await flightsNav.isVisible())await flightsNav.click();else await page.getByRole('button',{name:/^Flights \(/}).click();
    await page.getByRole('button',{name:/^My journey/}).click();assert.equal(await legs.count(),1);
    await page.getByRole('button',{name:'Helicopters',exact:true}).click();
    const sidebar=page.locator('aside');await sidebar.getByText('Official boards & resources',{exact:true}).click();
    await sidebar.getByRole('link',{name:'Bristow ↗',exact:true}).waitFor();
    assert.equal(await sidebar.getByRole('link',{name:'HeliMet (HMS) ↗',exact:true}).isVisible(),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    assert.deepEqual(errors,[]);result.cases.push({name,checks:15,errors});console.log(JSON.stringify({name,passed:true,checks:15}));await context.close();
  }
}catch(error){result.error=error.stack;console.error(error);process.exitCode=1;}
finally{await browser?.close();server.kill();await writeFile(`${output}/report.json`,JSON.stringify(result,null,2)+'\n');}

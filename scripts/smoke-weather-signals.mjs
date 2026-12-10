// Isolated local rendering checks. All weather and aircraft requests are synthetic.
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = process.env.WEATHER_SMOKE_BASE || 'http://127.0.0.1:4178';
if (!['127.0.0.1','localhost'].includes(new URL(base).hostname)) throw new Error('Weather fixtures require a local server');
const output = 'tmp/weather-signal-smoke';
await mkdir(output,{recursive:true});
const server = process.env.WEATHER_SMOKE_BASE ? null : spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--port','4178','--strictPort','--host','127.0.0.1'],{stdio:'ignore'});
const report = {fixture:'Synthetic mixed weather events; not evidence of real conditions.',cases:[]};
let browser;

function forecast(url) {
  const times = Array.from({length:168},(_,i)=>new Date(new Date().setUTCHours(0,0,0,0)+i*3600_000).toISOString().slice(0,16));
  const lats = (url.searchParams.get('latitude') || '60').split(',').map(Number);
  const lons = (url.searchParams.get('longitude') || '-4').split(',').map(Number);
  const fields = (url.searchParams.get('hourly') || '').split(',');
  const point = (lat,lon) => {
    const natural = lon >= -1.5;
    const showers = lon > -4 && lon < -1.5;
    const values = {
      wind_speed_10m:14,wind_gusts_10m:20,wind_direction_10m:240,wind_speed_80m:18,wind_direction_80m:240,
      wind_speed_950hPa:20,wind_direction_950hPa:250,wind_speed_925hPa:22,wind_direction_925hPa:250,
      wind_speed_850hPa:25,wind_direction_850hPa:260,temperature_950hPa:-2,
      temperature_925hPa:showers?5:-4,geopotential_height_925hPa:760,
      temperature_850hPa:-8,geopotential_height_850hPa:1460,temperature_700hPa:-18,geopotential_height_700hPa:3000,
      temperature_500hPa:-30,geopotential_height_500hPa:5500,
      temperature_2m:showers?9:1,dew_point_2m:-2,relative_humidity_2m:70,
      visibility:15000,precipitation:showers?0.5:5,showers:showers?0.5:2,
      cape:natural?800:50,weather_code:natural?95:80,freezing_level_height:600,
      pressure_msl:1012,cloud_cover_low:75,cloud_cover_mid:0,cloud_cover_high:0,
      wave_height:2,wave_period:8,wave_direction:240,sea_surface_temperature:10,swell_wave_height:1,swell_wave_period:8,swell_wave_direction:240,
    };
    return {latitude:lat,longitude:lon,elevation:0,utc_offset_seconds:0,
      hourly:Object.fromEntries([['time',times],...fields.map(field=>[field,times.map(()=>values[field]??0)])]),
      current:{time:Date.now()/1000,temperature_2m:values.temperature_2m,wind_speed_10m:14,wind_gusts_10m:20,wind_direction_10m:240,visibility:15000,pressure_msl:1012}};
  };
  return lats.length>1?lats.map((lat,i)=>point(lat,lons[i])):point(lats[0],lons[0]);
}

try {
  let ready=false;
  for(let i=0;i<60;i++){try{if((await fetch(base)).ok){ready=true;break;}}catch{}await new Promise(resolve=>setTimeout(resolve,250));}
  if(!ready)throw new Error('Local weather test server did not start');
  browser=await chromium.launch(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{});
  for(const [name,viewport] of [['phone',{width:390,height:844}],['desktop',{width:1366,height:900}]]){
    const context=await browser.newContext({viewport,serviceWorkers:'block'});
    await context.addInitScript(()=>{
      localStorage.setItem('choppercheck_wx_view_mode','detailed');
      localStorage.setItem('choppercheck_rig_card_collapsed','true');
      localStorage.setItem('choppercheck_lightning_key_collapsed','false');
    });
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const json=body=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
      if(url.pathname.startsWith('/api/om/')||/open-meteo\.com$/.test(url.hostname))return json(forecast(url));
      if(url.pathname==='/api/flights'||url.hostname==='api.airplanes.live')return json({source:'airplanes.live',now:Date.now(),ac:[]});
      if(url.pathname==='/api/rigs')return json({positions:{}});
      if(url.pathname==='/api/buoys')return json({stations:[]});
      if(url.origin===base)return route.continue();
      return json({});
    });
    await page.goto(base+'/?new=0&rig=wos-glen-lyon-fpso');
    await page.getByRole('button',{name:'Minimise rig card',exact:true}).click();
    if(name==='phone') await page.getByRole('button',{name:'Toggle lightning and shower estimates',exact:true}).click();
    else await page.getByRole('button',{name:'⚡ Lightning / showers (est.)',exact:true}).click();
    const legend=page.getByRole('region',{name:'Weather event colours',exact:true});
    await legend.waitFor();
    assert.match(await legend.innerText(),/Triggered-lightning conditions/);
    assert.match(await legend.innerText(),/Natural thunderstorm signal/);
    assert.match(await legend.innerText(),/Convective showers/);
    assert.match(await legend.innerText(),/Reported lightning strikes/);
    assert.doesNotMatch(await legend.innerText(),/Met Office “Low”|Met Office “Medium”/);
    await page.getByRole('button',{name:'Zoom Out',exact:true}).click();
    await page.waitForTimeout(350); // Let Leaflet finish its 250ms zoom before the next step.
    await page.getByRole('button',{name:'Zoom Out',exact:true}).click();
    await page.waitForTimeout(350);
    const canvas=page.locator('canvas[data-weather-canvas="heatmap"]');
    // Verify rendered pixels, not just a legend that could disagree with the canvas.
    const countColours=element=>{
      const pixels=element.getContext('2d').getImageData(0,0,element.width,element.height).data;
      const colours=[[192,132,252],[251,146,60],[56,189,248]];
      return colours.map(rgb=>{let count=0;for(let i=0;i<pixels.length;i+=4){if(pixels[i+3]>20&&rgb.every((channel,j)=>Math.abs(pixels[i+j]-channel)<=4))count++;}return count;});
    };
    let counts=[];
    for(let i=0;i<50;i++){counts=await canvas.evaluate(countColours);if(counts.every(count=>count>20))break;await page.waitForTimeout(200);}
    assert.ok(counts.every(count=>count>20),JSON.stringify({name,counts}));
    const swatches=await legend.locator('[data-weather-kind] > span:first-child').evaluateAll(elements=>elements.map(element=>getComputedStyle(element).backgroundColor==='rgba(0, 0, 0, 0)'?getComputedStyle(element).color:getComputedStyle(element).backgroundColor));
    assert.equal(new Set(swatches).size,4);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await page.screenshot({path:`${output}/${name}-event-colours.png`,fullPage:true});
    if(name==='phone'){
      await page.setViewportSize({width:320,height:760});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.screenshot({path:`${output}/${name}-event-colours-320.png`,fullPage:true});
    }
    let irelandPixels;
    if(name==='desktop'){
      await page.getByRole('button',{name:'Show UK, Ireland and North Sea tracking area',exact:true}).click();
      await page.waitForTimeout(900);
      await page.locator('header details summary').click();await page.getByRole('button',{name:'Hide map controls',exact:true}).click();
      // Project the known UK/IRE fit bounds into this canvas using Web Mercator.
      // This checks actual western-Ireland pixels without exposing map internals.
      irelandPixels=await canvas.evaluate(element=>{
        const y=lat=>(1-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/Math.PI)/2;
        const width=element.width,height=element.height;
        const zoom=Math.floor(Math.min(Math.log2((width-40)/(13/360*256)),Math.log2((height-40)/((y(49.6)-y(61.2))*256))));
        const world=256*2**zoom;
        const centreY=(y(49.6)+y(61.2))/2;
        return [[51.4,-10.7],[53.5,-10.2],[55.4,-8.3]].map(([lat,lon])=>{
          const px=Math.round(width/2+(lon+4.5)/360*world);
          const py=Math.round(height/2+(y(lat)-centreY)*world);
          const rgba=Array.from(element.getContext('2d').getImageData(px,py,1,1).data);
          return {lat,lon,px,py,rgba};
        });
      });
      for(const pixel of irelandPixels){
        assert.ok(pixel.rgba[3]>20,`Western Ireland shading missing: ${JSON.stringify(pixel)}`);
        assert.ok([192,132,252].every((channel,i)=>Math.abs(pixel.rgba[i]-channel)<=5),`Expected triggered fixture colour: ${JSON.stringify(pixel)}`);
      }
      await page.screenshot({path:`${output}/ireland-coverage.png`,fullPage:true});
    }
    assert.deepEqual(errors,[]);
    report.cases.push({name,renderedPixelCounts:{triggered:counts[0],thunderstorm:counts[1],showers:counts[2]},irelandPixels,errors});
    console.log(JSON.stringify({name,passed:true,counts}));
    await context.close();
  }
}catch(error){report.error=error.stack;console.error(error);process.exitCode=1;}
finally{
  await browser?.close();
  server?.kill();
  report.completedAt=new Date().toISOString();
  await writeFile(`${output}/report.json`,JSON.stringify(report,null,2)+'\n');
}

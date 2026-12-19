import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import type {Forecast,Place} from '../lib/weather.ts';

// Render the actual layered component, content, graphs and details. Effects do
// not run during SSR, so these tests need no forecast/network/component mocks.
const require=createRequire(import.meta.url),root=fileURLToPath(new URL('../',import.meta.url));
const modules=new Map<string,{exports:any}>();
function sourceModule(file:string):any{
 const candidate=path.resolve(root,file),resolved=[candidate,`${candidate}.ts`,`${candidate}.tsx`].find(value=>existsSync(value));
 if(!resolved)throw new Error(`Missing local module ${file}`);
 if(modules.has(resolved))return modules.get(resolved)!.exports;
 const module={exports:{}};modules.set(resolved,module);
 const source=readFileSync(resolved,'utf8').replace(/import\.meta\.env/g,"({BASE_URL:'/'})");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 const localRequire=(name:string)=>name.endsWith('.css')?{}:name.startsWith('@/')?sourceModule(name.slice(2)):name.startsWith('.')?sourceModule(path.relative(root,path.resolve(path.dirname(resolved),name))):require(name);
 const execute=vm.runInThisContext(`(function(exports,require,module){${code}\n})`,{filename:resolved});execute(module.exports,localRequire,module);
 return module.exports;
}
const {CityScreen}=sourceModule('components/city-screen.tsx'),{CityForecastContent}=sourceModule('components/city-forecast-content.tsx');
const prefs={theme:'light',unit:'C',wind:'mph',rain:'mm',feelsLike:false,nightConditions:false};
const places:Place[]=[{id:'ny',name:'New York',region:'New York',latitude:40.7,longitude:-74,timezone:'America/New_York'},{id:'chi',name:'Chicago',region:'Illinois',latitude:41.8,longitude:-87.6,timezone:'America/Chicago'},{id:'lon',name:'London',region:'United Kingdom',latitude:51.5,longitude:-.1,timezone:'Europe/London'}];
function forecast(city:number):Forecast{
 const daily=Array.from({length:10},(_,i)=>({time:new Date(Date.UTC(2026,11,2+i,12)).toISOString(),conditionCode:['Clear','Snow','Rain'][city],temperature:18-city*10-i,temperatureMax:18-city*10-i,temperatureMin:8-city*10-i,temperatureApparent:17-city*10-i,temperatureMaxApparent:17-city*10-i,temperatureMinApparent:7-city*10-i,temperatureDewPointAverage:4-city*3,daylight:true}));
 return{source:'weatherkit',fetchedAt:daily[0].time,current:daily[0],daily,hourly:daily,alertsStatus:'available'};
}
const content=(city:number,preview=false)=>React.createElement(CityForecastContent,{place:places[city],forecast:forecast(city),prefs,view:'daily',index:0,busy:false,preview});
function render(active:number){return renderToStaticMarkup(React.createElement(CityScreen,{enabled:true,busy:false,label:`${places[active].name} forecast`,onClose:()=>{},onSwipe:()=>true,canPrevious:active>0,canNext:active<2,previous:active>0?content(active-1,true):undefined,next:active<2?content(active+1,true):undefined},content(active)));}

test('the real neighboring city forecasts are mounted before any gesture and remain inert',()=>{
 const html=render(1),previous=html.slice(html.indexOf('city-preview is-previous'),html.indexOf('city-preview is-next')),next=html.slice(html.indexOf('city-preview is-next'),html.indexOf('class="city-page"')),active=html.slice(html.indexOf('class="city-page"'));
 for(const layer of [previous,next]){assert.match(layer,/aria-hidden="true" inert=""/);assert.match(layer,/class="forecast-chart"/);assert.match(layer,/class="selection-summary"/);assert.match(layer,/class="weather-details"/);}
 assert.match(previous,/<h1>New York<\/h1>/);assert.match(previous,/Sunny/);assert.match(previous,/>18°<\/span>/);
 assert.match(next,/<h1>London<\/h1>/);assert.match(next,/Rain/);assert.match(next,/>-2°<\/span>/);
 assert.match(active,/aria-label="Chicago forecast"/);assert.match(active,/<h1>Chicago<\/h1>/);assert.match(active,/Snow/);assert.match(active,/>8°<\/span>/);
 assert.equal((active.match(/<h1>/g)||[]).length,1);assert.equal((html.match(/id="weather-alerts-title"/g)||[]).length,1);
 const ids=Array.from(html.matchAll(/\bid="([^"]+)"/g),match=>match[1]);assert.equal(new Set(ids).size,ids.length,'hidden graphs must not duplicate SVG or accessibility IDs');
});

test('first and last cities mount only their real saved-order neighbor, with no wrapping',()=>{
 const first=render(0);assert.doesNotMatch(first,/city-preview is-previous/);assert.match(first,/city-preview is-next/);assert.doesNotMatch(first,/<h1>London<\/h1>/);
 const last=render(2);assert.match(last,/city-preview is-previous/);assert.doesNotMatch(last,/city-preview is-next/);assert.doesNotMatch(last,/<h1>New York<\/h1>/);
});

test('a preview and its eventual active card use the same forecast graph, summary and detail values',()=>{
 const preview=renderToStaticMarkup(content(1,true)),active=renderToStaticMarkup(content(1));
 const visibleCore=(html:string)=>html.slice(0,html.indexOf('<section class="weather-alerts"')>=0?html.indexOf('<section class="weather-alerts"'):html.indexOf('<section class="precipitation-section"'));
 assert.equal(visibleCore(preview),visibleCore(active));
 assert.match(preview,/Snow, with a high of 8° and a low of -2°/);assert.match(preview,/Avg\. dew point/);assert.match(preview,/from 5 AM to 10 PM/);
});

test('daily cards and full graphs replace just the weekday and retain the accessible forecast',()=>{
 const {ForecastGraph}=sourceModule('components/forecast-graph.tsx');
 const data=forecast(0);
 data.daily.forEach((d,i)=>{d.time=new Date(Date.UTC(2026,11,24+i,12)).toISOString();});
 data.hourly=[{...data.current,time:'2026-12-25T04:00:00Z'},{...data.current,time:'2026-12-25T05:00:00Z'}];
 const graph=(view:'hourly'|'daily',compact:boolean)=>renderToStaticMarkup(React.createElement(ForecastGraph,{data,view,index:1,onSelect:()=>{},prefs,timezone:places[0].timezone,nights:[],compact}));
 const primary=(html:string)=>Array.from(html.matchAll(/class="graph-time(?: graph-holiday)?"[^>]*>([^<]+)<\/text>/g),match=>match[1]);
 for(const compact of [true,false]){
  const daily=graph('daily',compact);
  assert.deepEqual(primary(daily),['T','🎄','S','S','M','T','W','🥂','🎉','S']);
  assert.deepEqual(primary(graph('hourly',compact)),['NOW','Fri']);
  if(compact)assert.doesNotMatch(daily,/graph-secondary/);
  else{
   assert.match(daily,/class="graph-secondary"[^>]*>25<\/text>/);
   assert.match(daily,/aria-label="Friday, Dec 25, Christmas Day, high 17 degrees, low 7 degrees, Clear" aria-pressed="true"/);
  }
 }
});

test('conversion targets use the active Feels Like series and the opposite detail series',()=>{
 const data=forecast(0);
 Object.assign(data.daily[0],{temperatureApparentMax:22,temperatureApparentMin:12,windSpeed:36,precipitationAmount:25.4,humidity:.75});
 const html=renderToStaticMarkup(React.createElement(CityForecastContent,{place:places[0],forecast:data,prefs:{...prefs,feelsLike:true},view:'daily',index:0,busy:false}));
 assert.match(html,/class="current-temperature" data-units="17°C · 63°F"/);
 assert.match(html,/data-units="22°C · 72°F"[^>]*class="graph-temperature is-selected"/);
 assert.match(html,/data-units="12°C · 54°F"[^>]*class="graph-temperature is-selected"/);
 assert.match(html,/<span data-units="22°C · 72°F">22°<\/span>/);
 assert.match(html,/data-units="18° \/ 8°C · 64° \/ 46°F"><dt>Actual Temp/);
 assert.match(html,/data-units="22 mph · 36 km\/h · 10 m\/s"><dt>Wind/);
 assert.match(html,/data-units="25.4 mm · 1 in"><dt>Rain/);
 assert.match(html,/data-units="75% · 3\/4"><dt>Humidity/);
 assert.doesNotMatch(html,/data-units="[^"]*(undefined|NaN|—)/);
});

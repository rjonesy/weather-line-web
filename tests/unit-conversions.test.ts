import {test} from 'node:test';
import assert from 'node:assert/strict';
import {temperatureUnits, rangeUnits, windUnits, rainUnits, clockUnits, uvUnits, percentUnits, precipDayUnits} from '../lib/unit-conversions.ts';
import {closestReading, watchValuePress} from '../lib/value-press.ts';

test('temperatures and ranges use the original readings and keep the preferred scale first', () => {
  assert.equal(temperatureUnits(0,'F'),'32°F · 0°C');
  assert.equal(temperatureUnits(-6,'C'),'-6°C · 21°F');
  assert.equal(temperatureUnits(-40,'F'),'-40°F · -40°C');
  assert.equal(temperatureUnits(22.6,'F'),'73°F · 23°C');
  assert.equal(rangeUnits({high:21, low:-1},'F'),'70° / 30°F · 21° / -1°C');
  assert.equal(rangeUnits({high:0},'C'),'0°C · 32°F');
  assert.equal(temperatureUnits(undefined,'C'),undefined);
  assert.equal(temperatureUnits(NaN,'C'),undefined);
});

test('wind, accumulated rain and instantaneous intensity keep their own dimensions', () => {
  assert.equal(windUnits(36,'mph'),'22 mph · 36 km/h · 10 m/s');
  assert.equal(windUnits(26,'km/h'),'26 km/h · 16 mph · 7.2 m/s');
  assert.equal(rainUnits(25.4,'mm'),'25.4 mm · 1 in');
  assert.equal(rainUnits(1.5,'in'),'0.06 in · 1.5 mm');
  assert.equal(rainUnits(0.1,'mm',true),'0.1 mm/h · <0.01 in/h');
  assert.equal(rainUnits(0,'in'),'0 in · 0 mm');
  assert.equal(windUnits(undefined,'km/h'),undefined);
  assert.equal(rainUnits(undefined,'in'),undefined);
});

test('local clock conversions honor daylight saving, midnight and noon', () => {
  assert.equal(clockUnits('2026-12-25T05:00:00Z','America/New_York'),'12:00 AM · 00:00');
  assert.equal(clockUnits('2026-07-04T16:00:00Z','America/New_York'),'12:00 PM · 12:00');
  assert.equal(clockUnits('2026-07-04T01:35:00Z','America/Chicago'),'8:35 PM · 20:35');
  assert.equal(clockUnits(undefined,'UTC'),undefined);
});

test('unitless values use fractions, odds, index bands and climate-month shares', () => {
  assert.equal(percentUnits(.75),'75% · 3/4');
  assert.equal(percentUnits(.3,true),'30% · 3 in 10');
  assert.equal(percentUnits(0,true),'0% · 0 in 100');
  assert.equal(uvUnits(0),'UV 0 · Low');
  assert.equal(uvUnits(3),'UV 3 · Moderate');
  assert.equal(uvUnits(11),'UV 11 · Extreme');
  assert.equal(precipDayUnits(15,4),'15 days · 50% of month');
});

test('overlaid chart targets resolve to the nearest visible reading, including staggered lows', () => {
  const point = (left:number, top:number, width=18) => ({getBoundingClientRect:()=>({left,top,width,height:14})});
  const high=point(11,50),low=point(31,172),other=point(71,185), hidden=point(30,170,0);
  const chart={querySelectorAll:()=>[high,hidden,low,other]} as unknown as Element;
  assert.equal(closestReading(chart,42,175),low);
  assert.equal(closestReading(chart,76,184),other);
  assert.equal(closestReading(chart,25,52),high);
  assert.equal(closestReading(chart,150,142),undefined);
});

function pressHarness() {
  const messages:(string|null)[]=[];
  let now=0,id=0;
  const timers=new Map<number,{due:number;callback:()=>void}>();
  const win=Object.assign(new EventTarget(),{
    setTimeout(callback:()=>void,delay:number){timers.set(++id,{callback,due:now+delay});return id;},
    clearTimeout(key:number){timers.delete(key);},
  });
  const doc=Object.assign(new EventTarget(),{defaultView:win});
  class Value extends EventTarget {
    closest(selector:string){return selector.startsWith('[data-units]')?this:null;}
    hasAttribute(){return false;}
    getAttribute(key:string){return key==='data-units'?'50°F · 10°C':null;}
    contains(el:unknown){return el===this;}
  }
  const el=new Value();
  const root={ownerDocument:doc,contains:(node:unknown)=>node===el} as unknown as HTMLElement;
  const original=globalThis.Element;
  Object.assign(globalThis,{Element:Value});
  const stop=watchValuePress(root, message=>messages.push(message));
  return {
    messages,
    send(type:string,overrides:Record<string,unknown>={}){
      const event=new Event(type,{cancelable:true});
      for(const [key,value] of Object.entries({target:el,timeStamp:now,button:0,detail:1,pointerId:4,isPrimary:true,clientX:20,clientY:30,...overrides}))
        Object.defineProperty(event,key,{value});
      doc.dispatchEvent(event);
      return event.defaultPrevented;
    },
    advance(delta:number){
      now+=delta;
      for(const [key,task] of timers)if(task.due<=now){timers.delete(key);task.callback();}
    },
    stop,
    cleanup(){stop();if(original)Object.assign(globalThis,{Element:original});else Reflect.deleteProperty(globalThis,'Element');},
  };
}

test('a conversion stays up throughout a hold and disappears on release before the compatibility click', t=>{
  const h=pressHarness();t.after(h.cleanup);
  h.send('pointerdown');h.advance(410);
  assert.deepEqual(h.messages,[]);
  h.send('pointermove',{clientX:24});h.advance(20);
  assert.deepEqual(h.messages,['50°F · 10°C']);
  h.advance(5000);
  h.send('pointerup',{pointerId:9});
  assert.deepEqual(h.messages,['50°F · 10°C']);
  h.send('pointerup');
  assert.deepEqual(h.messages,['50°F · 10°C',null]);
  assert.equal(h.send('click',{detail:0}),false);
  assert.equal(h.send('click'),true);
  assert.equal(h.send('click'),false);
  h.advance(3000);
  assert.deepEqual(h.messages,['50°F · 10°C',null]);
});

test('interruptions dismiss an active conversion immediately and leave the next hold alone',t=>{
  const h=pressHarness();t.after(h.cleanup);
  for(const event of ['pointercancel','scroll','pointermove','pointerdown','visibilitychange']){
    h.send('pointerdown');h.advance(450);
    assert.equal(h.messages.at(-1),'50°F · 10°C');
    h.send(event,{clientX:42,isPrimary:false});
    assert.equal(h.messages.at(-1),null);
    h.send('pointerup');
    assert.equal(h.send('click'),false);
  }
});

test('ordinary taps, movement, scrolling, second fingers and cancellation never show a pill', t=>{
  const h=pressHarness();t.after(h.cleanup);
  for(const event of ['pointermove','scroll','pointerup','pointercancel','pointerdown','visibilitychange','keydown']){
    h.send('pointerdown');h.advance(150);
    h.send(event,{clientX:40,isPrimary:false});h.advance(500);
    assert.equal(h.send('click'),false);
  }
  h.send('pointerdown',{button:2});h.advance(800);
  assert.deepEqual(h.messages,[]);
});

test('a fresh tap is never swallowed after a long press and cleanup removes pending timers',t=>{
  const h=pressHarness();t.after(h.cleanup);
  h.send('pointerdown');h.advance(500);h.send('pointerup');
  h.send('pointerdown');h.send('pointerup');
  assert.equal(h.send('click'),false);
  h.send('pointerdown');h.stop();h.advance(700);
  assert.deepEqual(h.messages,['50°F · 10°C',null]);
});

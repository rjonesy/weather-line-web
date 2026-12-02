import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginCitySwipe,moveCitySwipe,isEarlyHorizontalSwipe,citySwipeDirection,citySwipeTranslation,adjacentSavedPlace,type CitySwipe} from '../lib/city-swipe.ts';
import type {Place} from '../lib/weather.ts';

const start = {x:200,y:200,time:0};
function swipe(offset:number,time=1000,width=400):CitySwipe {
  const point={...start,x:width/2};
  return moveCitySwipe(beginCitySwipe(point,{width})!,{x:point.x+offset,y:point.y,time});
}

test('gesture starts reject browser-history edges, invalid points, multiple touches and excluded targets',()=>{
  for(const x of [0,24,376,400])assert.equal(beginCitySwipe({...start,x},{width:400}),null);
  assert.ok(beginCitySwipe({...start,x:25},{width:400}));assert.ok(beginCitySwipe({...start,x:375},{width:400}));
  assert.equal(beginCitySwipe(start,{width:400,touches:2}),null);assert.equal(beginCitySwipe(start,{width:400,eligible:false}),null);
  assert.equal(beginCitySwipe(start,{width:40}),null);assert.equal(beginCitySwipe({...start,x:NaN},{width:400}),null);
});

test('early horizontal reservation needs four pixels and a two-to-one direction, before visual intent',()=>{
  const gesture=beginCitySwipe(start,{width:400})!;
  assert.equal(isEarlyHorizontalSwipe(gesture,{x:203,y:200,time:1}),false);
  assert.equal(isEarlyHorizontalSwipe(gesture,{x:204,y:202,time:1}),true);
  assert.equal(isEarlyHorizontalSwipe(gesture,{x:196,y:202,time:1}),true);
  assert.equal(isEarlyHorizontalSwipe(gesture,{x:204,y:203,time:1}),false);
  const small=moveCitySwipe(gesture,{x:208,y:201,time:10});assert.equal(small.phase,'pending');assert.equal(citySwipeTranslation(small,true,true),0);
  const horizontal=moveCitySwipe(small,{x:212,y:201,time:20});assert.equal(horizontal.phase,'horizontal');assert.equal(horizontal.offset,12);assert.equal(horizontal.claimed,true);
});

test('vertical-first intent stays cancelled after turning horizontal, while an established horizontal axis stays locked',()=>{
  const initial=beginCitySwipe(start,{width:400})!;
  const vertical=moveCitySwipe(initial,{x:203,y:212,time:20});assert.equal(vertical.phase,'cancelled');
  const turned=moveCitySwipe(vertical,{x:80,y:215,time:100});assert.equal(turned.phase,'cancelled');assert.equal(citySwipeDirection(turned,400),null);
  const horizontal=moveCitySwipe(initial,{x:180,y:201,time:20});
  assert.equal(moveCitySwipe(horizontal,{x:160,y:260,time:60}).phase,'horizontal');
});

test('distance commits follow finger direction and the width-dependent72–110pixel clamp',()=>{
  assert.equal(citySwipeDirection(swipe(99),400),null);
  assert.equal(citySwipeDirection(swipe(100),400),-1);assert.equal(citySwipeDirection(swipe(-100),400),1);
  assert.equal(citySwipeDirection(swipe(71,1000,200),200),null);assert.equal(citySwipeDirection(swipe(72,1000,200),200),-1);
  assert.equal(citySwipeDirection(swipe(-109,1000,1000),1000),null);assert.equal(citySwipeDirection(swipe(-110,1000,1000),1000),1);
});

test('short flicks require at least24pixels and half a pixel per millisecond in the same direction',()=>{
  assert.equal(citySwipeDirection(swipe(-24,48),400),1);assert.equal(citySwipeDirection(swipe(24,48),400),-1);
  assert.equal(citySwipeDirection(swipe(-23,20),400),null);assert.equal(citySwipeDirection(swipe(-24,49),400),null);
});

test('projected travel revokes a threshold swipe on reversal, including before projected travel crosses zero',()=>{
  let gesture=swipe(-130,100);
  assert.equal(citySwipeDirection(gesture,400),1);
  const strong=moveCitySwipe(gesture,{x:100,y:200,time:120});assert.equal(citySwipeDirection(strong,400),null);
  gesture=moveCitySwipe(gesture,{x:90,y:200,time:200});
  assert.equal(gesture.offset,-110);assert.ok(gesture.offset+gesture.velocity*140<0);assert.equal(citySwipeDirection(gesture,400),null);
});

test('same-point release retains fresh flick velocity but a pause over120ms clears it',()=>{
  const gesture=swipe(-24,48);
  const fresh=moveCitySwipe(gesture,{x:176,y:200,time:100});assert.equal(fresh.velocity,-0.5);assert.equal(citySwipeDirection(fresh,400),1);
  const limit=moveCitySwipe(gesture,{x:176,y:200,time:168});assert.equal(limit.velocity,-0.5);
  const stale=moveCitySwipe(gesture,{x:176,y:200,time:169});assert.equal(stale.velocity,0);assert.equal(citySwipeDirection(stale,400),null);
  const far=moveCitySwipe(swipe(-100,100),{x:100,y:200,time:300});assert.equal(far.velocity,0);assert.equal(citySwipeDirection(far,400),1);
});

test('multitouch and backwards timestamps cancel permanently and preserve an already claimed click guard',()=>{
  const gesture=swipe(-40,50);
  const multi=moveCitySwipe(gesture,{x:150,y:200,time:60},{touches:2});assert.equal(multi.phase,'cancelled');assert.equal(multi.claimed,true);assert.equal(citySwipeTranslation(multi,true,true),0);
  assert.equal(moveCitySwipe(multi,{x:50,y:200,time:200}).phase,'cancelled');
  assert.equal(moveCitySwipe(gesture,{x:150,y:200,time:40}).phase,'cancelled');
});

test('available neighbors track1:1 and unavailable boundaries use resistance without changing gesture state',()=>{
  const previous=swipe(100),next=swipe(-100);
  assert.equal(citySwipeTranslation(previous,true,true),100);assert.equal(citySwipeTranslation(next,true,true),-100);
  assert.equal(citySwipeTranslation(previous,false,true),20);assert.equal(citySwipeTranslation(next,true,false),-20);
  assert.equal(previous.offset,100);assert.equal(next.offset,-100);assert.equal(citySwipeTranslation(null,true,true),0);
});

test('adjacent places follow the latest saved order and never wrap, recreate removed entries or mutate data',()=>{
  const place=(id:string):Place=>({id,name:id,region:'',latitude:0,longitude:0,timezone:'UTC'});
  const london=place('london'),current=place('current-location'),chicago=place('chicago');
  const saved=Object.freeze([london,current,chicago]);
  assert.equal(adjacentSavedPlace(saved,current.id,-1),london);assert.equal(adjacentSavedPlace(saved,current.id,1),chicago);
  assert.equal(adjacentSavedPlace(saved,london.id,-1),undefined);assert.equal(adjacentSavedPlace(saved,chicago.id,1),undefined);
  assert.equal(adjacentSavedPlace([chicago,london,current],london.id,1),current);
  assert.equal(adjacentSavedPlace([london,chicago],current.id,1),undefined);
  assert.equal(adjacentSavedPlace([london],london.id,1),undefined);assert.equal(adjacentSavedPlace([],london.id,1),undefined);
  assert.deepEqual(saved.map(p=>p.id),['london','current-location','chicago']);
});

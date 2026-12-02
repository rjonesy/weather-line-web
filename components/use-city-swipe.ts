'use client';

import {useEffect,useRef,type RefObject} from 'react';
import {beginCitySwipe,moveCitySwipe,isEarlyHorizontalSwipe,citySwipeDirection,citySwipeTranslation,type CitySwipe,type SwipeDirection} from '../lib/city-swipe.ts';
import {suppressReleaseClick,type GestureOwner} from './use-pull-to-close';

type Options={enabled:boolean;rootRef:RefObject<HTMLElement|null>;gestureOwnerRef:RefObject<GestureOwner>;canPrevious:boolean;canNext:boolean;previousRef?:RefObject<HTMLElement|null>;nextRef?:RefObject<HTMLElement|null>;gestureKey?:string;onSwipe:(direction:SwipeDirection)=>boolean};

function eligibleTarget(target:EventTarget|null,root:HTMLElement){
 const element=target instanceof Element?target:target instanceof Node?target.parentElement:null;
 if(!element||!root.contains(element)||document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))return false;
 if(element.closest('[data-city-swipe-ignore], [data-pull-ignore], .chart-scroll, .forecast-chart, .monthly-chart, .rain-chart'))return false;
 const control=element.closest('a,button,input,select,textarea,option,[contenteditable],[role="button"],[role="slider"],[role="switch"],[role="checkbox"],[role="combobox"]');
 if(control&&!control.matches('.location-title'))return false;
 for(let parent:Element|null=element;parent&&parent!==root;parent=parent.parentElement){
  if(parent.scrollWidth>parent.clientWidth+1&&/auto|scroll/.test(window.getComputedStyle(parent).overflowX))return false;
 }
 return true;
}

/** Horizontal motion has its own wrapper; pull-to-close retains the inner Y transform. */
export function useCitySwipe(options:Options){
 const latest=useRef(options);latest.current=options;
 const {enabled,rootRef,gestureOwnerRef,gestureKey}=options;
 useEffect(()=>{
  const root=rootRef.current;if(!root)return;
  let gesture:CitySwipe|null=null,identifier:number|null=null,origin=0,position=0,claimed=false,frame=0,disposed=false;
  const reduced=()=>typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const width=()=>Math.max(1,root.getBoundingClientRect().width);
  const setPosition=(value:number)=>{
   position=value;root.style.transform=Math.abs(value)>.01?`translate3d(${value}px,0,0)`:'';
   const progress=Math.min(1,Math.abs(value)/width()),current=latest.current;
   // Both previews already contain real forecasts. Only composited transforms
   // change while tracking the finger; the incoming card is at zero on commit.
   for(const direction of [-1,1] as const){
    const layer=(direction===-1?current.previousRef:current.nextRef)?.current;
    if(!layer)continue;
    const available=direction===-1?current.canPrevious:current.canNext;
    const visible=available&&Math.abs(value)>.01&&Math.sign(value)===-direction;
    layer.style.visibility=visible?'visible':'hidden';
    layer.style.transform=`translate3d(${direction*40*(1-(visible?progress:0))}px,0,0)`;
   }
  };
  const mark=(value:boolean)=>{root.classList.toggle('is-city-swiping',value);root.parentElement?.classList.toggle('is-city-swiping',value);};
  const stop=()=>{if(frame)cancelAnimationFrame(frame);frame=0;};
  const animate=(target:number,velocity=0,done?:()=>void)=>{
   stop();mark(true);
   if(reduced()){setPosition(target);if(target===0)mark(false);done?.();return;}
   let last=performance.now(),speed=Math.max(-2400,Math.min(2400,velocity));
   const tick=(time:number)=>{
    if(disposed)return;
    let remaining=Math.max(0,Math.min(.032,(time-last)/1000));last=time;
    // A near-critically-damped spring carries release velocity and is interruptible.
    while(remaining>0){const dt=Math.min(remaining,1/120);speed+=(-340*(position-target)-35*speed)*dt;position+=speed*dt;remaining-=dt;}
    setPosition(position);
    if(Math.abs(position-target)<.5&&Math.abs(speed)<8){frame=0;setPosition(target);if(target===0)mark(false);done?.();}
    else frame=requestAnimationFrame(tick);
   };
   frame=requestAnimationFrame(tick);
  };
  const clearGesture=()=>{gesture=null;identifier=null;claimed=false;gestureOwnerRef.current=null;};
  const reset=()=>{clearGesture();stop();setPosition(0);mark(false);};
  if(!enabled){reset();return;}
  setPosition(0);
  const find=(touches:TouchList)=>Array.from(touches).find(touch=>touch.identifier===identifier);
  const start=(event:TouchEvent)=>{
   if(event.touches.length!==1){reset();return;}
   const touch=event.touches[0];
   gesture=beginCitySwipe({x:touch.clientX,y:touch.clientY,time:event.timeStamp},{width:window.innerWidth,eligible:eligibleTarget(event.target,root),touches:event.touches.length});
   identifier=gesture?touch.identifier:null;claimed=false;
   if(gesture){stop();origin=position;}
  };
  const move=(event:TouchEvent)=>{
   if(!gesture)return;
   if(gestureOwnerRef.current==='vertical'||gestureOwnerRef.current==='native'){gesture=null;if(position||frame)animate(0);return;}
   const touch=find(event.touches);if(!touch){reset();return;}
   const point={x:touch.clientX,y:touch.clientY,time:event.timeStamp};
   gesture=moveCitySwipe(gesture,point,{touches:event.touches.length});
   if(gesture.phase==='cancelled'){
    if(!gestureOwnerRef.current)gestureOwnerRef.current='native';
    if(position||frame)animate(0);return;
   }
   if(gesture.phase==='horizontal'||isEarlyHorizontalSwipe(gesture,point)){
    if(!event.cancelable){gesture={...gesture,phase:'cancelled'};animate(0);return;}
    event.preventDefault();claimed=true;gestureOwnerRef.current='horizontal';gesture={...gesture,claimed:true};mark(true);
    const current=latest.current;
    setPosition(origin+citySwipeTranslation(gesture,current.canPrevious,current.canNext));
   }
  };
  const end=(event:TouchEvent)=>{
   if(!gesture)return;
   const touch=find(event.changedTouches);
   if(!touch||event.touches.length){reset();return;}
   if(gesture.phase==='horizontal')gesture=moveCitySwipe(gesture,{x:touch.clientX,y:touch.clientY,time:event.timeStamp});
   const direction=claimed&&gestureOwnerRef.current==='horizontal'?citySwipeDirection(gesture,width()):null;
   const velocity=gesture.velocity*1000,current=latest.current;
   const available=direction===1?current.canNext:direction===-1?current.canPrevious:false;
   if(claimed)suppressReleaseClick(touch.clientX,touch.clientY);
   clearGesture();
   if(direction&&available){
    const navigate=()=>{if(!latest.current.onSwipe(direction))animate(0);};
    if(reduced()){setPosition(0);mark(false);navigate();}
    else animate(-direction*width(),velocity,navigate);
   }else animate(0,velocity);
  };
  document.addEventListener('touchstart',start,{passive:true,capture:true});
  document.addEventListener('touchmove',move,{passive:false,capture:true});
  document.addEventListener('touchend',end,{passive:true,capture:true});
  document.addEventListener('touchcancel',reset,{passive:true,capture:true});
  window.addEventListener('resize',reset);
  return()=>{disposed=true;reset();document.removeEventListener('touchstart',start,true);document.removeEventListener('touchmove',move,true);document.removeEventListener('touchend',end,true);document.removeEventListener('touchcancel',reset,true);window.removeEventListener('resize',reset);};
 },[enabled,rootRef,gestureOwnerRef,gestureKey]);
}

'use client';

import {useEffect,useRef,useState,type RefObject} from 'react';
import {beginPull,movePull,isEarlyDownwardPull,pullTranslation,shouldClosePull,type PullGesture} from '../lib/pull-to-close.ts';
import {suppressReleaseClick} from './use-pull-to-close.ts';

function atTop(){return (document.scrollingElement?.scrollTop||0)<=1&&window.scrollY<=1;}
function eligible(target:EventTarget|null,root:HTMLElement){
 const element=target instanceof Element?target:target instanceof Node?target.parentElement:null;
 if(!element||!root.contains(element)||document.querySelector('dialog[open], [role="dialog"][aria-modal="true"]'))return false;
 if(element.closest('[data-pull-ignore]'))return false;
 const control=element.closest('a,button,input,select,textarea,[contenteditable],[role="button"],[role="slider"],[role="switch"],[role="combobox"]');
 if(control&&!control.matches('.city-tile'))return false;
 for(let parent:Element|null=element;parent&&parent!==root;parent=parent.parentElement)if(parent.scrollTop>1)return false;
 return true;
}

/** Main-screen refresh owns only downward single-finger pulls at document top. */
export function usePullToRefresh({enabled,rootRef,onRefresh}:{enabled:boolean;rootRef:RefObject<HTMLElement|null>;onRefresh:()=>Promise<unknown>}){
 const callback=useRef(onRefresh);callback.current=onRefresh;
 const[refreshing,setRefreshing]=useState(false),inFlight=useRef<Promise<unknown>|null>(null);
 useEffect(()=>{
  const root=rootRef.current;if(!enabled||!root)return;
  let gesture:PullGesture|null=null,identifier:number|null=null,working=Boolean(inFlight.current),alive=true;
  const find=(touches:TouchList)=>Array.from(touches).find(t=>t.identifier===identifier);
  const position=(y:number)=>{root.style.transform=y?`translate3d(0,${y}px,0)`:'';};
  const reset=()=>{gesture=null;identifier=null;if(!working){delete root.dataset.pullRefresh;position(0);}};
  const complete=()=>{if(!alive)return;working=false;setRefreshing(false);reset();};
  if(inFlight.current){root.dataset.pullRefresh='refreshing';position(48);setRefreshing(true);void inFlight.current.finally(complete);}
  const start=(event:TouchEvent)=>{
   if(working)return;
   reset();if(event.touches.length!==1)return;
   const touch=event.touches[0];gesture=beginPull({x:touch.clientX,y:touch.clientY},{atTop:atTop(),eligible:eligible(event.target,root)});identifier=gesture?touch.identifier:null;
  };
  const move=(event:TouchEvent)=>{
   if(!gesture||working)return;
   const touch=find(event.touches);if(!touch){reset();return;}
   const point={x:touch.clientX,y:touch.clientY};gesture=movePull(gesture,point,{atTop:atTop(),touches:event.touches.length});
   if(gesture.phase==='pulling'||isEarlyDownwardPull(gesture,point)){
    if(!event.cancelable){reset();return;}
    event.preventDefault();gesture={...gesture,claimed:true};
   }
   if(gesture.phase==='cancelled'){reset();return;}
   root.dataset.pullRefresh=shouldClosePull(gesture)?'armed':'pulling';position(pullTranslation(gesture));
  };
  const end=(event:TouchEvent)=>{
   if(!gesture||working)return;
   const touch=find(event.changedTouches);if(!touch||event.touches.length){reset();return;}
   if(gesture.phase==='pulling')gesture=movePull(gesture,{x:touch.clientX,y:touch.clientY},{atTop:atTop()});
   const refresh=atTop()&&shouldClosePull(gesture);
   if(gesture.claimed)suppressReleaseClick(touch.clientX,touch.clientY);
   reset();if(!refresh)return;
   working=true;root.dataset.pullRefresh='refreshing';position(48);setRefreshing(true);
   const task=Promise.resolve().then(()=>alive?callback.current():undefined).catch(()=>{});inFlight.current=task;
   void task.finally(()=>{if(inFlight.current===task)inFlight.current=null;complete();});
  };
  document.addEventListener('touchstart',start,{passive:true,capture:true});
  document.addEventListener('touchmove',move,{passive:false,capture:true});
  document.addEventListener('touchend',end,{passive:true,capture:true});
  document.addEventListener('touchcancel',reset,{passive:true,capture:true});
  return()=>{alive=false;working=false;reset();setRefreshing(false);document.removeEventListener('touchstart',start,true);document.removeEventListener('touchmove',move,true);document.removeEventListener('touchend',end,true);document.removeEventListener('touchcancel',reset,true);};
 },[enabled,rootRef]);
 return refreshing;
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as classifier from '../lib/pull-to-close.ts';

const code=ts.transpileModule(readFileSync(new URL('../components/use-pull-to-refresh.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
function harness({kind='tile',scrollTop=0,dialog=false,enabled=true}:{kind?:string;scrollTop?:number;dialog?:boolean;enabled?:boolean}={}){
 const listeners=new Map<string,(e:any)=>void>(),cleanups:(()=>void)[]=[],states:unknown[]=[],refs:{current:unknown}[]=[];let refIndex=0;
 let refreshes=0,resolve!:()=>void,guarded=0;
 const work=new Promise<void>(done=>resolve=done);
 class Node{parentElement:Element|null=null;}
 class Element extends Node{
  scrollTop=0;style={transform:''};dataset:Record<string,string>={};
  contains(value:unknown){return value===target;}
  closest(selector:string){if(selector==='[data-pull-ignore]')return kind==='ignored'?this:null;return ['tile','button','input'].includes(kind)?this:null;}
  matches(selector:string){return selector==='.city-tile'&&kind==='tile';}
 }
 const root=new Element(),target=new Element();target.parentElement=root;
 const document={scrollingElement:{scrollTop},querySelector:()=>dialog?{}:null,addEventListener:(n:string,cb:(e:any)=>void)=>listeners.set(n,cb),removeEventListener:(n:string)=>listeners.delete(n)};
 const exports:any={};
 vm.runInNewContext(code,{exports,Element,Node,document,window:{scrollY:scrollTop},require:(name:string)=>name==='react'?{
  useRef:(value:unknown)=>{const i=refIndex++;return refs[i]||(refs[i]={current:value});},useState:(value:unknown)=>{const i=states.push(value)-1;return[value,(next:unknown)=>states[i]=next];},useEffect:(fn:()=>void|(()=>void))=>{const cleanup=fn();if(cleanup)cleanups.push(cleanup);},
 }:name.includes('use-pull-to-close')?{suppressReleaseClick:()=>guarded++}:classifier});
 const mount=()=>{refIndex=0;exports.usePullToRefresh({enabled,rootRef:{current:root},onRefresh:()=>{refreshes++;return work;}});};mount();
 const send=(name:string,x:number,y:number,touches=1)=>{
  const touch={identifier:1,clientX:x,clientY:y};const e={target,touches:name==='touchend'?[]:Array.from({length:touches},()=>touch),changedTouches:[touch],cancelable:true,prevented:false,preventDefault(){this.prevented=true;}};
  listeners.get(name)?.(e);return e;
 };
 return{root,states,listeners,send,remount:mount,get refreshes(){return refreshes;},get guarded(){return guarded;},resolve,cleanup:()=>cleanups.forEach(c=>c())};
}

test('pulling a saved tile refreshes exactly once and blocks its release click',async()=>{
 const h=harness();h.send('touchstart',100,100);assert.equal(h.send('touchmove',101,105).prevented,true);
 h.send('touchmove',101,200);assert.equal(h.root.style.transform,'translate3d(0,75px,0)');assert.equal(h.root.dataset.pullRefresh,'armed');
 h.send('touchend',101,200);await Promise.resolve();assert.equal(h.refreshes,1);assert.equal(h.guarded,1);assert.equal(h.root.dataset.pullRefresh,'refreshing');
 h.send('touchstart',100,100);h.send('touchmove',100,220);h.send('touchend',100,220);await Promise.resolve();assert.equal(h.refreshes,1);
 h.resolve();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.root.style.transform,'');assert.equal(h.root.dataset.pullRefresh,undefined);h.cleanup();
});

test('short, reversed, horizontal, multitouch and non-top pulls do not refresh',async()=>{
 for(const mode of ['short','reverse','horizontal','multitouch','scrolled']){
  const h=harness({scrollTop:mode==='scrolled'?20:0});h.send('touchstart',100,100);
  if(mode==='horizontal'){h.send('touchmove',200,110);h.send('touchmove',200,250);}
  else{h.send('touchmove',101,mode==='short'?140:220,mode==='multitouch'?2:1);if(mode==='reverse')h.send('touchmove',101,110);}
  h.send('touchend',101,mode==='short'?140:mode==='reverse'?110:220);await Promise.resolve();assert.equal(h.refreshes,0,mode);h.cleanup();
 }
});

test('controls, dialogs and disabled screens preserve native input; cleanup removes all adapters',async()=>{
 for(const options of [{kind:'button'},{kind:'input'},{kind:'ignored'},{dialog:true},{enabled:false}]){
  const h=harness(options);h.send('touchstart',100,100);assert.equal(h.send('touchmove',100,220).prevented,false);h.send('touchend',100,220);await Promise.resolve();assert.equal(h.refreshes,0);h.cleanup();assert.equal(h.listeners.size,0);
 }
});

test('cleanup during an in-flight refresh clears presentation and ignores late completion',async()=>{
 const h=harness();h.send('touchstart',100,100);h.send('touchmove',100,220);h.send('touchend',100,220);await Promise.resolve();assert.equal(h.refreshes,1);h.cleanup();assert.equal(h.root.style.transform,'');h.resolve();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.root.dataset.pullRefresh,undefined);assert.equal(h.listeners.size,0);
});


test('disabling and re-enabling the main screen cannot overlap refresh requests',async()=>{
 const h=harness();h.send('touchstart',100,100);h.send('touchmove',100,220);h.send('touchend',100,220);await Promise.resolve();assert.equal(h.refreshes,1);
 h.cleanup();h.remount();h.send('touchstart',100,100);h.send('touchmove',100,220);h.send('touchend',100,220);await Promise.resolve();assert.equal(h.refreshes,1);assert.equal(h.root.dataset.pullRefresh,'refreshing');
 h.resolve();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.root.dataset.pullRefresh,undefined);h.cleanup();
});

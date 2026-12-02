import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as pullClassifier from '../lib/pull-to-close.ts';
import * as swipeClassifier from '../lib/city-swipe.ts';

// Exercise both real event adapters in their production registration order.
const compile=(file:string)=>ts.transpileModule(readFileSync(new URL(file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const pullCode=compile('../components/use-pull-to-close.ts'),swipeCode=compile('../components/use-city-swipe.ts');
type Listener={callback:(event:any)=>void;options:any};
type HarnessOptions={enabled?:boolean;kind?:string;scrollTop?:number;dialog?:boolean;reduced?:boolean;canPrevious?:boolean;canNext?:boolean;accept?:boolean};
function harness({enabled=true,kind='body',scrollTop=0,dialog=false,reduced=true,canPrevious=true,canNext=true,accept=true}:HarnessOptions={}){
 const listeners=new Map<string,Listener[]>(),windowListeners=new Map<string,Listener[]>(),cleanups:(()=>void)[]=[],states:any[]=[],frames=new Map<number,(time:number)=>void>();
 let clock=0,frameId=0,closed=0;const navigated:number[]=[];
 class FakeNode{parentElement:FakeElement|null=null;}
 class FakeElement extends FakeNode{
  tagName='div';scrollTop=0;scrollWidth=390;clientWidth=390;overflowX='visible';style={transform:'',visibility:''};
  classes=new Set<string>();attrs=new Map<string,string>();
  classList={toggle:(value:string,on:boolean)=>{if(on)this.classes.add(value);else this.classes.delete(value);}};
  matches(selector:string):boolean{return selector.split(',').some(part=>{
   const value=part.trim();if(value.startsWith('.'))return this.classes.has(value.slice(1));
   if(value.startsWith('[')){const match=value.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);return Boolean(match&&this.attrs.has(match[1])&&(match[2]===undefined||this.attrs.get(match[1])===match[2]));}
   return value.toLowerCase()===this.tagName.toLowerCase();
  });}
  closest(selector:string):FakeElement|null{for(let item:FakeElement|null=this;item;item=item.parentElement)if(item.matches(selector))return item;return null;}
  contains(target:unknown){for(let item=target instanceof FakeElement?target:null;item;item=item.parentElement)if(item===this)return true;return false;}
  getAttribute(name:string){return this.attrs.get(name)??null;}
  getBoundingClientRect(){return{width:390};}
 }
 const stage=new FakeElement(),outer=new FakeElement(),inner=new FakeElement(),target=new FakeElement(),previous=new FakeElement(),next=new FakeElement();outer.parentElement=stage;previous.parentElement=stage;next.parentElement=stage;inner.parentElement=outer;target.parentElement=inner;
 if(['header','button','handle'].includes(kind))target.tagName='button';
 if(kind==='header')target.classes.add('location-title');
 if(kind==='handle')target.classes.add('sheet-handle');
 if(kind==='input')target.tagName='input';
 if(kind==='link')target.tagName='a';
 if(kind==='ignored')target.attrs.set('data-pull-ignore','');
 if(['chart','monthly','rain','nested'].includes(kind)){
  const parent=new FakeElement();parent.parentElement=inner;target.parentElement=parent;
  if(kind==='chart'){parent.classes.add('chart-scroll');target.classes.add('forecast-chart');target.tagName='rect';target.attrs.set('role','button');}
  if(kind==='monthly')parent.classes.add('monthly-chart');
  if(kind==='rain')parent.classes.add('rain-chart');
  if(kind==='nested'){parent.overflowX='auto';parent.scrollWidth=900;}
 }
 const add=(map:Map<string,Listener[]>,name:string,callback:(event:any)=>void,options:any)=>map.set(name,[...(map.get(name)||[]),{callback,options}]);
 const remove=(map:Map<string,Listener[]>,name:string,callback:unknown)=>map.set(name,(map.get(name)||[]).filter(item=>item.callback!==callback));
 const document={scrollingElement:{scrollTop},querySelector:()=>dialog?{}:null,
  addEventListener:(name:string,callback:(event:any)=>void,options:any)=>add(listeners,name,callback,options),
  removeEventListener:(name:string,callback:unknown)=>remove(listeners,name,callback)};
 const window={scrollY:scrollTop,innerWidth:390,matchMedia:()=>({matches:reduced}),getComputedStyle:(element:FakeElement)=>({overflowX:element.overflowX}),
  addEventListener:(name:string,callback:(event:any)=>void,options:any)=>add(windowListeners,name,callback,options),
  removeEventListener:(name:string,callback:unknown)=>remove(windowListeners,name,callback)};
 const react={useRef:(value:unknown)=>({current:value}),useEffect:(effect:()=>void|(()=>void))=>{const cleanup=effect();if(cleanup)cleanups.push(cleanup);},
  useState:(value:unknown)=>{const index=states.push(value)-1;return[value,(next:unknown)=>{states[index]=next;}];}};
 const common={document,window,Element:FakeElement,Node:FakeNode,performance:{now:()=>clock},
  requestAnimationFrame:(callback:(time:number)=>void)=>{const id=++frameId;frames.set(id,callback);return id;},cancelAnimationFrame:(id:number)=>frames.delete(id),
  setTimeout:()=>1,clearTimeout:()=>{}};
 const pullExports:any={},swipeExports:any={};
 vm.runInNewContext(pullCode,{...common,exports:pullExports,require:(name:string)=>name==='react'?react:pullClassifier});
 vm.runInNewContext(swipeCode,{...common,exports:swipeExports,require:(name:string)=>name==='react'?react:name.includes('city-swipe')?swipeClassifier:pullExports});
 const owner={current:null as 'horizontal'|'vertical'|'native'|null};
 pullExports.usePullToClose({enabled,onClose:()=>closed++,rootRef:{current:inner},gestureOwnerRef:owner});
 const options={enabled,rootRef:{current:outer},gestureOwnerRef:owner,canPrevious,canNext,previousRef:{current:previous},nextRef:{current:next},onSwipe:(direction:number)=>{navigated.push(direction);return accept;}};
 swipeExports.useCitySwipe(options);
 const dispatch=(name:string,event:any)=>{for(const item of [...(listeners.get(name)||[])]){if((listeners.get(name)||[]).includes(item))item.callback(event);if(event.stopped)break;}return event;};
 const send=(name:string,x:number,y:number,{time=clock+20,touches=1,cancelable=true}:{time?:number;touches?:number;cancelable?:boolean}={})=>{
  clock=time;const touch={identifier:1,clientX:x,clientY:y};
  return dispatch(name,{target,timeStamp:time,touches:name==='touchend'||name==='touchcancel'?[]:Array.from({length:touches},(_,i)=>({...touch,identifier:i+1})),changedTouches:[touch],cancelable,prevented:false,
   preventDefault(){this.prevented=true;}});
 };
 const click=(x:number,y:number,detail=1)=>dispatch('click',{clientX:x,clientY:y,detail,prevented:false,stopped:false,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}});
 const flush=(limit=240)=>{let count=0;while(frames.size&&count++<limit){clock+=16;const pending=[...frames.values()];frames.clear();for(const tick of pending)tick(clock);}assert.equal(frames.size,0,'release spring should settle');};
 return{stage,outer,inner,target,previous,next,owner,states,listeners,frames,options,navigated,send,click,flush,get closed(){return closed;},step(){clock+=16;const pending=[...frames.values()];frames.clear();for(const tick of pending)tick(clock);},
  resize(){for(const {callback} of windowListeners.get('resize')||[])callback({});},cleanup(){for(const cleanup of cleanups)cleanup();}};
}

test('header and detail swipes directly track the finger, commit one neighbor, and retain native taps',()=>{
 for(const kind of ['header','body']){
  const left=harness({kind});assert.equal(left.listeners.get('touchmove')?.length,2);
  assert.equal(left.listeners.get('touchmove')?.every(item=>item.options.capture===true&&item.options.passive===false),true);
  left.send('touchstart',220,100);assert.equal(left.send('touchmove',90,102).prevented,true);
  assert.equal(left.outer.style.transform,'translate3d(-130px,0,0)');assert.equal(left.closed,0);assert.deepEqual(left.navigated,[]);
  left.send('touchend',90,102);left.send('touchend',90,102);assert.deepEqual(left.navigated,[1]);assert.equal(left.outer.style.transform,'');left.cleanup();
  const right=harness({kind});right.send('touchstart',120,100);right.send('touchmove',260,101);right.send('touchend',260,101);
  assert.deepEqual(right.navigated,[-1]);right.cleanup();
 }
 const tap=harness({kind:'header'});tap.send('touchstart',150,100);tap.send('touchend',150,100);
 assert.deepEqual(tap.navigated,[]);assert.equal(tap.click(150,100).prevented,false);tap.cleanup();
});

test('charts, native controls, dialogs and nested horizontal scrollers keep horizontal ownership',()=>{
 for(const options of [{kind:'chart'},{kind:'monthly'},{kind:'rain'},{kind:'nested'},{kind:'button'},{kind:'input'},{kind:'link'},{kind:'ignored'},{dialog:true},{enabled:false}]){
  const hook=harness(options);hook.send('touchstart',220,100);assert.equal(hook.send('touchmove',80,102).prevented,false);
  hook.send('touchend',80,102);assert.deepEqual(hook.navigated,[]);assert.equal(hook.closed,0);assert.equal(hook.outer.style.transform,'');hook.cleanup();
 }
});

test('browser-history edge starts and saved-list boundaries never navigate or wrap',()=>{
 for(const x of [24,366]){const hook=harness();hook.send('touchstart',x,100);hook.send('touchmove',195,100);hook.send('touchend',195,100);assert.deepEqual(hook.navigated,[]);hook.cleanup();}
 const first=harness({canPrevious:false});first.send('touchstart',120,100);first.send('touchmove',260,100);
 assert.equal(first.outer.style.transform,'translate3d(28px,0,0)');first.send('touchend',260,100);assert.deepEqual(first.navigated,[]);assert.equal(first.outer.style.transform,'');first.cleanup();
 const last=harness({canNext:false});last.send('touchstart',220,100);last.send('touchmove',90,100);
 assert.equal(last.outer.style.transform,'translate3d(-26px,0,0)');last.send('touchend',90,100);assert.deepEqual(last.navigated,[]);last.cleanup();
});

test('the tiny reserved vertical move blocks later horizontal takeover and still permits pull-to-close',()=>{
 const turn=harness({kind:'header'});turn.send('touchstart',150,100);assert.equal(turn.send('touchmove',151,104).prevented,true);assert.equal(turn.owner.current,'vertical');
 turn.send('touchmove',290,110);turn.send('touchend',290,110);assert.deepEqual(turn.navigated,[]);assert.equal(turn.closed,0);turn.cleanup();
 const pull=harness({kind:'header'});pull.send('touchstart',150,100);pull.send('touchmove',151,104);pull.send('touchmove',151,210);pull.send('touchend',151,210);
 assert.equal(pull.closed,1);assert.deepEqual(pull.navigated,[]);pull.cleanup();
});

test('the tiny reserved horizontal move blocks later pull takeover',()=>{
 const hook=harness({kind:'header'});hook.send('touchstart',150,100);assert.equal(hook.send('touchmove',156,100).prevented,true);assert.equal(hook.owner.current,'horizontal');
 hook.send('touchmove',156,250);hook.send('touchend',156,250);assert.equal(hook.closed,0);assert.deepEqual(hook.navigated,[]);hook.cleanup();
});

test('vertical scrolling stays native away from the top while city swipes still work there',()=>{
 const vertical=harness({scrollTop:200});vertical.send('touchstart',150,100);assert.equal(vertical.send('touchmove',151,220).prevented,false);
 vertical.send('touchmove',290,225);vertical.send('touchend',290,225);assert.equal(vertical.closed,0);assert.deepEqual(vertical.navigated,[]);vertical.cleanup();
 const horizontal=harness({scrollTop:200});horizontal.send('touchstart',220,100);horizontal.send('touchmove',90,102);horizontal.send('touchend',90,102);
 assert.deepEqual(horizontal.navigated,[1]);assert.equal(horizontal.closed,0);horizontal.cleanup();
});

test('short, paused, reversed, cancelled, multitouch and uncancelable swipes cannot navigate',()=>{
 const short=harness();short.send('touchstart',220,100,{time:0});short.send('touchmove',200,100,{time:200});short.send('touchend',200,100,{time:220});assert.deepEqual(short.navigated,[]);short.cleanup();
 const paused=harness();paused.send('touchstart',220,100,{time:0});paused.send('touchmove',190,100,{time:30});paused.send('touchend',190,100,{time:220});assert.deepEqual(paused.navigated,[]);paused.cleanup();
 const reversed=harness();reversed.send('touchstart',220,100,{time:0});reversed.send('touchmove',90,100,{time:30});reversed.send('touchend',210,100,{time:50});assert.deepEqual(reversed.navigated,[]);reversed.cleanup();
 const cancelled=harness();cancelled.send('touchstart',220,100);cancelled.send('touchmove',90,100);cancelled.send('touchcancel',90,100);cancelled.send('touchend',90,100);assert.deepEqual(cancelled.navigated,[]);cancelled.cleanup();
 const multi=harness();multi.send('touchstart',220,100);multi.send('touchmove',90,100,{touches:2});multi.send('touchend',90,100);assert.deepEqual(multi.navigated,[]);multi.cleanup();
 const native=harness();native.send('touchstart',220,100);assert.equal(native.send('touchmove',90,100,{cancelable:false}).prevented,false);native.send('touchend',90,100);assert.deepEqual(native.navigated,[]);assert.equal(native.click(90,100).prevented,false);native.cleanup();
 const releaseOnly=harness();releaseOnly.send('touchstart',220,100);releaseOnly.send('touchend',80,100);assert.deepEqual(releaseOnly.navigated,[]);releaseOnly.cleanup();
});

test('a fast short flick survives same-point release while claimed drags suppress only the release click',()=>{
 const hook=harness({kind:'header'});hook.send('touchstart',220,100,{time:0});hook.send('touchmove',190,100,{time:30});hook.send('touchend',190,100,{time:40});
 assert.deepEqual(hook.navigated,[1]);hook.cleanup();assert.equal(hook.click(190,100,0).prevented,false);assert.equal(hook.click(190,100).prevented,true);assert.equal(hook.click(190,100).prevented,false);
 const short=harness({kind:'header'});short.send('touchstart',220,100,{time:0});short.send('touchmove',200,100,{time:200});short.send('touchend',200,100,{time:220});
 assert.deepEqual(short.navigated,[]);assert.equal(short.click(200,100).prevented,true);short.cleanup();
});

test('normal release springs finish once, rejected navigation springs back, and resize cancels pending navigation',()=>{
 const accepted=harness({reduced:false});accepted.send('touchstart',220,100);accepted.send('touchmove',90,100);accepted.send('touchend',90,100);assert.deepEqual(accepted.navigated,[]);
 accepted.flush();assert.deepEqual(accepted.navigated,[1]);accepted.flush();assert.deepEqual(accepted.navigated,[1]);accepted.cleanup();
 const rejected=harness({reduced:false,accept:false});rejected.send('touchstart',220,100);rejected.send('touchmove',90,100);rejected.send('touchend',90,100);rejected.flush();
 assert.deepEqual(rejected.navigated,[1]);assert.equal(rejected.outer.style.transform,'');rejected.cleanup();
 const resized=harness({reduced:false});resized.send('touchstart',220,100);resized.send('touchmove',90,100);resized.send('touchend',90,100);resized.resize();resized.flush();assert.deepEqual(resized.navigated,[]);assert.equal(resized.outer.style.transform,'');resized.cleanup();
});

test('catching an exit spring uses the current position and cancels its scheduled navigation',()=>{
 const hook=harness({reduced:false});hook.send('touchstart',220,100);hook.send('touchmove',90,100);hook.send('touchend',90,100);hook.step();
 const caught=hook.outer.style.transform;assert.notEqual(caught,'translate3d(-130px,0,0)');assert.equal(hook.frames.size,1);
 hook.send('touchstart',100,200);assert.equal(hook.outer.style.transform,caught);assert.equal(hook.frames.size,0);
 hook.send('touchend',100,200);hook.flush();assert.deepEqual(hook.navigated,[]);assert.equal(hook.outer.style.transform,'');hook.cleanup();
});

test('the next real card is revealed at 40px depth during the drag and settles continuously',()=>{
 const hook=harness({reduced:false});
 assert.equal(hook.next.style.visibility,'hidden');assert.equal(hook.previous.style.visibility,'hidden');
 hook.send('touchstart',300,100);hook.send('touchmove',105,100);
 assert.equal(hook.outer.style.transform,'translate3d(-195px,0,0)');
 assert.equal(hook.next.style.visibility,'visible');assert.equal(hook.next.style.transform,'translate3d(20px,0,0)');
 assert.equal(hook.previous.style.visibility,'hidden');assert.equal(hook.stage.classes.has('is-city-swiping'),true);
 hook.send('touchend',105,100);hook.flush();
 assert.equal(hook.outer.style.transform,'translate3d(-390px,0,0)');assert.equal(hook.next.style.transform,'translate3d(0px,0,0)');
 assert.deepEqual(hook.navigated,[1]);hook.cleanup();
 assert.equal(hook.next.style.visibility,'hidden');assert.equal(hook.stage.classes.has('is-city-swiping'),false);
 const right=harness();right.send('touchstart',90,100);right.send('touchmove',285,100);
 assert.equal(right.previous.style.visibility,'visible');assert.equal(right.previous.style.transform,'translate3d(-20px,0,0)');assert.equal(right.next.style.visibility,'hidden');right.cleanup();
});

test('preview reversals, cancellation and boundaries never leave a neighboring layer visible',()=>{
 const hook=harness();hook.send('touchstart',220,100);hook.send('touchmove',120,100);
 assert.equal(hook.next.style.visibility,'visible');hook.send('touchmove',280,100);
 assert.equal(hook.previous.style.visibility,'visible');assert.equal(hook.next.style.visibility,'hidden');
 hook.send('touchcancel',280,100);assert.equal(hook.previous.style.visibility,'hidden');assert.equal(hook.outer.style.transform,'');assert.deepEqual(hook.navigated,[]);hook.cleanup();
 const bound=harness({canNext:false});bound.send('touchstart',220,100);bound.send('touchmove',90,100);assert.equal(bound.next.style.visibility,'hidden');bound.cleanup();
});

test('reduced motion preserves finger tracking but commits without a second incoming animation',()=>{
 const reduced=harness();assert.equal(reduced.outer.style.transform,'');assert.equal(reduced.frames.size,0);
 reduced.send('touchstart',300,100);reduced.send('touchmove',105,100);assert.equal(reduced.next.style.transform,'translate3d(20px,0,0)');
 reduced.send('touchend',105,100);assert.deepEqual(reduced.navigated,[1]);assert.equal(reduced.frames.size,0);assert.equal(reduced.outer.style.transform,'');reduced.cleanup();
});

test('unmount removes listeners, hides both previews and cancels stale navigation frames',()=>{
 const stale=harness({reduced:false});stale.send('touchstart',220,100);stale.send('touchmove',90,100);stale.send('touchend',90,100);assert.equal(stale.frames.size,1);stale.cleanup();
 assert.equal(stale.frames.size,0);for(const name of ['touchstart','touchmove','touchend','touchcancel'])assert.equal(stale.listeners.get(name)?.length,0);stale.flush();assert.deepEqual(stale.navigated,[]);assert.equal(stale.outer.style.transform,'');assert.equal(stale.next.style.visibility,'hidden');assert.equal(stale.previous.style.visibility,'hidden');
});

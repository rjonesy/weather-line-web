import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import * as client from '../lib/codex-client.ts';

const source=readFileSync(new URL('../components/codex-feedback.tsx',import.meta.url),'utf8');
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const connection={deviceToken:'a'.repeat(43),deviceId:'browser-one'};
const oldMessage={id:'9b75c6f6-08ae-45b3-93cc-f504fd37620a',text:'The previous message.',status:'queued'};
type Tree={type:unknown;props:Record<string,any>};

function harness({stored={},request=async()=>({}),keyboard=false,blockAttempt=false}:{stored?:Record<string,string>;request?:(url:string,options:any)=>Promise<Record<string,unknown>>;keyboard?:boolean;blockAttempt?:boolean}={}){
 const values=new Map(Object.entries(stored)),slots:any[]=[],effects:(()=>void)[]=[],refs=new Map<any,Element>(),timers=new Map<number,{fn:()=>unknown;ms:number}>(),frames=new Map<number,()=>void>();
 let cursor=0,dirty=true,tree:Tree|null=null,nextTimer=1;
 class Element{dataset:Record<string,string>={};style={values:new Map<string,string>(),setProperty(name:string,value:string){this.values.set(name,value);},removeProperty(name:string){this.values.delete(name);}};props:Record<string,any>={};parent:Element|null=null;focus(){if(!this.props.disabled)document.activeElement=this;}contains(target:Element){for(let node:Element|null=target;node;node=node.parent)if(node===this)return true;return false;}}
 const document={body:{},activeElement:null as Element|null,addEventListener:()=>{},removeEventListener:()=>{}};
 const viewport={height:keyboard?380:800,offsetTop:0,addEventListener:()=>{},removeEventListener:()=>{}};
 const localStorage={getItem:(key:string)=>values.get(key)||null,setItem:(key:string,value:string)=>{if(blockAttempt&&key==='wl-codex-attempt-v1')throw new Error('blocked');values.set(key,value);},removeItem:(key:string)=>{values.delete(key);}};
 const react={
  useState:(initial:unknown)=>{const index=cursor++;if(!slots[index])slots[index]={value:initial};return[slots[index].value,(next:any)=>{const value=typeof next==='function'?next(slots[index].value):next;if(!Object.is(slots[index].value,value)){slots[index].value=value;dirty=true;}}];},
  useRef:(initial:unknown)=>{const index=cursor++;if(!slots[index])slots[index]={current:initial};return slots[index];},
  useEffect:(fn:()=>void|(()=>void),deps:unknown[])=>{const index=cursor++,previous=slots[index];if(!previous||deps.some((value,i)=>!Object.is(value,previous.deps[i]))){slots[index]={deps,cleanup:previous?.cleanup};effects.push(()=>{slots[index].cleanup?.();slots[index].cleanup=fn();});}},
 };
 const jsx=(type:unknown,props:any)=>({type,props});
 const exports:any={};
 vm.runInNewContext(code,{exports,document,window:{innerHeight:800,visualViewport:viewport,addEventListener:()=>{},removeEventListener:()=>{}},Node:Element,localStorage,crypto,AbortController,console,Error,
  requestAnimationFrame:(fn:()=>void)=>{const id=nextTimer++;frames.set(id,fn);return id;},cancelAnimationFrame:(id:number)=>frames.delete(id),
  setTimeout:(fn:()=>unknown,ms:number)=>{const id=nextTimer++;timers.set(id,{fn,ms});return id;},clearTimeout:(id:number)=>timers.delete(id),
  require:(name:string)=>name==='react'?react:name==='react-dom'?{createPortal:(value:Tree)=>value}:name==='react/jsx-runtime'?{jsx,jsxs:jsx}:name==='lucide-react'?{X:'X',Send:'Send',LoaderCircle:'Loader'}:name==='@/lib/api-client'?{apiUrl:(path:string)=>path}:name==='@/lib/codex-client'?{...client,codexRequest:request}:{},
 });
 function walk(node:any,visit:(node:Tree)=>void){if(Array.isArray(node)){node.forEach(child=>walk(child,visit));return;}if(!node||typeof node!=='object'||!node.props)return;visit(node);walk(node.props.children,visit);}
 function commit(){const seen=new Set<any>();walk(tree,node=>{const ref=node.props.ref;if(!ref)return;seen.add(ref);let element=refs.get(ref);if(!element){element=new Element();refs.set(ref,element);}element.props=node.props;for(const [key,value] of Object.entries(node.props))if(key.startsWith('data-'))element.dataset[key.slice(5).replace(/-([a-z])/g,(_match,letter)=>letter.toUpperCase())]=String(value);ref.current=element;});for(const [ref] of refs)if(!seen.has(ref))ref.current=null;}
 function flush(){for(let count=0;dirty&&count<20;count++){dirty=false;cursor=0;tree=exports.CodexFeedback({});commit();effects.splice(0).forEach(fn=>fn());}const pending=[...frames.values()];frames.clear();pending.forEach(fn=>fn());}
 function find(predicate:(node:Tree)=>boolean){let found:Tree|undefined;walk(tree,node=>{if(!found&&predicate(node))found=node;});assert.ok(found,'Expected component control');return found;}
 function text(node:any):string{if(Array.isArray(node))return node.map(child=>text(child)).join('');if(node&&typeof node==='object'&&node.props)return text(node.props.children);return typeof node==='string'||typeof node==='number'?String(node):'';}
 async function settle(){await new Promise(resolve=>setImmediate(resolve));flush();}
 function open(){find(node=>node.props.className==='codex-fab').props.onClick();flush();}
 const form=()=>find(node=>node.type==='form'&&!node.props.className);
 const submit=()=>form().props.onSubmit({preventDefault(){}});
 flush();
 return{open,find,text:()=>text(tree),settle,flush,submit,values,timers,document,refs,get tree(){return tree;},root:()=>find(node=>node.props.className==='codex-feedback').props.ref.current as Element,close:()=>{find(node=>node.props['aria-label']==='Close message').props.onClick();flush();}};
}

test('closing the composer with the keyboard open restores the robot button and its focus',()=>{
 const h=harness({keyboard:true});h.open();assert.equal(h.root().dataset.keyboard,'true');h.close();
 assert.equal(h.root().dataset.open,'false');assert.equal(h.root().dataset.keyboard,undefined);assert.equal(h.root().style.values.has('--keyboard-offset'),false);assert.equal(h.root().style.values.has('--visual-height'),false);
 assert.equal(h.document.activeElement,h.find(node=>node.props.className==='codex-fab').props.ref.current);
});

test('malformed or wrong-ID poll replies cannot mark a message sent and remain retryable',async()=>{
 const h=harness({stored:{'wl-codex-connection-v1':JSON.stringify(connection),'wl-codex-message-v1':JSON.stringify(oldMessage)},request:async()=>({id:'another-message',status:'sent'})});
 h.open();await h.settle();assert.match(h.text(),/Queued for Mac/);assert.doesNotMatch(h.text(),/Sent to Codex/);assert.match(h.text(),/Cannot check delivery/);assert.ok([...h.timers.values()].some(timer=>timer.ms===8000));
 h.close();assert.equal(h.timers.size,0);
});

test('missing delivery history stops polling with review copy instead of invented success',async()=>{
 const h=harness({stored:{'wl-codex-connection-v1':JSON.stringify(connection),'wl-codex-message-v1':JSON.stringify(oldMessage)},request:async()=>{throw new client.CodexRequestError('not found',404);}});
 h.open();await h.settle();assert.match(h.text(),/Delivery needs review/);assert.match(h.text(),/Delivery history is no longer available/);assert.match(h.text(),/Last message: “The previous message.”/);assert.equal(h.timers.size,0);assert.doesNotMatch(h.text(),/Sent to Codex/);
});

test('failed sends preserve durable IDs and drafts, and valid retries send the same ID',async()=>{
 const requests:any[]=[];let acceptedId='';
 const h=harness({stored:{'wl-codex-connection-v1':JSON.stringify(connection),'wl-codex-draft-v1':'Make the new change.'},request:async(_url,options)=>{
  if(options.method==='GET')return{id:acceptedId,status:'queued'};
  requests.push(options.body);if(requests.length===1)throw new Error('Network unavailable');acceptedId=options.body.id;return{id:acceptedId,status:'queued'};
 }});
 h.open();h.submit();await h.settle();assert.match(h.text(),/Network unavailable/);assert.equal(h.find(node=>node.type==='textarea').props.value,'Make the new change.');
 const saved=JSON.parse(h.values.get('wl-codex-attempt-v1')!);assert.equal(saved.deviceId,connection.deviceId);assert.equal(saved.id,requests[0].id);
 h.submit();await h.settle();assert.equal(requests[0].id,requests[1].id);assert.deepEqual(Object.keys(requests[1]).sort(),['id','text']);assert.equal(h.find(node=>node.type==='textarea').props.value,'');assert.equal(h.values.has('wl-codex-attempt-v1'),false);assert.match(h.text(),/Last message: “Make the new change.”/);h.close();
});

test('storage failure and an attempt from another paired device prevent sending without losing the draft',async()=>{
 for(const previous of [null,{...oldMessage,text:'Keep this draft.',deviceId:'old-browser'}]){
  let requests=0;
  const h=harness({stored:{'wl-codex-connection-v1':JSON.stringify(connection),'wl-codex-draft-v1':'Keep this draft.',...(previous?{'wl-codex-attempt-v1':JSON.stringify(previous)}:{})},blockAttempt:!previous,request:async()=>{requests++;return{};}});
  h.open();h.submit();await h.settle();assert.equal(requests,0);assert.equal(h.find(node=>node.type==='textarea').props.value,'Keep this draft.');assert.match(h.text(),previous?/another connection/:/Allow local storage/);
 }
});

test('two pairing submits before a render create only one request and one automatic message send',async()=>{
 let resolvePair!:(value:Record<string,unknown>)=>void,pairs=0,sends=0,acceptedId='';
 const h=harness({stored:{'wl-codex-draft-v1':'Pair and send once.'},request:async(url,options)=>{
  if(url==='/api/codex/pair'){pairs++;return new Promise(resolve=>{resolvePair=resolve;});}
  if(options.method==='GET')return{id:acceptedId,status:'queued'};
  sends++;acceptedId=options.body.id;return{id:acceptedId,status:'queued'};
 }});
 h.open();h.find(node=>node.props.className==='codex-connection').props.onClick();h.flush();
 const pair=h.find(node=>node.props.className==='codex-pair');const first=pair.props.onSubmit({preventDefault(){}}),second=pair.props.onSubmit({preventDefault(){}});assert.equal(pairs,1);resolvePair(connection);await Promise.all([first,second]);await h.settle();assert.equal(sends,1);assert.equal(h.find(node=>node.type==='textarea').props.value,'');h.close();
});

test('a previous queued-message poll cannot erase the error from a newer failed send',async()=>{
 let resolvePoll!:(value:Record<string,unknown>)=>void;
 const h=harness({stored:{'wl-codex-connection-v1':JSON.stringify(connection),'wl-codex-draft-v1':'A different new request.','wl-codex-message-v1':JSON.stringify(oldMessage)},request:async(_url,options)=>{
  if(options.method==='GET')return new Promise(resolve=>{resolvePoll=resolve;});
  throw new Error('The new send failed');
 }});
 h.open();h.submit();await h.settle();assert.match(h.text(),/The new send failed/);resolvePoll({id:oldMessage.id,status:'queued'});await h.settle();assert.match(h.text(),/The new send failed/);assert.match(h.text(),/Last message: “The previous message.”/);h.close();
});

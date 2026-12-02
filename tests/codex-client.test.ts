import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseCodexConnection,parseCodexStatus,parseCodexAttempt,parseCodexMessage,codexDeliveryStatus,persistCodexAttempt,codexStatusText,codexRequest,CodexRequestError} from '../lib/codex-client.ts';

test('only complete opaque device credentials are restored from browser storage',()=>{
 const valid={deviceToken:'a'.repeat(43),deviceId:'device-id'};assert.deepEqual(parseCodexConnection(valid),valid);
 for(const invalid of [null,{},'secret',{...valid,deviceToken:'short'},{...valid,deviceToken:'a'.repeat(42)+'/'},{...valid,deviceId:''}])assert.equal(parseCodexConnection(invalid),null);
});
test('delivery copy never presents a queued request as completed execution',()=>{
 assert.equal(codexStatusText('queued'),'Queued for Mac');assert.equal(codexStatusText('sent'),'Sent to Codex');assert.match(codexStatusText('needs-review'),/check this chat before retrying/);assert.equal(parseCodexStatus('complete'),null);
});
test('message sends preserve the idempotency ID and use bearer-only authenticated requests',async()=>{
 const body={id:'9b75c6f6-08ae-45b3-93cc-f504fd37620a',text:'Make the graph smoother.'};
 let options:RequestInit|undefined;
 const fetcher=(async(_url:any,init:any)=>{options=init;return Response.json({id:body.id,status:'queued'});}) as typeof fetch;
 await codexRequest('https://example.test/api/codex/messages',{token:'a'.repeat(43),body},fetcher);
 assert.equal(options?.credentials,'omit');assert.equal(options?.cache,'no-store');assert.deepEqual(JSON.parse(options?.body as string),body);assert.equal(new Headers(options?.headers).get('Authorization'),'Bearer '+'a'.repeat(43));
});
test('malformed responses and authorization failures produce bounded safe errors',async()=>{
 for(const response of [new Response('<html>private error</html>',{status:503}),Response.json(null,{status:503}),Response.json([],{status:503})]){
  await assert.rejects(codexRequest('https://example.test',{method:'GET'},(async()=>response) as typeof fetch),(error:unknown)=>error instanceof CodexRequestError&&error.status===503&&error.message==='Could not connect. Try again.');
 }
 await assert.rejects(codexRequest('https://example.test',{method:'GET'},(async()=>Response.json({error:'Reconnect this browser.'},{status:401})) as typeof fetch),(error:unknown)=>error instanceof CodexRequestError&&error.status===401&&error.message==='Reconnect this browser.');
});

test('delivery updates require a valid status for the exact requested message',()=>{
 const id='9b75c6f6-08ae-45b3-93cc-f504fd37620a';
 assert.equal(codexDeliveryStatus({id,status:'sent'},id),'sent');
 for(const value of [null,{},[],{id,status:'done'},{id:'another-id',status:'sent'},{status:'sent'}])assert.throws(()=>codexDeliveryStatus(value,id),/incomplete/);
});

test('saved retry attempts retain device ownership and reject malformed identities without accepting arbitrary storage fields',()=>{
 const job={id:'9b75c6f6-08ae-45b3-93cc-f504fd37620a',text:'Make the graph smoother.',deviceId:'paired-browser'};
 assert.deepEqual(parseCodexAttempt({...job,extra:'ignored'}),job);
 assert.deepEqual(parseCodexAttempt({id:job.id,text:job.text}),{id:job.id,text:job.text});
 for(const value of [null,{}, {...job,id:'-'.repeat(36)},{...job,text:''},{...job,text:'x'.repeat(2001)},{...job,text:'has\0null'},{...job,deviceId:''}])assert.equal(parseCodexAttempt(value),null);
 assert.deepEqual(parseCodexMessage({...job,status:'queued'}),{id:job.id,text:job.text,status:'queued'});
 assert.equal(parseCodexMessage({...job,status:'done'}),null);
});

test('attempt persistence must be read back before a message may leave the browser',()=>{
 const job={id:'9b75c6f6-08ae-45b3-93cc-f504fd37620a',text:'A durable retry.',deviceId:'paired-browser'};
 const values=new Map<string,string>();
 assert.equal(persistCodexAttempt('attempt',job,{setItem:(key,value)=>{values.set(key,value);},getItem:key=>values.get(key)||null}),true);
 assert.deepEqual(JSON.parse(values.get('attempt')!),job);
 assert.equal(persistCodexAttempt('attempt',job,{setItem:()=>{},getItem:()=>null}),false);
 assert.equal(persistCodexAttempt('attempt',job,{setItem:()=>{throw new Error('storage blocked');},getItem:()=>null}),false);
});

test('canceling a delivery poll aborts only that network request',async()=>{
 const controller=new AbortController();let received:AbortSignal|undefined;
 const request=codexRequest('https://example.test',{method:'GET',signal:controller.signal},async(_url,init)=>{
  received=init?.signal||undefined;
  return new Promise<Response>((_resolve,reject)=>received?.addEventListener('abort',()=>reject(received?.reason),{once:true}));
 });
 controller.abort();await assert.rejects(request,{name:'AbortError'});assert.equal(received?.aborted,true);
});

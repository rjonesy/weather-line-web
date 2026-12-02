import {test} from 'node:test';
import assert from 'node:assert/strict';
import {loadStreetAddress, locationCoordinateKey, streetAddressFromResponse,beginStreetAddressLookup,finishStreetAddressLookup,type StreetAddressState} from '../lib/current-location.ts';

const gps = Object.freeze({latitude:40.7128, longitude:-74.006});

test('street addresses are trimmed without losing house numbers, accents or international formatting', () => {
  for (const address of ['123 Main Street', '80, rue de Rivoli', '1-2-3 千代田', '12 São João Avenue']) {
    assert.equal(streetAddressFromResponse({address:`  ${address}  `}), address);
  }
});

test('address parsing rejects missing, malformed and coordinate-only responses', () => {
  for (const value of [null, [], '123 Main Street', {}, {address:42}, {address:''}, {address:'\t '},
    {address:'x'.repeat(201)}, {address:'123 Main\nStreet'}, {address:'12\u0000 Main'},
    {address:'40.7128, -74.006'}, {address:'40, -74'}, {address:'40.7128° N, 74.006° W'},
    {address:'40.7128 N, 74.006 W'}, {address:'40.7128 -74.006'}]) {
    assert.equal(streetAddressFromResponse(value), null, JSON.stringify(value));
  }
});

test('address requests keep precise coordinates out of the URL and browser cache', async () => {
  const controller = new AbortController();
  let requested = false;
  const fetcher: typeof fetch = async (input, init) => {
    requested = true;
    assert.equal(input, '/api/address');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.cache, 'no-store');
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.signal, controller.signal);
    assert.deepEqual(JSON.parse(String(init?.body)), gps);
    assert.equal(new Headers(init?.headers).get('Content-Type'), 'application/json');
    return Response.json({address:'123 Main Street'});
  };
  assert.equal(await loadStreetAddress('/api/address', gps, controller.signal, fetcher), '123 Main Street');
  assert.ok(requested);
  assert.deepEqual(gps, {latitude:40.7128, longitude:-74.006});
});

test('failed services never turn error text or coordinates into an address', async () => {
  const signal = new AbortController().signal;
  assert.equal(await loadStreetAddress('/api/address', gps, signal, async () => Response.json({address:'40.7128, -74.006'}, {status:503})), null);
  assert.equal(await loadStreetAddress('/api/address', gps, signal, async () => Response.json({address:'40.7128, -74.006'})), null);
  await assert.rejects(loadStreetAddress('/api/address', gps, signal, async () => {throw new Error('offline');}), /offline/);
  await assert.rejects(loadStreetAddress('/api/address', gps, signal, async () => new Response('not json')), SyntaxError);
});

test('a cancelled address request remains cancelled and display matching distinguishes moved GPS fixes', async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(loadStreetAddress('/api/address', gps, controller.signal, async (_input, init) => {
    init?.signal?.throwIfAborted();
    return Response.json({address:'123 Main Street'});
  }), {name:'AbortError'});
  assert.equal(locationCoordinateKey(gps), locationCoordinateKey({...gps}));
  assert.notEqual(locationCoordinateKey(gps), locationCoordinateKey({...gps, latitude:gps.latitude+0.0001}));
});

test('a temporary address failure is retried once, while no-match and invalid requests are not', async () => {
  const signal=new AbortController().signal;
  let attempts=0;
  assert.equal(await loadStreetAddress('/api/address',gps,signal,async()=>{
    attempts++;return attempts===1?new Response(null,{status:503}):Response.json({address:'123 Main Street'});
  }),'123 Main Street');
  assert.equal(attempts,2);
  for(const response of [Response.json({address:null}),new Response(null,{status:400}),new Response(null,{status:429})]){
    let requests=0;
    assert.equal(await loadStreetAddress('/api/address',gps,signal,async()=>{requests++;return response;}),null);
    assert.equal(requests,1);
  }
  let failures=0;
  assert.equal(await loadStreetAddress('/api/address',gps,signal,async()=>{failures++;return new Response(null,{status:503});}),null);
  assert.equal(failures,2);
});

test('cancellation during address backoff prevents a retry and can never update a moved location', async () => {
  const controller=new AbortController();let attempts=0;
  const lookup=loadStreetAddress('/api/address',gps,controller.signal,async()=>{
    attempts++;queueMicrotask(()=>controller.abort());return new Response(null,{status:503});
  });
  await assert.rejects(lookup,{name:'AbortError'});
  assert.equal(attempts,1);
});

test('failed refresh keeps a verified street only for identical GPS coordinates and never revives removed state', () => {
  const key=locationCoordinateKey(gps),moved=locationCoordinateKey({...gps,latitude:gps.latitude+0.0001});
  const verified:StreetAddressState={key,value:'123 Main Street',busy:false};
  const refreshing=beginStreetAddressLookup(verified,key);
  assert.deepEqual(refreshing,{key,value:'123 Main Street',busy:true});
  assert.deepEqual(finishStreetAddressLookup(refreshing,key,null),verified);
  assert.deepEqual(finishStreetAddressLookup(refreshing,key,'124 Main Street'),{key,value:'124 Main Street',busy:false});
  const moving=beginStreetAddressLookup(verified,moved);
  assert.deepEqual(moving,{key:moved,value:null,busy:true});
  assert.equal(finishStreetAddressLookup(moving,key,'123 Main Street'),moving);
  assert.deepEqual(finishStreetAddressLookup(moving,moved,null),{key:moved,value:null,busy:false});
  assert.equal(finishStreetAddressLookup(null,key,'123 Main Street'),null);
});

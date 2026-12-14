import test from 'node:test';
import assert from 'node:assert/strict';
import {references,replayExample,isPublicReference,landingOrder} from '../src/lib/v2/receipt-examples.ts';
import {networks} from '../src/lib/v2/receipt-check.ts';

test('four named landings select ordinary mainnet events and accept no arbitrary prefills',()=>{
 for(const [name,id] of Object.entries({bnb:56,arbitrum:42161,base:8453,optimism:10})){
   const o=landingOrder(name);
   assert.equal(o.chain,id);assert.equal(replayExample(o).kind,'TRANSFER');
 }
 for(const v of ['__proto__','base?hash=0x1','constructor','other',null,undefined,['bnb'],56,''])assert.equal(landingOrder(v),undefined);
});
test('offline examples cover all eight networks and carry no claim of finality or attribution',t=>{
 t.mock.method(globalThis,'fetch',()=>{throw Error('Unexpected request')});
 assert.equal(references.length,10);
 assert.deepEqual(new Set(references.map(o=>o.chain)),new Set(networks.map(n=>n.id)));
 assert.equal(new Set(references.map(o=>replayExample(o).eventId)).size,10);
 for(const o of references){
  const r=replayExample(o);
  assert.equal(r.kind,o.asset==='WPCI'?'LOCKUP_OUTFLOW':o.asset==='NXTN'?'ISSUANCE':'TRANSFER');
  assert.equal(r.mode,networks.find(n=>n.id===o.chain).test?'TESTNET':'MAINNET');
  assert.equal(r.sourceMode,'OFFLINE_REPLAY');
  assert.equal(r.attribution,'UNATTRIBUTED');assert.equal(r.finality,'NOT_ASSESSED');
  assert.equal(r.settlement,'NOT_ASSESSED');assert.equal(r.sources.length,2);
  assert.ok(isPublicReference(r.chainId,r.hash));assert.ok(!isPublicReference(1,r.hash));
 }
 assert.equal(globalThis.fetch.mock.callCount(),0);
});
for(const sample of references) test('offline rejects substituted fields '+sample.chain+' '+sample.asset,()=>{
 for(const input of [{quantity:'9876543'},{recipient:'0x'+'7'.repeat(40)},{hash:'0x'+'a'.repeat(64)},{index:sample.index?'':'1'},{chain:1},{asset:'FAKE'}]){
   assert.throws(()=>replayExample({...sample,...input}));
 }
 const first=replayExample(sample);
 first.sources[0]='changed';
 assert.notEqual(replayExample(sample).sources[0],'changed');
});

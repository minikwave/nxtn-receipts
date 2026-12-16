import {serve} from '../server.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uni,trades,packet,validate} from '../src/lib/v2/inspection.ts';

test('catalog objects stay immutable when returned via packet',()=>{
 const p=packet({kind:'tiers',reverse:false,block:139667617,amount:'0.01',floor:''});
 assert.throws(()=>{p.record.aWei='1'},TypeError);
 assert.equal(p.record.aWei,uni.rows[0].aWei);
 const t=packet({kind:'receipt',tx:trades[1].tx});
 assert.throws(()=>{t.record.entries.shift()},TypeError);
 assert.throws(()=>{t.record.entries[1].input='1'},TypeError);
 assert.equal(t.record.entries.length,6);
});
test('do not imply a final recipient from a downstream action',()=>{
 const t=structuredClone(trades[1]);t.entries[0].nextAction='SETTLED';
 assert.throws(()=>validate(t),/INVALID_EVIDENCE/)
});
test('new inspector permits local comparison only and preserves language',async t=>{
 const app=serve();await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>app.close());const origin='http://127.0.0.1:'+app.address().port;
 const a=await fetch(origin+'/health');assert.equal((await a.json()).inspect,'offline-replay');
 for(const route of ['/inspect','/inspect?lang=ko']){
  const response=await fetch(origin+route);
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-security-policy'),/connect-src 'none';/);
  assert.equal(response.headers.get('cache-control'),'no-store')
 }
 assert.equal((await fetch(origin+'/inspect/?lang=ko&unknown=1',{redirect:'manual'})).headers.get('location'),'/inspect?lang=ko');
 assert.equal((await fetch(origin+'/inspect',{method:'POST'})).status,405);
 for(const url of ['/inspect/raw','/trade/Trades.json','/uni/Checked.json','/plans','/inspect/data'])assert.equal((await fetch(origin+url)).status,404)
});

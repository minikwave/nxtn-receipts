import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {networks,decimal} from '../src/lib/v2/receipt-check.ts';
import {references,replayExample} from '../src/lib/v2/receipt-examples.ts';

const config=JSON.parse(readFileSync(new URL('../bnbconfig.json',import.meta.url),'utf8'));
test('BNB Chain configuration tracks the networks the checker actually uses',()=>{
  assert.deepEqual(config.networks.map(n=>n.chainId),[56,97]);
  for (const item of config.networks) {
    const n=networks.find(net=>net.id===item.chainId);
    assert.equal(n.name,item.name);
    assert.equal(n.native,item.native);
    assert.equal('https://'+n.explorer,item.explorer);
    assert.equal(n.test,item.chainId===97);
    assert.deepEqual(n.token??null,item.observedToken);
    assert.deepEqual(n.urls.map(u=>'https://'+u),item.rpc);
  }
});
test('BNB and tBNB are plain transfers. The NXTN example is issuance',()=>{
 const rows=references.filter(o=>[56,97].includes(o.chain)).map(replayExample);
 assert.deepEqual(rows.map(o=>[o.chainId,o.asset,o.kind]),[
   [56,'BNB','TRANSFER'],[97,'tBNB','TRANSFER'],[56,'NXTN','ISSUANCE']
 ]);
});
for(const order of references) test(order.chain+' '+order.asset+' rejects a one-unit error',()=>{
 const sample=replayExample(order);
 const quantity=decimal(BigInt(sample.units)+1n,sample.decimals);
 assert.throws(()=>replayExample({...order,quantity}),/NO_MATCH/);
});

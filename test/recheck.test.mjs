import test from 'node:test';
import assert from 'node:assert/strict';
import {readTransfer,verifyTransfer} from '../src/lib/v2/recheck.ts';
import {networks} from '../src/lib/v2/receipt-check.ts';
import {fixtures} from '../src/lib/v2/receipt-fixtures.ts';
import {replayExample} from '../src/lib/v2/receipt-examples.ts';

const demo=f=>({...replayExample(f.order),publicReference:true});
const live=f=>({...demo(f),sources:networks.find(n=>n.id===f.order.chain).urls,sourceMode:'LIVE_PAIR'});
function pair(t,f,mode='ok'){
 const calls=[];
 const s=f.snapshot;
 t.mock.method(globalThis,'fetch',async(url,opts)=>{
  const {method,params}=JSON.parse(opts.body);
  assert.equal(opts.credentials,'omit');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.referrerPolicy,'no-referrer');
  const sources=live(f).sources.map(x=>'https://'+x);
  assert.ok(sources.includes(url));
  assert.deepEqual(params,method==='eth_chainId'?[]:method==='eth_getBlockByNumber'?[s.block.number,false]:[f.order.hash]);
  calls.push([url,method]);
  const transactions=[];transactions[Number(s.receipt.transactionIndex)]=f.order.hash;
  const second=url===sources[1];
  if(second&&mode==='missing')throw Error();
  const transaction={...s.transaction,input:s.transaction.input==='nonempty'?'0x1234':'0x'};
  if(second&&mode==='envelope')transaction.input='0x123456';
  const result={eth_chainId:s.chainId,eth_getTransactionReceipt:s.receipt,eth_getTransactionByHash:transaction,
    eth_getBlockByNumber:{...s.block,transactions}}[method];
  return Response.json({jsonrpc:'2.0',id:1,result});
 });
 return calls;
}
for(const [i,f] of fixtures.entries()){
 test('Record '+i+' offline and live read, fresh review, reimport',async t=>{
  const calls=pair(t,f);
  for(const r of [demo(f),live(f)])assert.deepEqual(readTransfer(JSON.stringify(r)).order,f.order);
  assert.equal(calls.length,0);
  const fresh=await verifyTransfer(JSON.stringify(demo(f)));
  assert.equal(calls.length,8);
  assert.equal(fresh.sourceMode,'LIVE_PAIR');
  assert.equal(fresh.attribution,'UNATTRIBUTED');
  assert.equal(fresh.eventId,live(f).eventId);
  assert.equal(readTransfer(JSON.stringify(fresh)).record.kind,demo(f).kind);
 });
}
const f=fixtures[6],base=live(f);
for(const [key,val] of Object.entries({version:2,mode:'TESTNET',chainId:10,units:'1',kind:'ISSUANCE',index:'00',eventId:'other',recipient:'0x00',hash:'0x1',sender:base.recipient,publicReference:false,contract:null,attribution:'PAID',settlement:'SETTLED',finality:'FINAL',decimals:18,observedUTC:'bad',timestamp:'2026-02-30T00:00:00.000Z',sources:['bad.example','localhost'],metadata:{}})){
 test('Local rejection before any request · '+key,async t=>{
  const calls=pair(t,f);
  await assert.rejects(verifyTransfer(JSON.stringify({...base,[key]:val})));
  assert.equal(calls.length,0);
 });
}
test('Reject repeated keys, escaped keys, oversized, missing and nested input',()=>{
 const s=JSON.stringify(base);
 for(const x of ['','null',' '.repeat(16385)+s,'{"version":1,'+s.slice(1),s.replace('"version"','"\\u0076ersion"'),s.replace('"version":1,',''),JSON.stringify({...base,hash:[base.hash]})]){
  assert.throws(()=>readTransfer(x));
 }
});
test('An edited but well-shaped live record is not proof',async t=>{
 const calls=pair(t,f);
 await assert.rejects(verifyTransfer(JSON.stringify({...base,block:'1'})),/CHANGED/);
 assert.equal(calls.length,8);
});
test('No successful second review on loss of one source',async t=>{
 pair(t,f,'missing');
 await assert.rejects(verifyTransfer(JSON.stringify(base)),/RPC/);
});
test('Matching transfer logs cannot hide disagreement in calldata',async t=>{
 pair(t,f,'envelope');
 await assert.rejects(verifyTransfer(JSON.stringify(base)),/DISAGREEMENT/);
});

test('Older OP Sepolia exports still open, fresh checks use only the current pair',async t=>{
 const f=fixtures.find(f=>f.order.chain===11155420);
 const calls=pair(t,f);
 const old={...live(f),sources:['sepolia.optimism.io','optimism-sepolia-rpc.publicnode.com']};
 assert.throws(()=>readTransfer(JSON.stringify({...base,sources:old.sources})));
 const current=await verifyTransfer(JSON.stringify(old));
 assert.equal(calls.length,8);
 assert.deepEqual(current.sources,['sepolia.optimism.io','optimism-sepolia.drpc.org']);
 assert.equal(calls.some(([url])=>url.includes('publicnode.com')),false);
});

test('Fresh check accepts the equivalent UTC notation accepted by the batch view',async t=>{
 const calls=pair(t,f);
 const file={...base,timestamp:base.timestamp.replace('Z','000+00:00')};
 const updated=await verifyTransfer(JSON.stringify(file));
 assert.equal(updated.timestamp,base.timestamp);
 assert.equal(calls.length,8);
});
test('Timestamp order preserves microseconds even when Date.parse rounds to milliseconds',()=>{
 const ts=base.timestamp.slice(0,19);
 const input={...base,timestamp:ts+'.000002+00:00',observedUTC:ts+'.000001Z'};
 assert.throws(()=>readTransfer(JSON.stringify(input)));
 assert.doesNotThrow(()=>readTransfer(JSON.stringify({...input,observedUTC:ts+'.000002Z'})));
});
test('New read still disagrees when one microsecond actually changed',async t=>{
 const calls=pair(t,f);
 const shifted={...base,timestamp:base.timestamp.replace('Z','001+00:00')};
 await assert.rejects(verifyTransfer(JSON.stringify(shifted)),/CHANGED/);
 assert.equal(calls.length,8);
});

const arbPair=['arb1.arbitrum.io/rpc','arb-mainnet.g.alchemy.com/public'];
const arbPrior=[arbPair[0],'arbitrum.drpc.org'];
for(const f of fixtures.filter(x=>x.order.chain===42161)) {
 test('Arbitrum legacy '+f.order.asset+' handoffs are rechecked at the current pair only',async t=>{
  const calls=pair(t,f);
  const file=JSON.stringify({...live(f),sources:arbPrior});
  assert.deepEqual(readTransfer(file).record.sources,arbPrior);
  assert.deepEqual(readTransfer(JSON.stringify(demo(f))).record.sources,demo(f).sources);
  assert.equal(calls.length,0);
  const fresh=await verifyTransfer(file);
  assert.deepEqual(fresh.sources,arbPair);
  assert.equal(fresh.kind,f.order.asset==='WPCI'?'LOCKUP_OUTFLOW':'TRANSFER');
  assert.equal(fresh.attribution,'UNATTRIBUTED');
  assert.equal(calls.length,8);
  assert.deepEqual(new Set(calls.map(r=>r[0])),new Set(arbPair.map(url=>'https://'+url)));
 });
}
test('Arbitrum source metadata must match a complete ordered pair and network',async t=>{
 const f=fixtures.find(x=>x.order.chain===42161);
 const calls=pair(t,f);
 for(const sources of [[...arbPrior].reverse(),[arbPrior[0],'arb-mainnet.g.alchemy.com'],[arbPrior[0],arbPrior[1]+'/'],[arbPrior[0],'arbitrum-one-rpc.publicnode.com']]) {
  await assert.rejects(verifyTransfer(JSON.stringify({...live(f),sources})));
 }
 assert.throws(()=>readTransfer(JSON.stringify({...live(fixtures.find(x=>x.order.chain===421614)),sources:arbPrior})));
 assert.equal(calls.length,0);
});
for(const mode of ['missing','envelope'])test('Arbitrum old file still held on '+mode,async t=>{
 const f=fixtures.find(x=>x.order.asset==='WPCI');
 const calls=pair(t,f,mode);
 await assert.rejects(verifyTransfer(JSON.stringify({...live(f),sources:arbPrior})),mode==='missing'?/RPC/:/DISAGREEMENT/);
 assert.deepEqual(new Set(calls.map(r=>r[0])),new Set(arbPair.map(url=>'https://'+url)));
});

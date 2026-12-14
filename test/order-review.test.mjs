import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtures} from '../src/lib/v2/receipt-fixtures.ts';
import {replayExample} from '../src/lib/v2/receipt-examples.ts';
import {emptyOrder,reviewIssue,verifyOrder} from '../src/lib/v2/order-review.ts';
import {networks} from '../src/lib/v2/receipt-check.ts';
for(const [i,f] of fixtures.entries()){
 const o=f.order,r={...replayExample(o),publicReference:true},raw=JSON.stringify(r);
 test('Separate order review '+i+' checks network before disclosure',async t=>{
  let traffic=0;
  t.mock.method(globalThis,'fetch',async()=>{traffic++;throw Error()});
  for(const item of [emptyOrder(),{...o,chain:0},{...o,asset:'UNKNOWN'},{...o,hash:'0x'+'d'.repeat(64)},{...o,recipient:'0x'+'8'.repeat(40)},{...o,index:'99999'},{...o,quantity:'0'}]){
   await assert.rejects(verifyOrder(raw,item));
  }
  assert.equal(traffic,0);
 });
 test('Independent check '+i+' validates fixed endpoints and plain event output',async t=>{
  const net=networks.find(n=>n.id===o.chain),s=f.snapshot;
  let calls=0;
  t.mock.method(globalThis,'fetch',async(url,opt)=>{
   calls++;
   assert.ok(net.urls.map(x=>'https://'+x).includes(url));
   const {method,params}=JSON.parse(opt.body);
   assert.deepEqual(params,method==='eth_chainId'?[]:method==='eth_getBlockByNumber'?[s.block.number,false]:[o.hash]);
   const transactions=[];transactions[Number(s.receipt.transactionIndex)]=o.hash;
   const result={eth_chainId:s.chainId,eth_getTransactionReceipt:s.receipt,eth_getTransactionByHash:{...s.transaction,input:s.transaction.input==='nonempty'?'0x1234':'0x'},eth_getBlockByNumber:{...s.block,transactions}}[method];
   return Response.json({jsonrpc:'2.0',id:1,result});
  });
  if(r.kind!=='TRANSFER'){
   assert.equal(reviewIssue(o,r),r.kind);
   await assert.rejects(verifyOrder(raw,o),new RegExp(r.kind));assert.equal(calls,0);return;
  }
  assert.equal(reviewIssue(o,r),null);
  const v=await verifyOrder(raw,o);
  assert.equal(v.sourceMode,'LIVE_PAIR');assert.equal(v.eventId,r.eventId);assert.equal(v.attribution,'UNATTRIBUTED');assert.equal(calls,8);assert.equal(Object.hasOwn(v,'order'),false);
 });
}
const o=fixtures[6].order,record=replayExample(o);
for(const [key,v,issue] of [['chain',10,'NETWORK'],['asset','ETH','ASSET'],['recipient','0x'+'0'.repeat(40),'RECIPIENT'],['quantity','0.018501','QUANTITY'],['quantity','1.85e-2','QUANTITY'],['quantity','0.0185000','QUANTITY'],['index','','INDEX'],['index','03','INDEX'],['index','2','INDEX'],['hash','0x'+'1'.repeat(64),'HASH']]){
 test('Independent detail '+key+' '+v,()=>assert.equal(reviewIssue({...o,[key]:v},record),issue));
}
test('Permit precision-safe trailing zeros on independent input',()=>{
 assert.equal(reviewIssue({...o,quantity:' 0.018500 '},record),null);
});
test('Missing, invalid, and mismatched files cannot trigger a request',async t=>{
 let calls=0;
 t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error()});
 for(const raw of ['','{}','[{}]',JSON.stringify({...record,metadata:'foo'})])await assert.rejects(verifyOrder(raw,o));
 assert.equal(calls,0);
});test('Cancel immediately on order changes and before the first call',async t=>{
 const ctrl=new AbortController(),raw=JSON.stringify({...record,publicReference:true});
 const pending=[];
 t.mock.method(globalThis,'fetch',(_url,opt)=>new Promise((_,reject)=>{
   pending.push(opt.signal);
   opt.signal.addEventListener('abort',()=>reject(Error('cancel')));
 }));
 const result=verifyOrder(raw,o,ctrl.signal);
 assert.equal(pending.length,6);
 ctrl.abort();await assert.rejects(result);
 assert.ok(pending.every(s=>s.aborted));
 await assert.rejects(verifyOrder(raw,o,ctrl.signal),/CANCELLED/);
 assert.equal(pending.length,6);
});

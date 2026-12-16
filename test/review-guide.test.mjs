import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fixtures} from '../src/lib/v2/receipt-fixtures.ts';
import {replayExample} from '../src/lib/v2/receipt-examples.ts';
import {emptyOrder} from '../src/lib/v2/order-review.ts';
import {firstInputIssue,exclusions,guide} from '../src/lib/v2/review-guide.ts';
import {decimal} from '../src/lib/v2/receipt-check.ts';

for(const {order} of fixtures){
 const r={...replayExample(order),publicReference:true};
 test('Independent input and scope '+order.chain+' '+order.asset,()=>{
  const tested=guide(order,r);
  assert.equal(firstInputIssue(order),null);
  assert.equal(guide(order).canCompare,false);
  assert.equal(tested.canCompare,r.kind==='TRANSFER');
  assert.equal(tested.issue,r.kind==='TRANSFER'?null:r.kind);
  assert.equal(tested.target,null);
  assert.deepEqual(exclusions(r),[...r.kind==='TRANSFER'?[]:[r.kind],...r.mode==='TESTNET'?['TESTNET']:[],'PUBLIC']);
  if(r.kind==='TRANSFER'){
   const wrong=guide({...order,quantity:decimal(BigInt(r.units)+1n,r.decimals)},r);
   assert.deepEqual(wrong,{input:null,issue:'QUANTITY',target:'quantity',canCompare:false});
   const missed=guide({...order,recipient:'0x'+'c'.repeat(40)},r);
   assert.equal(missed.target,'recipient');assert.equal(missed.canCompare,false);
   for(const x of [wrong,missed])assert.ok(!JSON.stringify(x).includes(r.hash));
  }
 });
}
const o=fixtures[6].order,r={...replayExample(o),publicReference:true};
test('Original order is required before opening a file',()=>{
 assert.deepEqual(guide(emptyOrder()),{input:'NETWORK',issue:'NETWORK',target:'chain',canCompare:false});
 assert.equal(firstInputIssue({...emptyOrder(),chain:8453}),'ASSET');
 assert.equal(firstInputIssue({...emptyOrder(),chain:8453,asset:'USDC'}),'RECIPIENT');
 assert.equal(firstInputIssue({...o,index:'0'}),null);
 assert.equal(firstInputIssue({...fixtures[0].order,index:'0'}),'INDEX');
});
for(const [key,value,issue] of [
 ['hash','0x123','HASH'],['recipient','0x'+'0'.repeat(40),'RECIPIENT'],
 ['quantity','1,5','QUANTITY'],['quantity','0.0000001','QUANTITY'],['index','','INDEX'],
 ['index','0x3','INDEX'],['asset','USDC.e','ASSET'],['hash',' '.repeat(130)+o.hash,'HASH']
]){
 test('Hold '+key+' on invalid original input '+value.slice(0,10),()=>{
  const edited=guide({...o,[key]:value},r);
  assert.equal(edited.input,issue);assert.equal(edited.target,key);assert.equal(edited.canCompare,false);
 });
}
test('Unknown ordinary records stay unattributed even without exclusions',()=>{
 assert.deepEqual(exclusions({...r,publicReference:false}),[]);
 assert.deepEqual(exclusions({...r,publicReference:false,mode:'TESTNET'}),['TESTNET']);
});
test('Clear prior comparison on a different chain, event or hash',()=>{
 for(const [key,v,target] of [['chain',10,'chain'],['index','4','index'],['hash','0x'+'e'.repeat(64),'hash']]){
  const x=guide({...o,[key]:v},r);
  assert.equal(x.input,null);assert.equal(x.canCompare,false);assert.equal(x.target,target);
 }
});

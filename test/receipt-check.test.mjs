import test from 'node:test';
import assert from 'node:assert/strict';
import {networks,check,inspect,compare,validate} from '../src/lib/v2/receipt-check.ts';

const hash='0x'+'a'.repeat(64),blockHash='0x'+'b'.repeat(64),to='0x'+'c'.repeat(40),from='0x'+'d'.repeat(40);
const word=v=>'0x'+v.slice(2).padStart(64,'0');
const tx={from,to,blockHash,blockNumber:'0x12',transactionIndex:'0x0'};
const topic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
function pair(net=networks[1],native=false) {
  const chainId='0x'+net.id.toString(16);
  const logs=native?[]:[{address:net.token.address,topics:[topic,word(from),word(to)],data:word('0x1'),removed:false,logIndex:'0x0',transactionHash:hash,blockHash,blockNumber:tx.blockNumber}];
  return [{chain:net.id,hash,asset:native?net.native:net.token.symbol,recipient:to,quantity:'0.'+'0'.repeat((native?18:net.token.decimals)-1)+'1',index:''},
    {chainId,receipt:{...tx,transactionHash:hash,status:'0x1',logs},transaction:{...tx,chainId,hash,input:'0x',value:'0x1',type:'0x2'},block:{hash:blockHash,number:'0x12',timestamp:'0x71'},member:true}];
}
test('four paired networks, no recognition by ticker alone',()=>{
 assert.deepEqual(networks.map(n=>n.id),[56,42161,8453,10,97,421614,84532,11155420]);
 for(const n of networks) {
  for(const native of n.token?[true,false]:[true]) {
   const [o,s]=pair(n,native); const r=compare(o,s,structuredClone(s));
   assert.equal(r.units,'1');assert.equal(r.quantity,o.quantity);
   assert.equal(r.mode,n.test?'TESTNET':'MAINNET');assert.equal(r.attribution,'UNATTRIBUTED');
   assert.equal(r.settlement,'NOT_ASSESSED');assert.equal(r.finality,'NOT_ASSESSED');
  }
 }
});
test('reject unexpected or imprecise input before network access',()=>{
 const [o]=pair();
 for(const v of ['0','0.0000001','1e-6','-1','1,000','01','0x01','1.0.0','9'.repeat(81)])assert.throws(()=>validate({...o,quantity:v}));
 for(const field of [{hash:to},{chain:97},{asset:'USDC.e'},{recipient:'0x'+'0'.repeat(40)},{index:'0x00'},{index:'-1'}])assert.throws(()=>validate({...o,...field}));
});
test('chain binding, receipt and block inclusion must agree',()=>{
 const [o,s]=pair();
 for(const update of [e=>e.chainId='0x38',e=>e.transaction.chainId='0x38',e=>e.receipt.status='0x0',e=>e.receipt.transactionHash=blockHash,e=>e.receipt.blockHash=hash,e=>e.member=false,e=>e.transaction.transactionIndex='0x2',e=>e.block.number='0x13']){
  const b=structuredClone(s);update(b);assert.throws(()=>compare(o,s,b));
 }
});
test('canonical log, not removed, exact positive units, non-self, no ERC721',()=>{
 const [o,s]=pair();
 for(const update of [l=>l.data=word('0x2'),l=>l.address=to,l=>l.removed=true,l=>l.topics.push(word(from)),l=>l.topics[0]=hash,l=>l.topics[1]=word(to),l=>l.topics[2]=word(from),l=>l.blockHash=hash,l=>l.transactionHash=blockHash,l=>l.topics[2]=hash]){
  const b=structuredClone(s);update(b.receipt.logs[0]);assert.throws(()=>inspect(o,b));
 }
});
test('issuance cannot be called a payment, including NXTN',()=>{
 const [o,s]=pair(networks[0]);s.receipt.logs[0].topics[1]=word('0x0');
 assert.equal(inspect(o,s).kind,'ISSUANCE');
});
test('disambiguate two matches with distinct indices and reject a duplicate index',()=>{
 const [o,s]=pair();s.receipt.logs.push({...s.receipt.logs[0],logIndex:'0x10'});
 assert.throws(()=>inspect(o,s),/AMBIGUOUS/);
 assert.equal(inspect({...o,index:'16'},s).eventId,'42161:'+hash+':16');
 s.receipt.logs[1].logIndex='0x0';assert.throws(()=>inspect(o,s),/INCONSISTENT/);
});
test('same transfer on conflicting blocks is inconclusive',()=>{
 const [o,s]=pair();const other=structuredClone(s);other.block.hash=hash;
 other.transaction.blockHash=other.receipt.blockHash=other.receipt.logs[0].blockHash=hash;
 assert.throws(()=>compare(o,s,other),/DISAGREEMENT/);
});
test('reject native contract calls and cross-chain reuse',()=>{
 const [o,s]=pair(networks[4],true);s.transaction.input='0x1234';assert.throws(()=>inspect(o,s));
 s.transaction.input='0x';assert.throws(()=>inspect({...o,chain:56,asset:'BNB'},s));
});
test('RPC read allowlist, missing second source, invalid hash and bad block membership',async t=>{
 const [o,s]=pair();let mode='good';const calls=[];
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  const {method}=JSON.parse(opts.body);calls.push(method);
  const result={eth_chainId:s.chainId,eth_getTransactionReceipt:s.receipt,eth_getTransactionByHash:s.transaction,eth_getBlockByNumber:{...s.block,transactions:mode==='bad'?[]:[hash]}}[method];
  if(mode==='missing' && url==='https://arb-mainnet.g.alchemy.com/public')throw Error();
  return Response.json({id:1,jsonrpc:'2.0',result});
 });
 await assert.rejects(check({...o,hash:'no'}));assert.equal(calls.length,0);
 const result=await check(o);assert.equal(result.units,'1');assert.equal(calls.length,8);
 assert.deepEqual([...new Set(calls)].sort(),['eth_chainId','eth_getBlockByNumber','eth_getTransactionByHash','eth_getTransactionReceipt']);
 mode='bad';await assert.rejects(check(o));mode='missing';await assert.rejects(check(o));
});

test('WPCI is scoped to Arbitrum One and uses eight decimals',()=>{
 const [o,s]=pair();o.asset='WPCI';o.quantity='0.00000001';
 assert.throws(()=>inspect(o,s));
 s.receipt.logs[0].address='0x1111111111111111111111111111111111111111';
 assert.throws(()=>inspect(o,s),/NO_MATCH/);
 s.receipt.logs[0].address='0xa3924788e7c308a33d0a2dccccaf7bdfadd9d5ed';
 assert.equal(inspect(o,s).units,'1');
 for(const chain of [56,421614,1,8453,10])assert.throws(()=>validate({...o,chain}),/NETWORK/);
 assert.throws(()=>validate({...o,quantity:'0.000000001'}),/QUANTITY/);
});
test('separate official Arbitrum lockup outflow from payments',()=>{
 const [o,s]=pair();o.asset='WPCI';o.quantity='0.00000001';
 const l=s.receipt.logs[0];l.address='0xa3924788e7c308a33d0a2dccccaf7bdfadd9d5ed';
 l.topics[1]=word('0x49e1a68da6f399e8faabf1ea4463e69abf58c75f');
 assert.equal(inspect(o,s).kind,'LOCKUP_OUTFLOW');
});

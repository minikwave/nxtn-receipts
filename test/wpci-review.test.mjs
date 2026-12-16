import test from 'node:test';
import assert from 'node:assert/strict';
import {pool,router,reviewSwap,compareSwaps,checkSwap} from '../src/lib/v2/wpci-review.ts';
import {arbWPCI,networks} from '../src/lib/v2/receipt-check.ts';

const hash='0x'+'1'.repeat(64),owner='0x'+'2'.repeat(40),blockHash='0x'+'3'.repeat(64);
const block={hash:blockHash,number:'0xa',timestamp:'0x1'};
const tx={from:owner,to:router,blockHash,blockNumber:block.number,transactionIndex:'0x0'};
const usdc=networks.find(n=>n.id===42161).token.address,wpci=arbWPCI.address;
const order={hash,recipient:owner,ref:'alias-0001',inputAsset:'WPCI',input:'2',quote:'1.1'};
const topic='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const swap='0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
const word=n=>BigInt.asUintN(256,BigInt(n)).toString(16).padStart(64,'0');
const data=(...a)=>'0x'+a.map(word).join('');
function sample(reverse=false,partial=false){
  const [src,dst,paid,got]=reverse?[usdc,wpci,1000000,200000000]:[wpci,usdc,200000000,1000000];
  const log=(address,i,topics,data)=>({address,logIndex:'0x'+i,blockHash,blockNumber:block.number,
    transactionHash:hash,topics,data,removed:false});
  const logs=[
    log(dst,0,[topic,data(pool),data(owner)],data(got)),
    log(src,1,[topic,data(owner),data(pool)],data(paid)),
    log(pool,2,[swap,data(router),data(owner)],data(...(reverse?[-got,paid]:[paid,-got]),10000000000,100,-2)),
  ];
  const input='0x414bf389'+[src,dst,3000,owner,20,paid+(partial?100000000:0),0,10000000000].map(word).join('');
  return {chainId:'0xa4b1',member:true,block,
    transaction:{...tx,hash,value:'0x0',input,chainId:'0xa4b1',type:'0x2'},
    receipt:{...tx,transactionHash:hash,status:'0x1',logs}};
}
test('direct observed and negative quote delta are never settlement or attribution',()=>{
  const a=sample(),x=compareSwaps(order,a,structuredClone(a));
  assert.equal(x.outcome,'DIRECT_OBSERVED');assert.equal(x.local.outputDelta,'-0.1');
  assert.equal(x.attribution,'UNATTRIBUTED');
  assert.equal(x.finality,'NOT_ASSESSED');assert.equal(x.settlement,'NOT_ASSESSED');
  assert.equal(x.fromPool.eventId,'42161:'+hash+':0');
});
test('reverse swap and exact base units',()=>{
  const x=reviewSwap({...order,inputAsset:'USDC',input:'1',quote:'1.99999999'},sample(true));
  assert.equal(x.local.outputDelta,'0.00000001');assert.equal(x.fromPool.asset,'WPCI');
});
test('partial fill against original input cannot be reported as a price difference',()=>{
  const x=reviewSwap({...order,input:'3'},sample(false,true));
  assert.equal(x.instruction.unspent,'1');assert.equal(x.instruction.limitReached,true);
  assert.equal(x.instruction.minimum,'0');assert.equal(x.outcome,'PARTIAL_INPUT');assert.equal(x.local.outputDelta,null);
});
test('wrong recipient, wrong input and absent quote suppress delta',()=>{
  assert.equal(reviewSwap({...order,recipient:'0x'+'4'.repeat(40)},sample()).outcome,'ADDRESS_MISMATCH');
  assert.equal(reviewSwap({...order,input:'8'},sample()).local.outputDelta,null);
  assert.equal(reviewSwap({...order,quote:''},sample()).local.outputDelta,null);
  assert.throws(()=>reviewSwap(order,sample(true)),/DIRECTION/);
});
test('opaque call, onward transfer or liquidity activity cannot evidence final receipt',()=>{
  const s=sample();s.transaction.input='0xaabbccdd';
  assert.equal(reviewSwap(order,s).outcome,'POOL_ONLY');
  for(const ev of [topic,'0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde']){
    const q=sample();q.receipt.logs.push({...q.receipt.logs[0],logIndex:'0x3',address:ev===topic?usdc:pool,topics:[ev,data(owner),data(router)]});
    assert.equal(reviewSwap(order,q).outcome,'POOL_ONLY');
  }
});
test('reject removed, wrong block, missing leg, wrong pool, duplicate index, duplicate swap, bad direction and lockup',()=>{
  for(const mutate of [
    l=>l[2].removed=true,l=>l[0].blockHash=hash,l=>l.shift(),l=>l[2].address=owner,
    l=>l[2].logIndex='0x0',l=>l.push({...l[2],logIndex:'0x3'}),l=>l[1].data=data(3),
    l=>l[2].data=data(1,2,3,4,5),l=>l[1].topics[1]=data(0),
    l=>l[1].topics[1]=data('0x49e1a68da6f399e8faabf1ea4463e69abf58c75f'),
    l=>l[2].topics[2]=data(router),l=>l[2].data+='00',
  ]){
    const a=sample();mutate(a.receipt.logs);assert.throws(()=>reviewSwap(order,a));
  }
});
test('reject inconsistent calldata, failed tx and uncorroborated block',()=>{
  const a=sample();a.transaction.input=a.transaction.input.replace(word(3000),word(100));
  assert.throws(()=>reviewSwap(order,a));
  const b=sample();b.receipt.status='0x0';assert.throws(()=>reviewSwap(order,b));
  assert.throws(()=>reviewSwap(order,{...sample(),member:false}));
  assert.throws(()=>compareSwaps(order,sample(),sample(false,true)),/DISAGREEMENT/);
});
test('only hash goes to the two fixed sources and malformed input stays local',async t=>{
  const s=sample(),calls=[];let failed=false;
  t.mock.method(globalThis,'fetch',async (url,opts)=>{
    const {method}=JSON.parse(opts.body);calls.push(url);
    assert.ok(!opts.body.includes(owner)&&!opts.body.includes(order.ref)&&!opts.body.includes('1.1'));
    if(failed&&url==='https://arb-mainnet.g.alchemy.com/public')throw Error();
    const result={eth_chainId:s.chainId,eth_getTransactionReceipt:s.receipt,eth_getTransactionByHash:s.transaction,eth_getBlockByNumber:{...s.block,transactions:[hash]}}[method];
    return Response.json({id:1,jsonrpc:'2.0',result});
  });
  for(const change of [{ref:'user@example.com'},{hash:'bad'},{quote:'1.0000001'},{input:'1e3'},{recipient:pool}]){
    await assert.rejects(checkSwap({...order,...change}));
  }
  assert.equal(calls.length,0);await checkSwap(order);
  assert.equal(calls.length,8);assert.deepEqual([...new Set(calls)].sort(),['https://arb-mainnet.g.alchemy.com/public','https://arb1.arbitrum.io/rpc']);
  failed=true;await assert.rejects(checkSwap(order),/RPC/);
});

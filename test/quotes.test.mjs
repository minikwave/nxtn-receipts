import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serve} from '../server.mjs';
import {fixture} from './quotes-fixture.mjs';
import {archived} from '../src/lib/v2/quote-archive.ts';
import {sources,lots,paths,lookup,adjusted,fresh,toReview,decodeOutput} from '../src/lib/v2/quote-live.ts';
const zero=['0','0','0'];
const now=fixture.start+fixture.elapsedMs;
function recorded(change=()=>{},clock=()=>now){
 const data=structuredClone(fixture.data),steps=[];
 let n=0;
 const send=async(url,opts)=>{
  assert.ok(sources.includes(url));assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert.equal(opts.referrerPolicy,'no-referrer');
  const requests=JSON.parse(opts.body);
  assert.equal(opts.method,'POST');assert.ok(requests.length<=5);
  for(const r of requests){
   assert.ok(['eth_chainId','eth_getBlockByNumber','eth_blockNumber','eth_call'].includes(r.method));
   if(r.method==='eth_call')assert.equal(parseInt(r.params[1],16),fixture.v.height)
  }
  const m=data.find(item=>item.url===url&&JSON.stringify(item.request)===opts.body);
  assert.ok(m);
  const resp=structuredClone(m.result).sort((a,b)=>a.id-b.id);
  const j=n++;
  change(resp,j);return new Response(JSON.stringify(resp.reverse()))
 };
 return {run:()=>lookup('1',{send,clock,progress:k=>steps.push(k)}),steps,count:()=>n}
}
test('fixed archived amounts correspond to all 10 selectors',()=>{
 assert.deepEqual(archived.map(s=>s.size),lots);assert.equal(archived.length,10);
 assert.equal(archived.filter(s=>s.values.U1===null).length,6)
});
for(const s of archived)test('snapshot '+s.size,()=>{
 const result=adjusted(s,zero,0);
 assert.equal(result.rows.length,3);
 for(const x of result.rows){
  assert.equal(x.after,x.quoted);
  if(x.path.id==='U1')assert.equal(x.after===null,Number(s.size)>1);
  else assert.ok(x.after>0n)
 }
 const v=toReview(s,zero,0,'archive');
 assert.equal(v.executed,false);assert.equal(v.tvl,null);assert.equal(v.reference.withdrawalConfirmed,false);
 assert.equal(v.routes[2].quotedWei,s.values.U1);
 assert.equal(Object.keys(v.routes).length,3);
 assert.equal(v.reference.conversionBnbWei,s.rate)
});
test('recorded live lookup pins both providers on same block, even with reordering',async()=>{
 const x=recorded();assert.deepEqual(await x.run(),fixture.v);assert.deepEqual(x.steps,[1,2,3,4]);assert.equal(x.count(),12)
});
for(const [name,j,k,val] of [
 ['wrong chain',0,0,'0x61'],['head lag',1,1,'0x10'],['head truncated',1,1,'0x0'],['pool decimal',2,2,'0x12'],
 ['bad unit',3,3,'0x'+'0'.repeat(63)+'6'],['bad manager result',3,4,'0x'+'0'.repeat(64)],
 ['wrong factory response',4,0,'0x'+'0'.repeat(64)],['swapped assets',5,2,'0x'+'0'.repeat(64)],
 ['invalid spot',6,3,'0x'+'0'.repeat(448)],['truncated quote',7,4,'0x'],['mismatched U1',9,4,'0x'+'1'.repeat(256)],
 ['recheck chain',10,0,'0x01'],['wrong late hash',11,1,{timestamp:'0x1',number:'0x5',hash:'0x'+'1'.repeat(64)}]
])test('no result for '+name,async()=>await assert.rejects(recorded((a,i)=>{if(i===j)a[k].result=val}).run()));
for(const [label,mutate] of Object.entries({reorg:a=>{a[1].result.hash='0x'+'1'.repeat(64)},rpc:a=>{a[0].error={code:1}},missing:a=>a.pop(),duplicate:a=>{a[1].id=1},badType:a=>{a[0].id='1'},protocol:a=>{a[0].jsonrpc='1.0'}})){
 test(label,async()=>await assert.rejects(recorded((a,i)=>{if(i===11)mutate(a)}).run()))
}
test('expired record and future block both rejected',async()=>{
 for(const age of [120,-11]){
  const time=(fixture.v.time+age)*1000;assert.equal(fresh(fixture.v,time),false);
  await assert.rejects(recorded(()=>{},()=>time).run(),/stale/)
 }
});
test('abort before first lookup',async()=>{
 const c=new AbortController();c.abort();let n=0;await assert.rejects(lookup('1',{signal:c.signal,send:()=>n++}),/aborted/);assert.equal(n,0)
});
test('do not publish a result after cancellation',async()=>{
 const c=new AbortController();let count=0;
 await assert.rejects(lookup('1',{signal:c.signal,send:async()=>{count++;c.abort();return new Response(JSON.stringify(fixture.data[0].result))}}));assert.ok(count<=2)
});
test('blocking HTML response',async()=>await assert.rejects(lookup('1',{send:async()=>new Response('busy',{status:403})}),/http/));
test('quantity whitelist precedes any external request',async()=>{let n=0;await assert.rejects(lookup('999',{send:()=>n++}),/size/);assert.equal(n,0)});
test('slot lower limit withheld even when positive amount is returned',()=>{
 const r=fixture.data.find(d=>d.request.length===5&&d.request[0].method==='eth_call').result.sort((a,b)=>a.id-b.id);
 const q=r[4].result;
 const change=x=>q.slice(0,66)+x.toString(16).padStart(64,'0')+q.slice(130);
 assert.equal(decodeOutput(r[3].result,change(4295128740),'1'),null);
 assert.throws(()=>decodeOutput(r[3].result,change(4295128739),'1'));
 assert.throws(()=>decodeOutput(r[3].result,'0x'+'0'.repeat(256),'1'))
});
test('cost ordering and fee impact are explicit only',()=>{
 const a=adjusted(fixture.v,['0','0.004','0'],0);
 assert.equal(a.best,'P01');
 assert.equal(a.rows[0].after,BigInt(fixture.v.values.P01));
 assert.equal(adjusted(fixture.v,['2','2','2'],5).best,null);
 assert.equal(adjusted(fixture.v,['0','2','2'],0).diff,null);
 assert.equal(adjusted(fixture.v,zero,30).rows[0].after,BigInt(fixture.v.values.P01)*9970n/10000n);
});
for(const value of ['0.0000000000000000001','1e3','-1',' ','0x1'])test('invalid cost '+value,()=>assert.throws(()=>adjusted(fixture.v,[value,'0','0'],5)));
test('input changes do not mutate the sample',()=>{
 const before=JSON.stringify(archived);
 for(const s of archived)adjusted(s,zero,345);
 assert.equal(JSON.stringify(archived),before)
});
test('only the new route supports the two quote sources',async t=>{
 const a=serve();await new Promise(r=>a.listen(0,'127.0.0.1',r));t.after(()=>a.close());
 const base='http://127.0.0.1:'+a.address().port;
 for(const path of ['/quotes','/quotes?lang=ko','/engine','/project','/orders']){
  const res=await fetch(base+path);assert.equal(res.status,200);
  const c=res.headers.get('content-security-policy').match(/connect-src ([^;]+)/)[1];
  if(path.startsWith('/quotes'))assert.equal(c,'https://bsc-rpc.publicnode.com https://rpc.nodeflare.app/bnb/public/');
  else assert.equal(c,"'none'")
 }
 assert.equal((await fetch(base+'/quotes',{method:'POST'})).status,405);
 const redir=await fetch(base+'/quotes/?lang=ko&x=1',{redirect:'manual'});
 assert.equal(redir.headers.get('location'),'/quotes?lang=ko');
 assert.equal((await (await fetch(base+'/health')).json()).quotes,'opt-in-read-only')
});

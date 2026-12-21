import {test} from 'node:test';
import assert from 'node:assert/strict';
import {serve} from '../server.mjs';
import {compare,reopen,exportReplay,atoms,fmt} from '../src/lib/v2/engine.ts';
import {samples} from '../src/lib/v2/engine-samples.ts';
const zero={gasA:'0',gasB:'0',stress:0},first=samples[0];
test('replay coverage and distinct blocks',()=>{
 assert.equal(new Set(samples.map(s=>s.id)).size,20);
 assert.equal(new Set(samples.map(s=>s.a.height)).size,5);
 assert.equal(new Set(samples.map(s=>s.a.result+':'+s.b.result)).size,12);
});
for(const [index,p] of samples.entries())test('reproduce '+p.id,()=>{
 const v=compare(p,zero);
 assert.equal(v.delta, BigInt(p.b.result)-BigInt(p.a.result));
 assert.equal(v.grossDelta,v.delta);assert.equal(v.lossB,0n);
 assert.equal(fmt(atoms(fmt(v.qa))),fmt(v.qa));
 const replay=exportReplay(p,zero);
 assert.equal(replay.executed,false);assert.equal(replay.tvl,null);
 assert.deepEqual(reopen(JSON.stringify(replay),samples),{index,costs:zero});
});
test('fixed reference block',()=>{
 const p=samples.find(s=>s.a.height===139659276&&s.a.amount===String(25n*10n**18n));
 const v=compare(p,zero);assert.equal(fmt(v.delta),'0.084402372209286723');
 assert.equal(fmt(v.qa),'25.87842223530568096');assert.equal(fmt(v.qb),'25.962824607514967683');
});
test('stress on B flips first ranking without a second pool fee',()=>{
 const v=compare(first,{...zero,stress:35});
 assert.ok(v.grossDelta>0n&&v.delta<0n);assert.equal(v.netA,v.qa);
 assert.equal(v.netB,v.qb*9965n/10000n);
});
test('gas in single-atom precision',()=>assert.equal(compare(first,{...zero,gasA:'0.000000000000000001'}).delta,compare(first,zero).delta+1n));
for(const [k,v] of Object.entries({height:1,block:'0x'+'4'.repeat(64),chain:97,amount:'3',utc:'2026-10-23T00:00:00Z',pool:first.a.pool,feeIncluded:false,impactIncluded:false,rawSha:'',assetIn:first.a.assetOut,assetOut:first.a.assetIn,providers:['x','x'],result:'0'})){
 test('reject mismatched '+k,()=>assert.throws(()=>compare({...first,b:{...first.b,[k]:v}},zero)));
}
for(const gasA of ['-1','0.0000000000000000001','10000000','1e-1','2','00.01','NaN','Infinity','',null]){
 test('reject unsupported gas '+gasA,()=>assert.throws(()=>compare(first,{...zero,gasA})));
}
for(const stress of [-1,1.5,501,'10'])test('reject stress '+stress,()=>assert.throws(()=>compare(first,{...zero,stress})));
for(const key of ['quotePair','amountsWei','assumptions','executed','snapshot','tvl','model','unexpected']){
 test('ignore no tampering of '+key,()=>assert.throws(()=>reopen(JSON.stringify({...exportReplay(first,zero),[key]:true}),samples)));
}
test('oversized export',()=>assert.throws(()=>reopen(' '.repeat(16500),samples)));
test('endpoint offline and read only',async t=>{
 const app=serve();await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>app.close());
 const root='http://127.0.0.1:'+app.address().port;
 const r=await fetch(root+'/engine');assert.equal(r.status,200);
 assert.match(r.headers.get('content-security-policy'),/connect-src 'none';/);
 assert.equal((await fetch(root+'/engine',{method:'POST'})).status,405);
 const redirect=await fetch(root+'/engine/?x=0&lang=ko',{redirect:'manual'});
 assert.equal(redirect.headers.get('location'),'/engine?lang=ko');
 assert.equal((await (await fetch(root+'/health')).json()).engine,'offline-replay');
});

const original=JSON.stringify(exportReplay(first,zero));
for(const [label,key,replacement] of [
 ['execution','"executed":false','"executed":true,"executed":false'],
 ['same flag','"settled":false','"settled":false,"settled":false'],
 ['escaped key','"settled":false','"sett\\u006ced":true,"settled":false'],
 ['nested gas','"gasA":"0"','"gasA":"1","gasA":"0"'],
 ['quote result','"result":','"result":"1","result":'],
 ['numeric underflow','"stress":0','"stress":1e-999'],
 ['negative zero','"stress":0','"stress":-0'],
 ['decimal fee','"fee":100,','"fee":100.0000000000000001,']
])test('pause ambiguous file '+label,()=>{
 const changed=original.replace(key,replacement);
 assert.notEqual(changed,original);
 assert.equal(JSON.stringify(JSON.parse(changed)),original);
 assert.throws(()=>reopen(changed,samples),/ambiguous/);
});
test('keep old compact, indented and reordered exports',()=>{
 for(const [index,p] of samples.entries()){
  const costs={gasA:'0.000000000000000001',gasB:'0',stress:500};
  const doc=exportReplay(p,costs);
  for(const s of [JSON.stringify(doc),JSON.stringify(doc,null,2),
   JSON.stringify(Object.fromEntries(Object.entries(doc).reverse()),null,'\t').replaceAll('\n','\r\n'),
   JSON.stringify(doc).replace('"snapshot"','"snapsh\\u006ft"')]){
   assert.deepEqual(reopen(s,samples),{index,costs});
  }
 }
});
test('16 KiB replay boundary',()=>{
 const s=original.padEnd(16384,' ');
 assert.deepEqual(reopen(s,samples),{index:0,costs:zero});
 assert.throws(()=>reopen(s+' ',samples),/file/);
});
test('one wei above and below cost parity',()=>{
 const delta=compare(first,zero).delta;
 for(const margin of [-1n,0n,1n]){
  const costs={...zero,gasB:fmt(delta-margin)};
  const obj=exportReplay(first,costs);
  assert.equal(obj.amountsWei.delta,String(margin));
  assert.deepEqual(reopen(JSON.stringify(obj),samples),{index:0,costs});
 }
});
test('positive remainder required after gas and stress',()=>{
 for(const stress of [0,35,500]){
  const v=compare(first,{...zero,stress});
  for(const [fee,net] of [['gasA',v.netA],['gasB',v.netB]]){
   assert.doesNotThrow(()=>compare(first,{...zero,stress,[fee]:fmt(net-1n)}));
   for(const x of [0n,1n])assert.throws(()=>compare(first,{...zero,stress,[fee]:fmt(net+x)}),/net/);
  }
 }
});

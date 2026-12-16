// Offline fixtures. Historical pool events do not establish a user order or downstream receipt.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {uni,trades,assess,validate,step,getTier,packet,reopen} from '../src/lib/v2/inspection.ts';

const encode=x=>JSON.stringify(x,null,2);
const make=(r,reverse=false,floor='')=>({kind:'tiers',block:r.height,amount:r.amount,reverse,floor});
const row=uni.rows[0],forward=make(row), one=trades.find(t=>t.entries.length===1), many=trades.find(t=>t.entries.length===6);
const receipt={kind:'receipt',tx:many.tx};
const sum=(xs,key)=>xs.reduce((s,x)=>s+BigInt(x[key]),0n);
const inc=n=>(BigInt(n)+1n).toString();
const bad=fn=>assert.throws(fn,/^Error: (INVALID_EVIDENCE|cost)$/);
const notUsage=p=>{
 assert.equal(p.format,'nxtn.inspect/1');assert.equal(p.chainId,56);assert.equal(p.historical,true);
 assert.equal(p.submittedByTool,false);
 for(const k of ['customerOrder','customerOutput','productVolume','externalUsers','pnl','tvl'])assert.equal(p[k],null,k);
};
test('inventory distinguishes direction, block, amount and independent transaction',()=>{
 assert.equal(uni.rows.length,12);assert.equal(uni.reverse.length,3);
 assert.equal(new Set(uni.rows.map(x=>x.height)).size,3);
 assert.equal(new Set(uni.rows.map(x=>x.amount)).size,4);
 assert.equal(new Set(trades.map(t=>t.tx)).size,2);
 assert.equal(trades.flatMap(t=>t.entries).length,7);
 assert.equal(uni.feeA,500);assert.equal(uni.feeB,3000);assert.notEqual(uni.poolA,uni.poolB);
});
for(const [rows,reverse] of [[uni.rows,false],[uni.reverse,true]])for(const r of rows){
 test('tier pair '+r.height+' '+(reverse?'USDT':'WBNB')+' '+r.amount,()=>{
  const sel=make(r,reverse),p=packet(sel);notUsage(p);
  assert.deepEqual(getTier(sel),r);assert.deepEqual(p.record,r);
  assert.equal(p.assetIn,reverse?uni.tokenOut:uni.tokenIn);assert.equal(p.assetOut,reverse?uni.tokenIn:uni.tokenOut);
  assert.equal(p.decimals,18);assert.equal(p.execution,null);assert.equal(p.gasMeasured,false);
  assert.deepEqual([p.thresholdWei,p.meetsA,p.meetsB],[null,null,null]);
  const gap=BigInt(r.aWei)-BigInt(r.bWei),abs=gap<0n?-gap:gap;
  assert.equal(p.gapWei,String(abs));assert.equal(p.lead,gap>0n?'A':gap<0n?'B':'tie');
  assert.equal(assess(r,'').gapBps100,abs*1000000n/BigInt(gap>0n?r.aWei:r.bWei));
  assert.deepEqual(reopen(encode(p)),sel);assert.equal(encode(packet(reopen(encode(p)))),encode(p));
 });
}
test('gross quote ordering changes by size at the same block',()=>{
 const s={...forward,block:139667617,amount:'0.01'};
 assert.equal(packet(s).lead,'B');assert.equal(packet(s).gapWei,'1222305937923858');
 assert.equal(packet({...s,amount:'0.1'}).lead,'A');
});
for(const [floor,a,b] of [['0.000000000000000001',true,true],['4.249731488594369962',true,true],['4.249731488594369963',false,true],['4.250953794532293820',false,true],['4.250953794532293821',false,false],['9999999.999999999999999999',false,false]]){
 test('threshold is inclusive to one atom at '+floor,()=>{
  const s={kind:'tiers',reverse:false,block:139667617,amount:'0.01',floor};
  const p=packet(s);assert.deepEqual([p.meetsA,p.meetsB],[a,b]);
  const [whole,frac]=floor.split('.');assert.equal(p.thresholdWei,BigInt(whole+frac).toString());
  assert.deepEqual(reopen(encode(p)),s);
 });
}
test('tie is not arbitrarily broken',()=>{
 const x=assess({...row,aWei:row.bWei},'0.1');
 assert.equal(x.delta,0n);assert.equal(x.gapBps100,0n);assert.equal(x.lead,'tie');
});
for(const f of ['0','0.000','01','0.','-1','+1',' 1','1 ','1e-4','0.0000000000000000001','10000000','1,000','1\n',null,undefined,false,1]){
 test('reject unsupported minimum '+JSON.stringify(f),()=>bad(()=>packet({...forward,floor:f})));
}
for(const [k,v] of Object.entries({amount:'0.010',block:String(row.height),reverse:'false',kind:'other'})){
 test('selected '+k+' must match the catalogue',()=>bad(()=>packet({...forward,[k]:v})));
}
test('reverse rows cannot be selected as forward by reusing the same height',()=>{
 bad(()=>getTier(make(uni.reverse[0])));bad(()=>getTier(make(row,true)));
});
for(const [k,v] of Object.entries({gateA:'PRICE_LIMIT_HOLD',gateB:'UNKNOWN',aWei:null,bWei:'0',amount:'1e-2',amountWei:inc(row.amountWei),hash:'0x'+'0'.repeat(64),rawSha:'x',utc:'bad',height:-1,providers:[row.providers[0],row.providers[0]]})){
 test('reject malformed tier '+k,()=>bad(()=>assess({...row,[k]:v},'')));
}
test('reject overflow and zero-padded atom amounts',()=>{
 for(const v of [(2n**256n).toString(),'00','0x01','1.0','01',1])bad(()=>assess({...row,aWei:v},''));
});
for(const t of trades)test('receipt transaction '+t.height+' accounts for gas once and replays every step',()=>{
 const s={kind:'receipt',tx:t.tx},p=packet(s);notUsage(p);assert.deepEqual(reopen(encode(p)),s);
 assert.deepEqual(p.record,t);assert.equal(p.execution,'historical-pool-events');assert.equal(p.gasScope,'whole-transaction-once');
 assert.equal(BigInt(t.txGasWei),BigInt(t.gasUsed)*BigInt(t.gasPrice));
 for(const k of ['input','output','independent'])assert.equal(BigInt(t[k]),sum(t.entries,k));
 assert.equal(BigInt(t.joint),sum(t.entries,'increment'));assert.equal(BigInt(t.vsJoint),sum(t.entries,'vsIncrement'));
 assert.equal(BigInt(t.vsIndependent),sum(t.entries,'vsIndependent'));
 let prefix=0n,price=BigInt(t.initial),total=0n;
 for(const e of t.entries){
  const x=step(price,BigInt(t.liquidity),BigInt(e.input));
  assert.ok(x.next<price);assert.equal(x.next,BigInt(e.endPrice));assert.equal(x.out,BigInt(e.output));
  price=x.next;prefix+=BigInt(e.increment);total+=BigInt(e.input);
  assert.equal(prefix,BigInt(e.cumulative));assert.equal(step(BigInt(t.initial),BigInt(t.liquidity),total).out,prefix);
 }
});
test('pinned evidence preserves per-transaction rounding, independent and aggregate amounts',()=>{
 assert.deepEqual([one.vsIndependent,one.vsJoint],['0','0']);
 assert.equal(many.output,'99841583131076982');assert.equal(many.joint,'99841583131076988');
 assert.equal(many.txGasWei,'82101900000000');assert.equal(many.vsIndependent,'-34310783135');assert.equal(many.vsJoint,'-6');
});
for(const k of ['input','output','increment','cumulative','independent','endPrice','vsIndependent','vsIncrement']){
 test('reject modified middle event '+k,()=>{
  const t=structuredClone(many);t.entries[2][k]=inc(t.entries[2][k]);bad(()=>validate(t));
 });
}
for(const k of ['input','output','independent','joint','vsJoint','vsIndependent','gasUsed','gasPrice','txGasWei','liquidity','initial']){
 test('reject inconsistent transaction '+k,()=>bad(()=>validate({...many,[k]:k==='liquidity'?String(2n*BigInt(many[k])):inc(many[k])})));
}
for(const [k,v] of Object.entries({height:many.height+1,parentTime:many.time+1,chainId:97,orderVerified:true,productAttribution:'NEXTON',customerOutput:'1',quoteOrigin:'saved-customer',fee:100,tick:0,tx:'',txIndex:-1,parentHash:many.blockHash,entries:[],pool:many.quoter,quoter:many.pool,providers:[]})){
 test('transaction metadata check '+k,()=>bad(()=>validate({...many,[k]:v})));
}
test('duplicate log position and reordered events fail',()=>{
 const t=structuredClone(many);t.entries[1].index=t.entries[0].index;bad(()=>validate(t));
 bad(()=>validate({...many,entries:[...many.entries].reverse()}));
});
test('coordinated cumulative and increment changes still fail when totals are unchanged',()=>{
 const t=structuredClone(many),a=t.entries[1],b=t.entries[2];
 a.cumulative=inc(a.cumulative);a.increment=inc(a.increment);b.increment=String(BigInt(b.increment)-1n);
 for(const e of [a,b])e.vsIncrement=String(BigInt(e.output)-BigInt(e.increment));
 assert.equal(sum(t.entries,'increment'),BigInt(t.joint));bad(()=>validate(t));
});
test('unsupported step parameters and immaterial movement are rejected',()=>{
 const p=BigInt(one.initial),L=BigInt(one.liquidity),x=BigInt(one.input);
 for(const args of [[p,L,1n],[p,L,0n],[p,0n,x],[p,2n**128n,x],[p,L,2n**128n],[4295128740n,L,x],[2n**160n,L,x]])bad(()=>step(...args));
});
test('unknown transaction cannot yield a file',()=>bad(()=>packet({...receipt,tx:'0x'+'1'.repeat(64)})));
test('raw format rejects duplicates, reordered keys, compact serialization, malformed and oversized input',()=>{
 const p=packet(forward),s=encode(p);
 for(const text of [null,undefined,'',1,'null','[]','{}','{',' '.repeat(24000),s+'\n',JSON.stringify(p),encode(Object.fromEntries(Object.entries(p).reverse())),s.replace('{','{\n  "chainId": 56,'),s.replace('nxtn.inspect/1','nxtn.inspect/2')]){
  assert.throws(()=>reopen(text));
 }
});
for(const s of [forward,receipt]){
 test('untrusted '+s.kind+' file cannot add metadata, change attribution or swap records',()=>{
  const mutations=[
   p=>p.externalUsers=1,p=>p.pnl='9',p=>p.extra=1,p=>p.selection.extra=true,p=>p.record.extra=true,p=>p.record.rawSha='0'.repeat(64),
   p=>p.record.providers.reverse(),p=>p.chainId=97,p=>p.historical=false,p=>p.customerOutput='1',p=>p.submittedByTool=true,p=>delete p.tvl,
   ...(s.kind==='tiers'?[p=>p.meetsA=true,p=>p.thresholdWei='1',p=>p.record.aWei=inc(p.record.aWei),p=>p.record=uni.rows[1],p=>p.selection.amount='0.1']:[
    p=>p.record.liquidity=inc(p.record.liquidity),p=>p.record.entries[1].nextAction='RECEIVED',p=>p.record.entries[2].extra=true,p=>p.record.entries[2].cumulative='1',p=>p.record=one,p=>p.selection.tx=one.tx,p=>p.gasScope='per-leg'])
  ];
  const clean=encode(packet(s));
  for(const mutate of mutations){const p=JSON.parse(clean);mutate(p);bad(()=>reopen(encode(p)))}
  assert.deepEqual(reopen(clean),s);
 });
}

import assert from 'node:assert/strict'
import test from 'node:test'
import {reviewPayout,readPayoutFiles,samplePayout,countReport} from '../src/lib/v2/payout.ts'
import {one,second,terms,receipt,csv,line,digest,address} from './payout-fixture.mjs'
const j=JSON.stringify
const run=(rows=[line(one)],files=[one],changes={})=>reviewPayout({...terms,...changes},csv(...rows),files.map(r=>j(r)))
const file=raw=>({size:raw.length,text:async()=>raw})
test('single payout decomposes once, fee included once',()=>{
  assert.deepEqual(run().values,{promised:'9995',paid:'9977',net:'9983',delta:'18',swapDelta:'12',residual:'6',finding:'TRACE_PAYOUT'})
})
test('explicit split closes the residual only',()=>{
  const r=run([line(one),line(second)],[second,one])
  assert.equal(r.values.delta,'12');assert.equal(r.values.residual,'0');assert.equal(r.reason,'REVIEW_TERMS')
})
test('repeated evidence counts once and cannot be released',()=>{
  const r=run(undefined,[one,one]);assert.equal(r.duplicates,1);assert.equal(r.values.paid,'9977')
  assert.equal(r.reason,'REPEATED');assert.equal(countReport(r).mayPay,false)
})
for(const [code,rows,files,changes,what] of [
 ['CONFLICT',undefined,[one,receipt('12',9978000000n)],{},'two amounts'],
 ['CONFLICT',[line(one),line(second)],[one,{...second,block:'501'}],{},'block number'],
 ['CONFLICT',[line(one),line(second)],[one,{...second,blockHash:digest('8')}],{},'block hash'],
 ['CONFLICT',undefined,[one,{...one,timestamp:'2026-01-01T00:00:00.000001Z'}],{},'microseconds'],
 ['REUSED',[line(one),line(one)],undefined,{},'duplicate allocation'],
 ['PRIOR',[line(one),line(one,'PRIOR','OLD')],undefined,{},'previous credit'],
 ['PRIOR',[line(one),line(second,'PRIOR','OLD')],undefined,{},'sibling in prior ledger'],
 ['PRIOR',[line(one),line(second,'PRIOR')],undefined,{},'already processed order'],
 ['UNPAIRED',undefined,[one,second],{},'unsolicited split'],
 ['MISSING',[line(one),line(receipt('19',6000000n,8453,digest('b')))],undefined,{},'missing file'],
 ['POSITION',[line(one),line(second)],undefined,{},'missing index'],
 ['SENDER',undefined,[{...one,sender:address('1')}],{},'wrong sender'],
 ['RECIPIENT',undefined,[{...one,recipient:address('1')}],{},'wrong recipient'],
 ['QUANTITY',undefined,[receipt('12',1n)],{},'wrong amount'],
 ['ORDER_ID',[line(one),line(second,'CHECK','DIFFERENT')],[one,second],{},'other order'],
 ['ORDER_ID',undefined,undefined,{orderId:'Other'},'entered ID mismatch'],
 ['MIXED',[line(one),line(receipt('99',1n,10))],undefined,{},'two chains'],
 ['MIXED',[line(one),line({...second,recipient:address('b')})],undefined,{},'two recipients'],
 ['ASSET',[line(receipt('1',1n,84532))],undefined,{},'testnet'],
 ['CONTRACT',[line({...one,contract:address('1')})],undefined,{},'wrong token'],
 ['COUNT',undefined,[],{},'empty input'],
 ['COUNT',undefined,Array(51).fill(one),{},'too many files'],
 ['FILE',undefined,[{...one,unexpected:1}],{},'unknown property'],
 ['LEDGER',['not a row'],undefined,{},'malformed CSV'],
 ['AMOUNT',undefined,undefined,{fee:'10000'},'fee equals gross'],
 ['AMOUNT',undefined,undefined,{swap:'4'},'fee exceeds swap'],
 ['AMOUNT',undefined,undefined,{gross:'1e4'},'scientific notation'],
 ['AMOUNT',undefined,undefined,{fee:'0.0000001'},'overprecision'],
 ['AMOUNT',undefined,undefined,{fee:'-1'},'negative fee'],
 ['AMOUNT',undefined,undefined,{swap:'9'.repeat(78)},'uint overflow']
])test('withhold totals for '+what,()=>{
  const result=run(rows,files,changes);assert.equal(result.reason,code);assert.equal(result.values,null)
  assert.equal(countReport(result).matchedEvents,null)
})
for(const chain of [10,42161,8453])test('exact micro-USDC on '+chain,()=>{
  const r=receipt('0',1n,chain)
  const x=run([line(r)],[r],{gross:'0.000003',fee:'0.000001',swap:'0.000002'})
  assert.equal(x.values.paid,'0.000001');assert.equal(x.values.delta,'0.000001')
})
test('amounts above Number precision stay exact',()=>{
  const r=receipt('8',9007199254740993n)
  assert.equal(run([line(r)],[r]).values.paid,'9007199254.740993')
})
test('more transferred than expected remains negative',()=>{
  const r=run(undefined,undefined,{gross:'9900',swap:'9900'})
  assert.equal(r.values.delta,'-82');assert.equal(r.reason,'EXCESS_TRANSFER')
})
test('opposite differences can cancel without clearing the case',()=>{
  const r=run(undefined,undefined,{gross:'9982'})
  assert.equal(r.values.delta,'0');assert.equal(r.reason,'TRACE_PAYOUT');assert.equal(countReport(r).mayPay,false)
})
test('the count export omits identifying values and money',()=>{
  const r=countReport(run());assert.equal(r.source,'LOCAL_INPUT')
  for(const key of [one.hash,one.recipient,one.sender,terms.orderId,terms.fee,one.quantity])assert.ok(!j(r).includes(key))
})
test('simulation is labelled and read-only',()=>{
  for(const n of [0,1,2,3]){
    const r=countReport(samplePayout(n));assert.equal(r.source,'SIMULATED');assert.equal(r.mayPay,false)
  }
  assert.equal(samplePayout(3).values,null)
})
test('stale input cannot replace the latest result after a file finishes',async()=>{
  let valid=true
  const delayed={size:1024,text:async()=>{valid=false;return j(one)}}
  assert.equal(await readPayoutFiles(terms,file(csv(line(one))),[delayed],()=>valid),null)
})
test('a stale error is discarded after reset',async()=>{
  let ok=true
  const f={size:1,text:async()=>{ok=false;throw Error('old')}}
  assert.equal(await readPayoutFiles(terms,f,[file(j(one))],()=>ok),null)
})
test('file size checked before any read',async()=>{
  let reads=0
  const f={size:16385,text:async()=>{reads++;return j(one)}}
  assert.equal((await readPayoutFiles(terms,file(csv(line(one))),[f],()=>true)).reason,'FILE')
  assert.equal(reads,0)
})
test('valid CRLF and BOM survive a local review',async()=>{
  const r=await readPayoutFiles(terms,file('\uFEFF'+csv(line(one)).replaceAll('\n','\r\n')+'\r\n'),[file(j(one))],()=>true)
  assert.equal(r.values.delta,'18')
})
test('duplicate key in transfer JSON cannot be counted',()=>{
  assert.equal(reviewPayout(terms,csv(line(one)),['{"version":1,'+j(one).slice(1)]).values,null)
})
test('safe identity across 100 synthetic values and fees',()=>{
  for(let n=1n;n<=100n;n++){
    const rec=receipt('1',n)
    const v=run([line(rec)],[rec],{gross:'110',fee:String(n%3n),swap:String(5n+n)}).values
    const micro=s=>{const [w,d='']=s.replace('-','').split('.');return BigInt(w+d.padEnd(6,'0'))*(s.startsWith('-')?-1n:1n)}
    assert.equal(micro(v.delta),micro(v.swapDelta)+micro(v.residual))
  }
})

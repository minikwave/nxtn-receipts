import assert from 'node:assert/strict'
import test from 'node:test'
import {reviewPayout,readPayoutFiles,countReport} from '../src/lib/v2/payout.ts'
import {readExecutionRecord,linkExecution,recordTemplate,maxRecordBytes} from '../src/lib/v2/execution.ts'
import {networks} from '../src/lib/v2/receipt-check.ts'
import {one,terms,csv,line,address} from './payout-fixture.mjs'
// Synthetic quote and fill records for local parser tests only. They describe no real order.
const j=JSON.stringify
const base=networks.find(n=>n.id===8453).token.address
const weth='0x4200000000000000000000000000000000000006'
const common={version:1,kind:'NEXTON_EXECUTION_RECORD',orderId:'TEST-1',chainId:8453,inputContract:weth,inputDecimals:18,
  inputUnits:'3000000000000000000',outputContract:base,outputDecimals:6}
const quote=(c={})=>({...common,type:'QUOTE',grossOutputUnits:'10000000000',feeUnits:'5000000',feeMode:'OUTPUT_ONCE',
  issuedUTC:'2026-01-01T00:00:00.000Z',expiresUTC:'2026-01-01T00:05:00.000Z',source:'ORDER_SYSTEM',...c})
const fill=(c={})=>({...common,type:'FILL',outputUnits:'9988000000',outputBasis:'GROSS',partial:false,
  filledUTC:'2026-01-01T00:02:00.000Z',source:'VENUE_EXPORT',...c})
// The quote and fill follow the documented key order of the blank templates.
const order=(r,keys)=>j(Object.fromEntries(keys.map(k=>[k,r[k]])))
const qKeys=Object.keys(JSON.parse(recordTemplate('QUOTE'))),fKeys=Object.keys(JSON.parse(recordTemplate('FILL')))
const pair=(q=quote(),f=fill())=>[order(q,qKeys),order(f,fKeys)]
const blank={orderId:'TEST-1',gross:'',fee:'',swap:''}
const run=(records=pair(),entered=blank)=>reviewPayout(entered,csv(line(one)),[j(one)],records)
const file=raw=>({size:raw.length,text:async()=>raw})

test('quote and fill records supply the terms and give the typed result',()=>{
  const r=run()
  assert.deepEqual(r.values,{promised:'9995',paid:'9977',net:'9983',delta:'18',swapDelta:'12',residual:'6',finding:'TRACE_PAYOUT'})
  assert.equal(r.termsInput,'RECORDS')
  assert.deepEqual(r.values,reviewPayout(terms,csv(line(one)),[j(one)]).values)
  assert.equal(reviewPayout(terms,csv(line(one)),[j(one)]).termsInput,'MANUAL')
})
test('typed amounts must agree with the records, in any notation of the same micro units',()=>{
  assert.equal(run(pair(),{...terms,gross:'10000.000000'}).values.delta,'18')
  const r=run(pair(),{...terms,swap:'9989'})
  assert.equal(r.reason,'TERMS_MISMATCH');assert.equal(r.values,null);assert.equal(r.termsInput,'RECORDS')
})
for(const [code,records,what] of [
  ['RECORD_ORDER',pair(quote({orderId:'OTHER'})),'quote of another order'],
  ['RECORD_ORDER',pair(quote(),fill({orderId:'OTHER'})),'fill of another order'],
  ['RECORD_NETWORK',pair(quote({chainId:56}),fill({chainId:56})),'a BSC quote and fill against a Base USDC payout'],
  ['RECORD_NETWORK',pair(quote({outputContract:address('1')}),fill({outputContract:address('1')})),'a bridged or other output token'],
  ['RECORD_UNITS',pair(quote({outputDecimals:18}),fill({outputDecimals:18})),'18-decimal output units'],
  ['RECORD_UNITS',pair(quote(),fill({inputDecimals:6})),'input decimals that disagree'],
  ['RECORD_UNITS',pair(quote(),fill({inputContract:address('2')})),'another input asset'],
  ['EXPIRED',pair(quote(),fill({filledUTC:'2026-01-01T00:05:00.001Z'})),'a fill after expiry'],
  ['EXPIRED',pair(quote(),fill({filledUTC:'2025-12-31T23:59:59.999Z'})),'a fill before the quote'],
  ['EXPIRED',pair(quote({expiresUTC:'2026-01-01T00:00:00.000Z'})),'a quote that expires when issued'],
  ['PARTIAL',pair(quote(),fill({partial:true})),'a partial flag'],
  ['PARTIAL',pair(quote(),fill({inputUnits:'2999999999999999999'})),'one wei less input'],
  ['RECORD_INPUT',pair(quote(),fill({inputUnits:'3000000000000000001'})),'more input than quoted'],
  ['FEE_MODE',pair(quote({feeMode:'INPUT'})),'a fee taken from the input asset'],
  ['FEE_MODE',pair(quote({feeMode:'SEPARATE'})),'a fee paid separately'],
  ['FEE_MODE',pair(quote({feeMode:'NONE'})),'no fee mode with a fee amount'],
  ['FEE_TWICE',pair(quote(),fill({outputBasis:'NET'})),'a fill already net of the fee'],
  ['RECORD',[pair()[0],pair()[0]],'two quotes'],
  ['RECORD',[pair()[0]].concat(pair()[1]).slice(0,1),'one file'],
  ['RECORD',[j({...JSON.parse(pair()[0]),extra:'1'}),pair()[1]],'an unknown key'],
  ['RECORD',['{"version":1,'+pair()[0].slice(1),pair()[1]],'a repeated key'],
  ['RECORD',[pair()[0].replace('ORDER_SYSTEM','ORDER\\u005fSYSTEM'),pair()[1]],'an escape'],
  ['RECORD',[order(quote({feeUnits:'5e6'}),qKeys),pair()[1]],'scientific notation'],
  ['RECORD',[order(quote({feeUnits:5000000}),qKeys),pair()[1]],'a number where a string is required'],
  ['RECORD',[order(quote({issuedUTC:'2026-01-01 00:00:00'}),qKeys),pair()[1]],'a time without zone'],
  ['RECORD',[order(quote({source:'x'.repeat(33)}),qKeys),pair()[1]],'an overlong source label'],
  ['RECORD',[pair()[0],order(fill({partial:'false'}),fKeys)],'a partial flag as text'],
])test('withhold totals for '+what,()=>{
  const r=run(records);assert.equal(r.reason,code);assert.equal(r.values,null)
  assert.equal(countReport(r).matchedEvents,null);assert.equal(countReport(r).mayPay,false)
})
test('a fee of zero needs neither an output fee nor a gross fill basis',()=>{
  const r=run(pair(quote({feeMode:'NONE',feeUnits:'0'}),fill({outputBasis:'NET'})))
  assert.equal(r.values.promised,'10000');assert.equal(r.values.net,'9988');assert.equal(r.values.residual,'11')
})
test('a fill exactly at expiry is inside the window, to the microsecond',()=>{
  assert.equal(run(pair(quote(),fill({filledUTC:'2026-01-01T00:05:00.000000Z'}))).reason,'TRACE_PAYOUT')
  assert.equal(run(pair(quote({expiresUTC:'2026-01-01T00:02:00.000001Z'}),fill({filledUTC:'2026-01-01T00:02:00.000002Z'}))).reason,'EXPIRED')
})
test('the order of the two files does not matter and checksum case is accepted',()=>{
  const [q,f]=pair(quote({outputContract:base.toUpperCase().replace('0X','0x')}))
  assert.equal(run([f,q]).values.delta,'18')
})
test('records are read before the CSV ledger is trusted with them: other orders in PRIOR do not leak in',()=>{
  const r=reviewPayout(blank,csv(line(one)),[j(one)],pair(quote({orderId:'OLD'}),fill({orderId:'OLD'})))
  assert.equal(r.reason,'RECORD_ORDER')
})
test('the count export names the terms source but no amount, address, order or time',()=>{
  const report=countReport(run())
  assert.equal(report.terms,'RECORDS');assert.equal(report.authenticated,false);assert.equal(report.settlement,false)
  for(const value of ['TEST-1','10000000000','9988000000',weth,base,'2026-01-01','ORDER_SYSTEM'])assert.ok(!j(report).includes(value))
})
test('record files are size-checked before any read and must come as one quote and one fill',async()=>{
  let reads=0
  const big={size:maxRecordBytes+1,text:async()=>{reads++;return pair()[0]}}
  const r=await readPayoutFiles(blank,file(csv(line(one))),[file(j(one))],()=>true,[big,file(pair()[1])])
  assert.equal(r.reason,'RECORD');assert.equal(reads,0);assert.equal(r.termsInput,'RECORDS')
  assert.equal((await readPayoutFiles(blank,file(csv(line(one))),[file(j(one))],()=>true,[file(pair()[0])])).reason,'RECORD')
  const ok=await readPayoutFiles(blank,file(csv(line(one))),[file(j(one))],()=>true,pair().map(file))
  assert.equal(ok.values.delta,'18')
})
test('a stale record read cannot replace the latest result',async()=>{
  let valid=true
  const late={size:100,text:async()=>{valid=false;return pair()[1]}}
  assert.equal(await readPayoutFiles(blank,file(csv(line(one))),[file(j(one))],()=>valid,[file(pair()[0]),late]),null)
})
test('templates parse once filled and keep the documented keys',()=>{
  for(const type of ['QUOTE','FILL']){
    const t=JSON.parse(recordTemplate(type))
    assert.deepEqual(Object.keys(t).sort(),Object.keys(type==='QUOTE'?quote():fill()).sort())
    assert.equal(t.outputContract,base)
  }
  assert.throws(()=>readExecutionRecord(recordTemplate('QUOTE')),/RECORD/)
  assert.deepEqual(linkExecution(pair(),{orderId:'TEST-1',chainId:8453}),{gross:'10000',fee:'5',swap:'9988'})
  assert.throws(()=>linkExecution(pair(),{orderId:'TEST-1',chainId:84532}),/RECORD_NETWORK/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import {reviewPayout,readPayoutFiles,samplePayout,countReport} from '../src/lib/v2/payout.ts'
import {recordTemplate} from '../src/lib/v2/execution.ts'
import {networks} from '../src/lib/v2/receipt-check.ts'
import {newRegister,writeRegister} from '../src/lib/v2/claims.ts'
import {one,second,terms,receipt,csv,line,digest,address} from './payout-fixture.mjs'

// Synthetic payout rows and transfers from the payout fixture. Row 1 of every CSV is the header.
const j=JSON.stringify
const run=(rows=[line(one)],files=[one],changes={},records=[],claims=null)=>
  reviewPayout({...terms,...changes},csv(...rows),files.map(r=>j(r)),records,claims)
const pick=r=>r.where.map(w=>[w.reason,w.rows,w.files])
const file=raw=>({size:raw.length,text:async()=>raw})
const other=receipt('19',6000000n,8453,digest('b'))

for(const [what,code,rows,files,where] of [
  ['a malformed second row','LEDGER',[line(one),'not a row'],[one],[['LEDGER',[3],[]]]],
  ['a malformed sender column','SENDER',[line(one).replace(one.sender,'0x0')],[one],[['SENDER',[2],[]]]],
  ['a CHECK row of another order','ORDER_ID',[line(one),line(second,'CHECK','DIFFERENT')],[one,second],[['ORDER_ID',[3],[]]]],
  ['a PRIOR row of this order','PRIOR',[line(one),line(second,'PRIOR')],[one],[['PRIOR',[3],[]]]],
  ['a wrong token contract','CONTRACT',[line({...one,contract:address('1')})],[one],[['CONTRACT',[2],[]]]],
  ['a testnet payout','ASSET',[line(receipt('1',1n,84532))],[one],[['ASSET',[2],[]]]],
  ['two chains in one order','MIXED',[line(one),line(receipt('99',1n,10))],[one],[['MIXED',[2,3],[]]]],
  ['one transfer on two rows','REUSED',[line(one),line(one)],[one],[['REUSED',[2,3],[1]]]],
  ['a previous credit of the same event','PRIOR',[line(one),line(one,'PRIOR','OLD')],[one],[['PRIOR',[2,3],[1]]]],
  ['a previous credit at another position','PRIOR',[line(one),line(second,'PRIOR','OLD')],[one],[['PRIOR',[2,3],[1]]]],
  ['a transfer no row lists','UNPAIRED',[line(one)],[one,second],[['UNPAIRED',[],[2]]]],
  ['a row without its file','MISSING',[line(one),line(other)],[one],[['MISSING',[3],[]]]],
  ['a row at another log position','POSITION',[line(one),line(second)],[one],[['POSITION',[3],[1]]]],
  ['a file from another sender','SENDER',[line(one)],[{...one,sender:address('1')}],[['SENDER',[2],[1]]]],
  ['a file to another recipient','RECIPIENT',[line(one)],[{...one,recipient:address('1')}],[['RECIPIENT',[2],[1]]]],
  ['a file with another amount','QUANTITY',[line(one)],[receipt('12',1n)],[['QUANTITY',[2],[1]]]],
  ['two blocks for one transaction','CONFLICT',[line(one),line(second)],[one,{...second,block:'501'}],[['CONFLICT',[2,3],[1,2]]]],
  ['a file that is not a receipt','FILE',[line(one)],[{...one,unexpected:1}],[['FILE',[],[1]]]]
])test('points '+code+' at its rows and files for '+what,()=>{
  const r=run(rows,files)
  assert.equal(r.reason,code);assert.equal(r.values,null)
  assert.deepEqual(pick(r),where)
})

test('the header row is row 1',()=>{
  const r=reviewPayout(terms,'order_id,wrong\n'+line(one),[j(one)])
  assert.equal(r.reason,'LEDGER');assert.deepEqual(pick(r),[['LEDGER',[1],[]]])
})
test('two amounts for one event list both files and the amount row',()=>{
  const r=run([line(one)],[one,receipt('12',9978000000n)])
  assert.equal(r.reason,'CONFLICT')
  assert.deepEqual(pick(r),[['CONFLICT',[2],[1,2]],['QUANTITY',[2],[2]]])
})
test('every reason at the stopping stage is listed, and the first one stays the result',()=>{
  const a=run([line(one)],[receipt('12',1n),second])
  assert.equal(a.reason,'UNPAIRED');assert.deepEqual(pick(a),[['UNPAIRED',[],[2]],['QUANTITY',[2],[1]]])
  const b=run([line(one),line(other)],[receipt('12',1n)])
  assert.equal(b.reason,'QUANTITY');assert.deepEqual(pick(b),[['QUANTITY',[2],[1]],['MISSING',[3],[]]])
})
test('a repeated file is located without holding the totals',()=>{
  const r=run(undefined,[one,one])
  assert.equal(r.reason,'REPEATED');assert.equal(r.values.paid,'9977')
  assert.deepEqual(pick(r),[['REPEATED',[2],[1,2]]])
})
test('a clean review points at nothing',()=>{
  const r=run();assert.equal(r.reason,'TRACE_PAYOUT');assert.deepEqual(r.where,[])
})

// Quote and fill templates filled with synthetic values, as in the execution tests.
const base=networks.find(n=>n.id===8453).token.address
const common={version:1,kind:'NEXTON_EXECUTION_RECORD',orderId:'TEST-1',chainId:8453,
  inputContract:'0x4200000000000000000000000000000000000006',inputDecimals:18,inputUnits:'3000000000000000000',outputContract:base,outputDecimals:6}
const keys=type=>Object.keys(JSON.parse(recordTemplate(type)))
const order=(r,k)=>j(Object.fromEntries(k.map(x=>[x,r[x]])))
const records=[order({...common,type:'QUOTE',grossOutputUnits:'10000000000',feeUnits:'5000000',feeMode:'OUTPUT_ONCE',
  issuedUTC:'2026-01-01T00:00:00.000Z',expiresUTC:'2026-01-01T00:05:00.000Z',source:'ORDER_SYSTEM'},keys('QUOTE')),
  order({...common,type:'FILL',outputUnits:'9988000000',outputBasis:'GROSS',partial:false,filledUTC:'2026-01-01T00:02:00.000Z',
  source:'VENUE_EXPORT'},keys('FILL'))]
const typed=t=>run(undefined,undefined,{gross:'',fee:'',swap:'',...t},records)
test('typed amounts that differ from the records are named, in field order',()=>{
  const r=typed({fee:'6',swap:'9989'})
  assert.equal(r.reason,'TERMS_MISMATCH');assert.deepEqual(r.where,[{reason:'TERMS_MISMATCH',rows:[],files:[],fields:['fee','swap']}])
  assert.equal(typed({gross:'bad',fee:'6'}).reason,'AMOUNT')
  const first=typed({gross:'10001',fee:'bad'})
  assert.equal(first.reason,'TERMS_MISMATCH');assert.deepEqual(first.where[0].fields,['gross'])
  assert.deepEqual(typed({gross:'10000.000000'}).where,[])
})

const empty=writeRegister(newRegister('5e'.repeat(16)))
test('a transfer listed by another order points at this order\'s row',()=>{
  const a=run(undefined,undefined,{},[],{organization:'TEAM-A',registers:[empty]})
  const b=reviewPayout({...terms,orderId:'TEST-2'},csv(line(second,'CHECK','TEST-2'),line(one,'CHECK','TEST-2')),[j(second),j(one)],[],
    {organization:'TEAM-A',registers:[a.claims.register]})
  assert.equal(b.reason,'CLAIMED');assert.deepEqual(pick(b),[['CLAIMED',[3],[]]])
  assert.ok(!j(b.claims).includes(one.hash))
})

test('missing history or unverified copy completeness stays visible on every result',()=>{
  assert.deepEqual(run().warnings,['NO_PRIOR','NO_REGISTER'])
  const older=receipt('7',1n,8453,digest('e'))
  const full=run([line(one),line(older,'PRIOR','OLD')],[one],{},[],{organization:'TEAM-A',registers:[empty]})
  assert.equal(full.reason,'TRACE_PAYOUT');assert.deepEqual(full.warnings,['REGISTER_SCOPE'])
  assert.deepEqual(run([line(one),line(older,'PRIOR','OLD')]).warnings,['NO_REGISTER'])
  const held=run(undefined,[receipt('12',1n)])
  assert.equal(held.reason,'QUANTITY');assert.deepEqual(held.warnings,['NO_PRIOR','NO_REGISTER'])
  // Before the CSV is read the PRIOR rows are unknown, so only the register warning remains.
  assert.deepEqual(run(undefined,undefined,{orderId:'bad id'}).warnings,['NO_REGISTER'])
})
test('early holds from the file picker keep the register warning',async()=>{
  const r=await readPayoutFiles(terms,file(csv(line(one))),[file(j(one))],()=>true,[file('{}')])
  assert.equal(r.reason,'RECORD');assert.deepEqual(r.warnings,['NO_REGISTER'])
  const s=await readPayoutFiles(terms,file(csv(line(one))),[file(j(one))],()=>true,[],{organization:'TEAM-A',registers:[file(empty)]})
  assert.deepEqual(s.warnings,['NO_PRIOR','REGISTER_SCOPE'])
})

test('saved counts keep per-reason totals and never the rows, files or fields',()=>{
  const r=run([line(one),line(receipt('99',1n,10))])
  const c=countReport(r)
  assert.equal(c.version,2);assert.equal('where' in c,false)
  assert.deepEqual(c.whereCounts,[{reason:'MIXED',rows:2,files:0,fields:0}])
  assert.deepEqual(c.warnings,['NO_PRIOR','NO_REGISTER'])
  const t=countReport(typed({fee:'6',swap:'9989'}))
  assert.deepEqual(t.whereCounts,[{reason:'TERMS_MISMATCH',rows:0,files:0,fields:2}])
  assert.ok(!j(t).includes('"fee"')&&!j(t).includes('swap'))
})
test('samples show where the simulated evidence sits',()=>{
  assert.deepEqual(samplePayout(0).where,[]);assert.deepEqual(samplePayout(1).where,[])
  assert.deepEqual(pick(samplePayout(2)),[['REPEATED',[2],[1,2]]])
  assert.deepEqual(pick(samplePayout(3)),[['CONFLICT',[2],[1,2]]])
  for(const n of [0,1,2,3])assert.deepEqual(samplePayout(n).warnings,[])
})
test('no result is ever payable',()=>{
  const results=[run(),run(undefined,[one,one]),run([line(one)],[receipt('12',1n)]),typed({}),typed({fee:'6'}),
    run(undefined,undefined,{gross:'9982'}),run(undefined,undefined,{gross:'9900',swap:'9900'}),
    ...[0,1,2,3].map(samplePayout)]
  for(const r of results){
    const c=countReport(r)
    assert.equal(c.mayPay,false);assert.equal(c.settlement,false);assert.equal(c.authenticated,false)
    assert.equal(c.review,'HUMAN_REQUIRED')
    assert.ok(!/PAYABLE|APPROVED|CLEARED|PAID_OUT/.test(j(r)+j(c)))
  }
})

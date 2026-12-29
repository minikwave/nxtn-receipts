import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {reviewPayout,readPayoutFiles,countReport} from '../src/lib/v2/payout.ts'
import {newRegister,writeRegister,readRegister,mergeRegisters,checkClaims,releaseOrder,registerSummary,registerCapacity,
  eventPrint,orderPrint,claimLimits} from '../src/lib/v2/claims.ts'
import {sha256Hex} from '../src/lib/v2/sha256.ts'
import {one,second,terms,receipt,csv,line} from './payout-fixture.mjs'

// Synthetic orders and transfers from the payout fixture. Nothing here is a customer record.
const j=JSON.stringify
const ID='5e'.repeat(16)
const empty=writeRegister(newRegister(ID))
function review({order='TEST-1',organization='TEAM-A',registers=[empty],rows,files=[one]}={}){
  return reviewPayout({...terms,orderId:order},csv(...(rows??[line(one,'CHECK',order)])),files.map(r=>j(r)),[],
    {organization,registers})
}
const other=(registers,extra={})=>review({order:'TEST-2',registers,...extra})
const file=raw=>({size:raw.length,text:async()=>raw})
const release=(text,organization='TEAM-A',order='TEST-1')=>writeRegister(releaseOrder(readRegister(text),organization,order).next)
const code=fn=>{try{fn();return 'NONE'}catch(e){return e.message}}

test('sha256 matches node:crypto across block boundaries and UTF-8',()=>{
  for(let n=0;n<200;n++){
    const s='n'.repeat(n)
    assert.equal(sha256Hex(s),createHash('sha256').update(s).digest('hex'))
  }
  assert.equal(sha256Hex('지급 검토'),createHash('sha256').update('지급 검토').digest('hex'))
})
test('fingerprints follow the documented recipe',()=>{
  const identity='8453:'+one.hash+':12'
  assert.equal(eventPrint(ID,identity),createHash('sha256').update('NEXTON_EVENT_CLAIMS_V1\nEVENT\n'+ID+'\n'+identity).digest('hex'))
  assert.equal(orderPrint(ID,'TEAM-A','TEST-1'),createHash('sha256').update('NEXTON_EVENT_CLAIMS_V1\nORDER\n'+ID+'\nTEAM-A\nTEST-1').digest('hex'))
  assert.notEqual(orderPrint('6f'.repeat(16),'TEAM-A','TEST-1'),orderPrint(ID,'TEAM-A','TEST-1'))
})
test('a first review records the order and keeps its result',()=>{
  const r=review()
  assert.equal(r.reason,'TRACE_PAYOUT');assert.equal(r.values.paid,'9977')
  assert.deepEqual({state:r.claims.state,events:r.claims.events,recorded:r.claims.recorded,contested:r.claims.contested,stale:r.claims.stale},
    {state:'CLEAR',events:1,recorded:1,contested:0,stale:0})
  assert.deepEqual(registerSummary(readRegister(r.claims.register)),{entries:1,activeClaims:1,contestedEvents:0})
})
test('a retry with the saved register adds nothing and returns the same bytes',()=>{
  const first=review(),again=review({registers:[first.claims.register]})
  assert.equal(again.claims.state,'RETRY');assert.equal(again.claims.recorded,0)
  assert.equal(again.claims.register,first.claims.register)
  assert.equal(again.reason,'TRACE_PAYOUT');assert.deepEqual(again.values,first.values)
})
test('two reviewers of the same order at the same time save identical copies',()=>{
  const a=review(),b=review()
  assert.equal(a.claims.register,b.claims.register)
  assert.equal(writeRegister(mergeRegisters([a.claims.register,b.claims.register])),a.claims.register)
  assert.equal(review({registers:[a.claims.register,b.claims.register]}).claims.state,'RETRY')
})
test('a second order listing the same event is held, and so is the first one',()=>{
  const a=review()
  const b=other([a.claims.register])
  assert.equal(b.reason,'CLAIMED');assert.equal(b.values,null)
  assert.equal(b.claims.state,'CONTESTED');assert.equal(b.claims.recorded,1)
  assert.deepEqual(b.claims.others,[a.claims.order])
  const again=review({registers:[b.claims.register]})
  assert.equal(again.reason,'CLAIMED');assert.equal(again.claims.recorded,0);assert.deepEqual(again.claims.others,[b.claims.order])
  const counts=countReport(b)
  assert.equal(counts.matchedEvents,null);assert.equal(counts.mayPay,false)
  assert.deepEqual(counts.claims,{state:'CONTESTED',events:1,recorded:1,contested:1,stale:0})
})
test('orders reviewed at the same time are both held once their copies are merged',()=>{
  // Each copy started empty, so each review passed on its own. The merged register holds both.
  const a=review(),b=other([empty])
  assert.equal(a.claims.state,'CLEAR');assert.equal(b.claims.state,'CLEAR')
  const merged=[a.claims.register,b.claims.register]
  assert.equal(registerSummary(mergeRegisters(merged)).contestedEvents,1)
  for(const r of [review({registers:merged}),other(merged)]){
    assert.equal(r.reason,'CLAIMED');assert.equal(r.values,null);assert.equal(r.claims.recorded,0)
  }
})
test('cancelling releases the claim and resuming opens a new round that is checked again',()=>{
  const a=review()
  const freed=release(a.claims.register)
  const b=other([freed])
  assert.equal(b.reason,'TRACE_PAYOUT');assert.equal(b.claims.state,'CLEAR')
  const resumed=review({registers:[b.claims.register]})
  assert.equal(resumed.reason,'CLAIMED');assert.equal(resumed.claims.recorded,1)
  const own=readRegister(resumed.claims.register).entries.filter(e=>e.order===resumed.claims.order).map(e=>e.type+e.round)
  assert.deepEqual(own,['CLAIM1','RELEASE1','CLAIM2'])
  assert.equal(other([resumed.claims.register]).reason,'CLAIMED')
})
test('cancel and resume with no other order passes again',()=>{
  const a=review(),resumed=review({registers:[release(a.claims.register)]})
  assert.equal(resumed.reason,'TRACE_PAYOUT');assert.equal(resumed.claims.state,'CLEAR')
  assert.equal(releaseOrder(readRegister(empty),'TEAM-A','TEST-1').released,0)
})
test('equal order IDs from different organizations stay apart',()=>{
  const a=review({organization:'TEAM-A'})
  const unrelated=review({organization:'TEAM-B',registers:[a.claims.register],rows:[line(second)],files:[second]})
  assert.equal(unrelated.claims.state,'CLEAR');assert.equal(unrelated.reason,'TRACE_PAYOUT')
  assert.notEqual(unrelated.claims.order,a.claims.order)
  const same=review({organization:'TEAM-B',registers:[a.claims.register]})
  assert.equal(same.reason,'CLAIMED');assert.equal(same.claims.state,'CONTESTED')
})
test('dropping a listed transfer needs an explicit cancellation first',()=>{
  const both=review({rows:[line(one),line(second)],files:[second,one]})
  assert.equal(both.reason,'REVIEW_TERMS');assert.equal(both.claims.recorded,2)
  const fewer=review({registers:[both.claims.register]})
  assert.equal(fewer.reason,'CLAIM_CHANGED');assert.equal(fewer.claims.state,'CHANGED');assert.equal(fewer.claims.stale,1)
  assert.equal(fewer.values,null)
  const restart=review({registers:[release(both.claims.register)]})
  assert.equal(restart.reason,'TRACE_PAYOUT');assert.equal(restart.claims.state,'CLEAR')
})
test('a later split adds only the new transfer',()=>{
  const first=review()
  const split=review({registers:[first.claims.register],rows:[line(one),line(second)],files:[one,second]})
  assert.equal(split.reason,'REVIEW_TERMS');assert.equal(split.claims.state,'CLEAR')
  assert.equal(split.claims.recorded,1);assert.equal(split.claims.stale,0)
})
test('claims are recorded when the review stops for another reason',()=>{
  const conflict=review({files:[one,receipt('12',9978000000n)]})
  assert.equal(conflict.reason,'CONFLICT');assert.equal(conflict.claims.recorded,1)
  assert.equal(other([conflict.claims.register]).reason,'CLAIMED')
})
test('one event listed twice in one order is one claim',()=>{
  const r=review({rows:[line(one),line(one)]})
  assert.equal(r.reason,'REUSED');assert.equal(r.claims.events,1);assert.equal(r.claims.recorded,1)
})
test('the register and the counts hold no order, organization, hash, address or amount',()=>{
  const r=review()
  const text=r.claims.register,parsed=JSON.parse(text)
  assert.deepEqual(Object.keys(parsed),['version','kind','register','mayPay','entries'])
  assert.equal(parsed.mayPay,false)
  for(const e of parsed.entries){
    assert.deepEqual(Object.keys(e),['type','event','order','round'])
    assert.match(e.event,/^[0-9a-f]{64}$/);assert.match(e.order,/^[0-9a-f]{64}$/)
  }
  for(const s of ['TEST-1','TEAM-A',one.hash.slice(2,30),one.recipient.slice(2,30),one.sender.slice(2,30),'quantity','units'])
    assert.equal(text.includes(s),false,s)
  const counts=j(countReport(r))
  for(const s of [r.claims.order,parsed.register,'TEST-1','TEAM-A'])assert.equal(counts.includes(s),false,s)
})
test('only the exact saved text is accepted as a register',()=>{
  const saved=review().claims.register
  assert.equal(readRegister(saved.replaceAll('\n','\r\n')).entries.length,1)
  assert.equal(readRegister(saved.trimEnd()).entries.length,1)
  const x=JSON.parse(saved),entry=x.entries[0]
  const cases={
    spacing:saved.replace('"version":1','"version": 1'),
    key:saved.replace('"mayPay":false,','"mayPay":false,"note":"x",'),
    mayPay:saved.replace('"mayPay":false','"mayPay":true'),
    kind:saved.replace('NEXTON_EVENT_CLAIMS','NEXTON_EVENT_CLAIM'),
    version:saved.replace('"version":1','"version":2'),
    upper:saved.replace(entry.event,entry.event.toUpperCase()),
    round:saved.replace('"round":1','"round":0'),
    escape:saved.replace('"CLAIM"','"\\u0043LAIM"'),
    repeat:writeRegister({...newRegister(ID),entries:[entry,entry]}),
    gap:writeRegister({...newRegister(ID),entries:[{...entry,round:2}]}),
    unreleased:writeRegister({...newRegister(ID),entries:[entry,{...entry,round:2}]}),
    orphan:writeRegister({...newRegister(ID),entries:[{...entry,type:'RELEASE'}]}),
    empty:'',
    large:' '.repeat(claimLimits.bytes+1)
  }
  for(const [name,text] of Object.entries(cases))assert.equal(code(()=>readRegister(text)),'REGISTER',name)
  assert.equal(review({registers:[cases.spacing]}).reason,'REGISTER')
})
test('copies of different registers are not merged',()=>{
  const a=review(),b=review({registers:[writeRegister(newRegister('6f'.repeat(16)))]})
  assert.equal(code(()=>mergeRegisters([a.claims.register,b.claims.register])),'REGISTER_MISMATCH')
  assert.equal(review({registers:[a.claims.register,b.claims.register]}).reason,'REGISTER_MISMATCH')
  assert.equal(code(()=>mergeRegisters(Array(claimLimits.files+1).fill(empty))),'REGISTER')
  assert.equal(code(()=>mergeRegisters([])),'REGISTER')
})
test('the organization ID is checked like an order ID',()=>{
  for(const organization of ['','TEAM A','-TEAM','T'.repeat(49),'팀'])assert.equal(review({organization}).reason,'ORG',organization)
  assert.equal(review({organization:'T'.repeat(48)}).claims.state,'CLEAR')
})
test('a full register refuses new claims',()=>{
  const entries=Array.from({length:claimLimits.claims},(_,i)=>({type:'CLAIM',event:sha256Hex('e'+i),order:'0'.repeat(64),round:1}))
  const full=writeRegister({...newRegister(ID),entries})
  assert.equal(readRegister(full).entries.length,claimLimits.claims)
  const r=review({registers:[full]})
  assert.equal(r.reason,'REGISTER_FULL');assert.equal(r.claims,null)
})
test('a legacy register with 10,000 active claims can release every claim and reimport its history',()=>{
  const identities=Array.from({length:claimLimits.claims},(_,i)=>'synthetic-event-'+i)
  const full=checkClaims(newRegister(ID),'TEAM-A','TEST-1',identities).next
  const before=writeRegister(full)
  assert.equal(full.entries.length,10_000)
  assert.ok(before.length<=2_000_000)
  const retry=checkClaims(readRegister(before),'TEAM-A','TEST-1',identities)
  assert.equal(retry.recorded,0)
  assert.equal(writeRegister(retry.next),before)
  const released=releaseOrder(readRegister(before),'TEAM-A','TEST-1')
  assert.equal(released.released,10_000)
  assert.deepEqual(registerCapacity(released.next),{claims:10_000,events:20_000,releases:10_000})
  const saved=writeRegister(released.next)
  assert.ok(saved.length>2_000_000&&saved.length<=claimLimits.bytes)
  const imported=readRegister(saved)
  assert.deepEqual(registerSummary(imported),{entries:20_000,activeClaims:0,contestedEvents:0})
  assert.equal(writeRegister(mergeRegisters([before,saved])),saved)
  assert.equal(releaseOrder(imported,'TEAM-A','TEST-1').released,0)
  assert.equal(code(()=>checkClaims(imported,'TEAM-A','TEST-1',[identities[0]])),'REGISTER_FULL')
  assert.equal(writeRegister(full),before)
})
test('release capacity preserves active competing claims and earlier rounds',()=>{
  const event='synthetic-contested-event',mine=orderPrint(ID,'TEAM-A','TEST-1')
  let r=checkClaims(newRegister(ID),'TEAM-A','TEST-1',[event]).next
  r=releaseOrder(r,'TEAM-A','TEST-1').next
  r=checkClaims(r,'TEAM-A','TEST-1',[event]).next
  r=checkClaims(r,'TEAM-A','TEST-2',[event]).next
  r=checkClaims(r,'TEAM-A','FILLER',Array.from({length:claimLimits.claims-3},(_,i)=>'other-event-'+i)).next
  assert.equal(registerCapacity(r).claims,claimLimits.claims)
  assert.equal(registerSummary(r).contestedEvents,1)
  const before=writeRegister(r),freed=releaseOrder(r,'TEAM-A','TEST-1')
  assert.equal(freed.released,1)
  const merged=mergeRegisters([before,writeRegister(freed.next)])
  assert.deepEqual(merged.entries.filter(e=>e.order===mine).map(e=>e.type+e.round),['CLAIM1','RELEASE1','CLAIM2','RELEASE2'])
  assert.equal(registerSummary(merged).contestedEvents,0)
  assert.equal(checkClaims(merged,'TEAM-A','TEST-2',[event]).recorded,0)
  assert.equal(registerSummary(merged).activeClaims,claimLimits.claims-2)
  assert.equal(writeRegister(r),before)
})
test('release headroom cannot be spent on extra claims through an import or merge',()=>{
  const claims=Array.from({length:claimLimits.claims+1},(_,i)=>({type:'CLAIM',event:sha256Hex('capacity-'+i),order:'0'.repeat(64),round:1}))
  const raw=entries=>writeRegister({...newRegister(ID),entries})
  assert.equal(code(()=>readRegister(raw(claims))),'REGISTER')
  assert.equal(code(()=>mergeRegisters([raw(claims.slice(0,-1)),raw(claims.slice(-1))])),'REGISTER_FULL')
})
test('expanded register files use the same size limit in the payout file reader',async()=>{
  const identities=Array.from({length:claimLimits.claims-1},(_,i)=>'released-event-'+i)
  let r=checkClaims(newRegister(ID),'TEAM-A','OLD',identities).next
  r=releaseOrder(r,'TEAM-A','OLD').next
  const text=writeRegister(r)
  assert.ok(text.length>2_000_000&&text.length<=claimLimits.bytes)
  const result=await readPayoutFiles(terms,file(csv(line(one))),[file(j(one))],()=>true,[],
    {organization:'TEAM-A',registers:[file(text)]})
  assert.equal(result.reason,'TRACE_PAYOUT')
  assert.equal(result.claims.capacity.claims,10_000)
  assert.equal(result.claims.capacity.events,19_999)
  assert.equal(readRegister(result.claims.register).entries.length,19_999)
})
test('checkClaims and releaseOrder never change the input register',()=>{
  const reg=readRegister(review().claims.register),before=writeRegister(reg)
  checkClaims(reg,'TEAM-A','TEST-9',['8453:'+one.hash+':12'])
  releaseOrder(reg,'TEAM-A','TEST-1')
  assert.equal(writeRegister(reg),before)
})
test('register files are size checked before reading and stale reads are dropped',async()=>{
  const ledger=file(csv(line(one))),files=[file(j(one))]
  const ok=await readPayoutFiles(terms,ledger,files,()=>true,[],{organization:'TEAM-A',registers:[file(empty)]})
  assert.equal(ok.claims.state,'CLEAR')
  const none=await readPayoutFiles(terms,ledger,files,()=>true,[],{organization:'TEAM-A',registers:[]})
  assert.equal(none.reason,'REGISTER')
  const big=await readPayoutFiles(terms,ledger,files,()=>true,[],{organization:'TEAM-A',registers:[{size:claimLimits.bytes+1,text:async()=>empty}]})
  assert.equal(big.reason,'REGISTER')
  let live=true
  const pending=readPayoutFiles(terms,ledger,files,()=>live,[],{organization:'TEAM-A',registers:[{size:empty.length,text:async()=>{live=false;return empty}}]})
  assert.equal(await pending,null)
  const plain=await readPayoutFiles(terms,ledger,files,()=>true)
  assert.equal(plain.claims,null);assert.equal(countReport(plain).claims,null)
})
test('the review reports how many copies it merged',()=>{
  const a=review(),b=other([empty])
  assert.equal(a.claims.copies,1)
  const merged=review({registers:[a.claims.register,b.claims.register]})
  assert.equal(merged.claims.copies,2);assert.equal(merged.claims.recorded,0)
  assert.equal(merged.claims.register,writeRegister(mergeRegisters([a.claims.register,b.claims.register])))
})

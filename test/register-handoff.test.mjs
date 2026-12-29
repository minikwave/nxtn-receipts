import assert from 'node:assert/strict'
import test from 'node:test'
import {createHash} from 'node:crypto'
import {newRegister,writeRegister,readRegister,checkClaims,releaseOrder,mergeRegisters} from '../src/lib/v2/claims.ts'
import {registerHandoff,writeRegisterHandoff} from '../src/lib/v2/register-handoff.ts'
import {reviewPayout,countReport} from '../src/lib/v2/payout.ts'
import {one,terms,csv,line} from './payout-fixture.mjs'

const empty=writeRegister(newRegister('5e'.repeat(16)))
const event='8453:'+one.hash+':12'
const claim=(source,order)=>writeRegister(checkClaims(readRegister(source),'TEAM-A',order,[event]).next)
const hash=raw=>createHash('sha256').update(raw).digest('hex')
const result=(copies,order='TEST-1')=>reviewPayout({...terms,orderId:order},csv(line(one,'CHECK',order)),[JSON.stringify(one)],[],{organization:'TEAM-A',registers:copies})

test('handoff binds the exact saved output and only the selected input states',()=>{
  const updated=claim(empty,'TEST-1'),note=registerHandoff([empty],updated)
  assert.equal(note.output.canonicalSha256,hash(updated))
  assert.deepEqual(note.inputs,{files:1,distinctStates:1,repeatedStates:0,canonicalSha256:[hash(empty)]})
  assert.deepEqual({claims:note.output.claims,releases:note.output.releases,events:note.output.events},{claims:1,releases:0,events:1})
  assert.equal(note.scope,'SELECTED_COPIES_ONLY');assert.equal(note.completeness,'UNVERIFIED')
})

test('identical selected copies remain one state, not two independent reviewers',()=>{
  const a=claim(empty,'TEST-1'),note=registerHandoff([a,a],a)
  assert.equal(note.inputs.files,2);assert.equal(note.inputs.distinctStates,1);assert.equal(note.inputs.repeatedStates,1)
  assert.equal(note.output.events,1);assert.equal(note.completeness,'UNVERIFIED')
})

test('separate offline claims keep their conflict after handoff',()=>{
  const a=claim(empty,'TEST-1'),b=claim(empty,'TEST-2')
  const merged=writeRegister(mergeRegisters([a,b])),note=registerHandoff([a,b],merged)
  assert.equal(note.inputs.distinctStates,2);assert.equal(note.output.activeClaims,2)
  assert.equal(note.output.contestedEvents,1);assert.equal(note.mayPay,false)
  assert.equal(result([merged]).reason,'CLAIMED')
})

test('input selection order and supported line endings do not change the checkpoint',()=>{
  const a=claim(empty,'TEST-1'),b=claim(empty,'TEST-2'),merged=writeRegister(mergeRegisters([a,b]))
  assert.deepEqual(registerHandoff([a,b],merged),registerHandoff([b.replaceAll('\n','\r\n'),a.trimEnd()],merged))
})

test('cancellation handoff preserves the claim history and records the release',()=>{
  const a=claim(empty,'TEST-1'),released=writeRegister(releaseOrder(readRegister(a),'TEAM-A','TEST-1').next)
  const note=registerHandoff([a],released)
  assert.equal(note.output.claims,1);assert.equal(note.output.releases,1);assert.equal(note.output.events,2)
  assert.equal(note.output.activeClaims,0);assert.notEqual(note.output.canonicalSha256,hash(a))
})

test('an earlier saved state cannot be presented as preserving a selected later copy',()=>{
  const a=claim(empty,'TEST-1')
  assert.throws(()=>registerHandoff([a],empty),{message:'REGISTER_HISTORY'})
  const released=writeRegister(releaseOrder(readRegister(a),'TEAM-A','TEST-1').next)
  assert.throws(()=>registerHandoff([released],a),{message:'REGISTER_HISTORY'})
})

test('the output and all selected inputs must belong to the same register',()=>{
  const other=writeRegister(newRegister('6f'.repeat(16)))
  assert.throws(()=>registerHandoff([empty],other),{message:'REGISTER_MISMATCH'})
  assert.throws(()=>registerHandoff([empty,other],empty),{message:'REGISTER_MISMATCH'})
})

test('the handoff note contains no source identifiers or individual claim fingerprints',()=>{
  const a=claim(empty,'TEST-1'),entry=readRegister(a).entries[0]
  const text=writeRegisterHandoff(registerHandoff([empty],a)),parsed=JSON.parse(text)
  for(const value of ['TEAM-A','TEST-1',one.hash,one.recipient,entry.event,entry.order])assert.equal(text.includes(value),false)
  assert.equal(parsed.authenticated,false);assert.equal(parsed.atomicReservation,false)
  assert.equal(parsed.settlement,false);assert.equal(parsed.mayPay,false);assert.equal(parsed.review,'HUMAN_REQUIRED')
  assert.ok(text.endsWith('\n'))
})

test('a locally clear review still reports selected-copy scope and offers the matching handoff',()=>{
  const r=result([empty])
  assert.equal(r.claims.state,'CLEAR');assert.ok(r.warnings.includes('REGISTER_SCOPE'))
  assert.equal(r.claims.handoff.output.canonicalSha256,hash(r.claims.register))
  const counts=countReport(r),saved=JSON.stringify(counts)
  assert.ok(counts.warnings.includes('REGISTER_SCOPE'));assert.equal(counts.mayPay,false)
  assert.equal(saved.includes(r.claims.handoff.output.canonicalSha256),false)
})

test('a retry and an incomplete receipt review retain the same explicit scope',()=>{
  const a=result([empty]),retry=result([a.claims.register])
  assert.equal(retry.claims.state,'RETRY');assert.ok(retry.warnings.includes('REGISTER_SCOPE'))
  assert.equal(retry.claims.handoff.output.canonicalSha256,a.claims.handoff.output.canonicalSha256)
  const held=reviewPayout(terms,csv(line(one)),['{}'],[],{organization:'TEAM-A',registers:[empty]})
  assert.equal(held.values,null);assert.ok(held.warnings.includes('REGISTER_SCOPE'))
  assert.equal(held.claims.handoff.completeness,'UNVERIFIED')
})

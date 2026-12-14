import test from 'node:test';
import assert from 'node:assert/strict';
import {readBatch,inspectBatch,exampleBatch,BatchError} from '../src/lib/v2/batch.ts';
import {fixtures} from '../src/lib/v2/receipt-fixtures.ts';
import {replayExample} from '../src/lib/v2/receipt-examples.ts';
import {networks} from '../src/lib/v2/receipt-check.ts';
const cases=fixtures.map(f=>({...replayExample(f.order),publicReference:true}));
const base=cases.find(x=>x.chainId===8453);
function live(event=base){
 return {...event,sourceMode:'LIVE_PAIR',sources:networks.find(n=>n.id===event.chainId).urls}
}
const x=live(),other=live(cases.find(e=>e.chainId===10));
const batch=(...rows)=>inspectBatch(rows.map(r=>JSON.stringify(r)));
const shifted={...x,index:'4',eventId:x.chainId+':'+x.hash+':4'};
const fake={...x,hash:'0x'+'a'.repeat(64),publicReference:false,eventId:'8453:0x'+'a'.repeat(64)+':3'};
test('the local demo is reproducible, includes two special events and never attributes users',()=>{
 const a=exampleBatch();
 assert.deepEqual(a.summary,{version:1,scope:'LOCAL_SELECTION_ONLY',source:'NOT_AUTHENTICATED',settlement:'NOT_ASSESSED',usage:'NOT_MEASURED',
 files:5,distinctEventKeys:4,repeatedEventKeys:1,conflictingFiles:0,multiEventFiles:0,exampleFiles:5,testnetFiles:1,excludedFiles:5});
 assert.deepEqual(a.rows.map(r=>r.kind),['TRANSFER','TRANSFER','LOCKUP_OUTFLOW','TRANSFER','ISSUANCE']);
});
test('all 10 public files remain excluded on all networks',()=>{let b=batch(...cases);assert.equal(b.summary.excludedFiles,10);assert.equal(b.summary.testnetFiles,4);assert.equal(b.summary.repeatedEventKeys,0)});
test('same event on a new read does not create another key',()=>{
 const a=batch(x,{...x,observedUTC:'2026-12-15T08:00:00.000Z'},base);
 assert.equal(a.summary.repeatedEventKeys,1);assert.deepEqual(a.rows[1].repeat,[1,3]);assert.equal(a.summary.conflictingFiles,0)
});
test('normalizes equivalent UTC representations',()=>assert.equal(batch(x,{...x,timestamp:x.timestamp.replace('Z','000+00:00')}).summary.conflictingFiles,0))
test('conflict in raw units marks both files',()=>{const other={...x,quantity:'0.018501',units:'18501'};const a=batch(x,other);assert.equal(a.summary.conflictingFiles,2);assert.deepEqual(a.rows[0].conflict,[2])});
test('unequal positions trigger a related note, not a duplicate',()=>{let a=batch(x,shifted);assert.equal(a.summary.multiEventFiles,2);assert.equal(a.summary.repeatedEventKeys,0);assert.equal(a.summary.conflictingFiles,0)});
test('two event positions with conflicting block hashes',()=>{let a=batch(x,{...shifted,blockHash:'0x'+'b'.repeat(64)});assert.equal(a.summary.multiEventFiles,2);assert.equal(a.summary.conflictingFiles,2)});
test('matching hex on different networks is not merged',()=>{const a=batch(fake,{...other,hash:fake.hash,publicReference:false,index:'3',eventId:'10:'+fake.hash+':3'});assert.equal(a.summary.distinctEventKeys,2);assert.equal(a.summary.multiEventFiles,0)});
test('no amounts, parties, hashes or filenames in outputs',()=>{let s=JSON.stringify(batch(fake,x));for(let v of [x.recipient,x.sender,x.hash,x.blockHash,x.eventId,x.quantity,fake.hash,'observedUTC','filename','sources'])assert(!s.includes(v))});
test('all-or-nothing validation identifies only failing position',()=>{assert.throws(()=>batch(x,{...x,settlement:'APPROVED'},other),e=>e instanceof BatchError&&e.position===2);assert.throws(()=>batch(x,{...x,publicReference:false}))});
test('invalid selection sizes and inclusive upper limit',()=>{assert.throws(()=>batch());assert.throws(()=>batch(x));assert.throws(()=>batch(...Array(51).fill(x)));assert.equal(batch(...Array(50).fill(x)).rows[49].repeat.length,49)});
test('oversized and empty files cannot be read',async()=>{for(const size of [0,16385]){let n=0;const f={size,text:()=>n++};await assert.rejects(readBatch([f,f]));assert.equal(n,0)}});
test('cancellation during a file read suppresses report and subsequent files',async()=>{let active=true;let n=0;const f={size:1234,text:async()=>{n++;active=false;return JSON.stringify(x)}};assert.equal(await readBatch([f,f],()=>active),null);assert.equal(n,1)});
test('unreadable file does not leak the exception or partial results',async()=>{const f={size:100,text:async()=>JSON.stringify(x)};await assert.rejects(readBatch([f,{size:29,text(){throw Error('private-file-name')}}]),e=>e.message==='FILE'&&e.position===2)});
test('network calls are never part of file comparison',async t=>{const rpc=t.mock.method(globalThis,'fetch',()=>{throw Error('NETWORK')});const out=await readBatch(cases.map(r=>({size:999,text:async()=>JSON.stringify(r)})));assert.equal(out.rows.length,10);assert.equal(rpc.mock.callCount(),0)});

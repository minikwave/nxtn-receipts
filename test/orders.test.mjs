// Offline only. LIVE_PAIR in these fixtures is a label for a file shape.
// All non-public hashes, addresses, blocks and amounts are synthetic.
import test from 'node:test'
import assert from 'node:assert/strict'
import {schema,limits,reasons,orders19,reconcile19,renderOrder,demo19,matchesOrderFilter} from '../src/lib/v2/orders.ts'
import {networks,arbWPCI} from '../src/lib/v2/receipt-check.ts'
import {references,replayExample} from '../src/lib/v2/receipt-examples.ts'

const digest=c=>'0x'+c.repeat(64), address=c=>'0x'+c.repeat(40)
const toJSON=x=>JSON.stringify(x)
const upper=x=>'0x'+x.slice(2).toUpperCase()
const table=(...lines)=>[schema,...lines].join('\n')
const change=(line,field,text)=>{
 const c=line.split(',')
 c[schema.split(',').indexOf(field)]=text
 return c.join(',')
}
function example(chainId=8453,asset='USDC',index='0',hash=digest('b')){
 const net=networks.find(x=>x.id===chainId)
 const native=asset===net.native
 const token=asset==='WPCI'?arbWPCI:net.token
 const decimals=native?18:token.decimals
 const recipient=address('c')
 const order={chain:chainId,asset,hash,recipient,index:native?'':index,quantity:'1'}
 const position=native?'native':index
 const record={
  version:1,mode:net.test?'TESTNET':'MAINNET',chainId,hash,block:'500',blockHash:digest('d'),
  timestamp:'2025-01-01T00:00:00.000Z',asset,contract:native?null:token.address,
  units:'1'+'0'.repeat(decimals),decimals,quantity:'1',recipient,sender:address('f'),index:position,
  kind:'TRANSFER',eventId:[chainId,hash,position].join(':'),attribution:'UNATTRIBUTED',
  finality:'NOT_ASSESSED',settlement:'NOT_ASSESSED',sources:[...net.urls],
  observedUTC:'2025-01-01T00:01:00.000000+00:00',sourceMode:'LIVE_PAIR',publicReference:false
 }
 return {order,record,line:renderOrder(order),raw:toJSON(record)}
}

const base=example(),op=example(10),eth=example(8453,'ETH'),bnb=example(56,'BNB')
const sub=example(8453,'USDC','1'),prior=renderOrder(base.order,'PRIOR')
const one=(line=base.line,files=[base.raw])=>reconcile19(table(line),files).items[0]
function fail(fn,code,line){assert.throws(fn,e=>e.message===code&&e.line===line)}
function safe(result){
 const {summary:s,items}=result
 assert.equal(s.source,'UNVERIFIED')
 assert.equal(s.scope,'LOCAL_FILES_ONLY')
 assert.equal(s.quantity,'DECIMAL_EXACT')
 assert.equal(s.usage,null);assert.equal(s.tvl,null)
 assert.equal(s.settlement,false);assert.equal(s.mayPay,false)
 assert.equal(s.orders,items.length)
 assert.equal(Object.values(s.counts).reduce((a,b)=>a+b,0),items.length)
 assert.equal(s.withoutOrder,result.unpaired.length)
 for(const x of items){
  assert.deepEqual(x.flags,reasons.filter(v=>x.flags.includes(v)))
  assert.equal(x.action,x.flags[0])
  if(x.flags.includes('REVIEW'))assert.deepEqual(x.flags,['REVIEW'])
 }
 assert.doesNotMatch(toJSON(result),/0x[a-f0-9]{40}|\.org\/|\.com\b|\.io\b/i)
}

test('demo selects ten saved observations across eight distinct networks',()=>{
 const {raw,texts}=demo19()
 const {list,saved,prior}=orders19(raw)
 assert.equal(texts.length,10);assert.equal(list.length,12);assert.equal(saved,1);assert.equal(prior.size,1)
 assert.deepEqual([...new Set(list.map(x=>x.order.chain))].sort((a,b)=>a-b),[10,56,97,8453,42161,84532,421614,11155420])
 const r=reconcile19(raw,texts)
 safe(r)
 assert.equal(r.summary.counts.REVIEW,0)
 assert.equal(r.summary.counts.REUSED,2);assert.equal(r.summary.counts.PRIOR,1)
 assert.equal(r.summary.counts.POSITION,1);assert.equal(r.summary.counts.QUANTITY,1)
 assert.equal(r.summary.counts.ISSUANCE,1);assert.equal(r.summary.counts.LOCKUP_OUTFLOW,1)
 assert.equal(r.items.filter(x=>x.flags.includes('TESTNET')).length,4)
 assert.equal(r.items.filter(x=>x.flags.includes('DEMO')).length,11)
 assert.deepEqual(r.unpaired,[])
 assert.deepEqual(r.items.find(i=>i.action==='POSITION').related,[7])
 assert.deepEqual(r.items.find(i=>i.action==='PRIOR').files,[9])
 assert.equal(r.items.find(i=>i.action==='QUANTITY').chain,8453)
 assert.deepEqual(demo19(),{raw,texts})
})
for(const o of references)test('saved replay '+o.chain+' '+o.asset+' is never a new order confirmation',()=>{
 const r={...replayExample(o),publicReference:true}
 const entry=one(renderOrder(o),[toJSON(r)])
 assert.deepEqual(entry.files,[1])
 assert.ok(entry.flags.includes('DEMO'))
 assert.equal(entry.flags.includes('TESTNET'),[97,84532,421614,11155420].includes(o.chain))
 if(o.asset==='NXTN')assert.ok(entry.flags.includes('ISSUANCE'))
 if(o.asset==='WPCI')assert.ok(entry.flags.includes('LOCKUP_OUTFLOW'))
 assert.ok(!entry.flags.includes('REVIEW'))
})

const matrix=[[56,'BNB','NXTN'],[97,'tBNB'],[8453,'ETH','USDC'],[84532,'ETH','USDC'],
 [42161,'ETH','USDC','WPCI'],[421614,'ETH','USDC'],[10,'ETH','USDC'],[11155420,'ETH','USDC']]
for(const [id,...assets] of matrix)for(const symbol of assets)test('synthetic '+id+' '+symbol+' classification and exact event key',()=>{
 const f=example(id,symbol)
 const t=orders19(table(f.line))
 assert.equal(t.list[0].identity,f.record.eventId)
 const r=reconcile19(table(f.line),[f.raw])
 assert.deepEqual(r.items[0].flags,[f.record.mode==='TESTNET'?'TESTNET':'REVIEW'])
 safe(r)
})
test('matching a public hash in a LIVE_PAIR shape stays a demo',()=>{
 const o=references.find(x=>x.chain===8453)
 const rec={...replayExample(o),publicReference:true,sourceMode:'LIVE_PAIR',sources:networks.find(x=>x.id===8453).urls}
 assert.deepEqual(one(renderOrder(o),[toJSON(rec)]).flags,['DEMO'])
})
test('UTF-8 BOM, CRLF and a single trailing newline accepted',()=>{
 const {list,saved}=orders19('\uFEFF'+table(prior,base.line).replaceAll('\n','\r\n')+'\r\n')
 assert.equal(list[0].n,3);assert.equal(saved,1)
})
test('mixed hexadecimal capitalization and trailing fractional zeroes normalize exactly',()=>{
 const c=base.line.split(',')
 for(const i of [3,4,6])c[i]=upper(c[i])
 c[7]='1.000000'
 assert.deepEqual(one(c.join(',')).flags,['REVIEW'])
})
test('eighteen decimal places preserve a one-wei difference beyond JS precision',()=>{
 const record=toJSON({...eth.record,quantity:'1.000000000000000001',units:'1000000000000000001'})
 assert.equal(one(eth.line,[record]).action,'QUANTITY')
 assert.equal(one(change(eth.line,'amount','1.000000000000000001'),[record]).action,'REVIEW')
})
test('integer boundary 2^256 - 1 uses exact arithmetic',()=>{
 const q=n=>String(n/1000000n)+'.'+String(n%1000000n).padStart(6,'0')
 const max=2n**256n-1n
 const line=change(base.line,'amount',q(max))
 assert.equal(one(line,[toJSON({...base.record,quantity:q(max),units:String(max)})]).action,'REVIEW')
 fail(()=>orders19(table(change(base.line,'amount',q(max+1n)))),'QUANTITY',2)
})
test('eighth WPCI decimal supported, ninth rejected',()=>{
 const f=example(42161,'WPCI')
 assert.equal(one(change(f.line,'amount','0.00000001'),[toJSON({...f.record,quantity:'0.00000001',units:'1'})]).action,'REVIEW')
 fail(()=>orders19(table(change(f.line,'amount','0.000000001'))),'QUANTITY',2)
})
const errCases=[
 ['scope','check','SCOPE'],['scope','PUBLIC','SCOPE'],['chain_id','0008453','NETWORK'],
 ['chain_id','1','NETWORK'],['chain_id','0','NETWORK'],['chain_id','8453.0','NETWORK'],
 ['asset','USDT','NETWORK'],['asset','WPCI','NETWORK'],['asset','usdc','NETWORK'],
 ['contract','native','CONTRACT'],['contract',op.record.contract,'CONTRACT'],['contract',address('0'),'CONTRACT'],
 ['tx_hash',digest('0'),'HASH'],['tx_hash','0x123','HASH'],['tx_hash',digest('g'),'HASH'],
 ['event_index','001','INDEX'],['event_index','native','INDEX'],['event_index','1.5','INDEX'],
 ['event_index','10000000000','INDEX'],['event_index','-1','FORMAT'],
 ['recipient',address('0'),'RECIPIENT'],['recipient',address('g'),'RECIPIENT'],['recipient','0x123','RECIPIENT'],
 ['amount','1e1','QUANTITY'],['amount','01','QUANTITY'],['amount','0','QUANTITY'],['amount','1.','QUANTITY'],
 ['amount','.01','QUANTITY'],['amount','0.0000001','QUANTITY'],['amount','-1','FORMAT'],
 ['amount','1,000','FORMAT'],['amount',' 1','FORMAT'],['amount','"1"','FORMAT'],['amount','','FORMAT'],
 ['amount','1'.repeat(91),'FORMAT'],['amount','1\t','FORMAT']
]
for(const [i,[field,bad,why]]of errCases.entries())test('CSV '+(i+1)+' '+field+' rejects invalid input on its original row',()=>{
 fail(()=>orders19(table(prior,base.line,change(base.line,field,bad))),why,4)
})
test('native requires its own contract and event markers',()=>{
 fail(()=>orders19(table(change(eth.line,'contract',base.record.contract))),'CONTRACT',2)
 fail(()=>orders19(table(change(bnb.line,'event_index','0'))),'INDEX',2)
})
test('strict schema, valid rows only and at least one check',()=>{
 for(const value of ['',schema.toUpperCase(),schema+',memo',base.line])fail(()=>orders19(value),'HEADER',0)
 for(const value of [schema,table(prior)])fail(()=>orders19(value),'ROWS',0)
 fail(()=>orders19(table(base.line,'',base.line)),'FORMAT',3)
 fail(()=>orders19(table(base.line+'\n\n')),'FORMAT',3)
 fail(()=>orders19(table(base.line+',x')),'FORMAT',2)
})
test('byte and order caps are enforced before matching',()=>{
 fail(()=>orders19(null),'SIZE',0)
 fail(()=>orders19('가'.repeat(Math.floor(limits.orders/3)+1)),'SIZE',0)
 const many=(n,m)=>table(...Array(n).fill(base.line),...Array(m).fill(prior))
 const p=orders19(many(50,500))
 assert.equal(p.saved,500);assert.equal(p.prior.size,1);assert.equal(p.list.length,50)
 for(const [n,m] of [[51,0],[1,501],[50,501]])fail(()=>orders19(many(n,m)),'ROWS',0)
})
test('zero or too many files fail, exactly 50 pass',()=>{
 for(const files of [null,{},[],Array(51).fill(base.raw)])fail(()=>reconcile19(table(base.line),files),'COUNT',0)
 const a=one(base.line,Array(50).fill(base.raw))
 assert.equal(a.files.length,50);assert.deepEqual(a.flags,['REPEATED'])
})
test('wrong hash, wrong network and wrong index are three different outcomes',()=>{
 assert.deepEqual(one(base.line,[example(8453,'USDC','0',digest('a')).raw]).flags,['MISSING'])
 assert.deepEqual(one(base.line,[op.raw]).flags,['NETWORK'])
 const r=reconcile19(table(base.line),[op.raw,sub.raw])
 assert.deepEqual(r.items[0].flags,['POSITION']);assert.deepEqual(r.items[0].related,[2])
 assert.deepEqual(r.unpaired,[1,2]);safe(r)
})
test('same hash on two chains stays two unrelated orders and events',()=>{
 const r=reconcile19(table(base.line,op.line),[op.raw,base.raw])
 assert.deepEqual(r.items.map(x=>x.files),[[2],[1]])
 assert.deepEqual(r.items.map(x=>x.related),[[],[]])
 assert.equal(r.summary.counts.REVIEW,2)
})
test('different positions on the same transaction are not reuses',()=>{
 const r=reconcile19(table(base.line,sub.line),[sub.raw,base.raw])
 assert.deepEqual(r.items.map(x=>x.related),[[1],[2]])
 assert.deepEqual(r.items.map(x=>x.other),[[],[]]);assert.deepEqual(r.unpaired,[])
 assert.equal(r.summary.rowsWithSeveralPositions,2)
 assert.equal(r.summary.counts.REVIEW,2)
})
test('prior evidence blocks only the exact chain/hash/index',()=>{
 const r=reconcile19(table(prior,prior,sub.line,base.line,op.line),[base.raw,op.raw,sub.raw])
 assert.deepEqual(r.items.map(x=>x.action),['REVIEW','PRIOR','REVIEW'])
 assert.equal(r.summary.priorRows,2);assert.equal(r.summary.priorDistinct,1)
 assert.deepEqual(r.items.map(x=>x.line),[4,5,6])
})
test('prior only files remain outside the checked order set',()=>{
 const r=reconcile19(table(prior,sub.line),[base.raw,sub.raw])
 assert.deepEqual(r.unpaired,[1]);assert.deepEqual(r.items[0].related,[1])
 assert.equal(r.summary.orders,1)
})
test('event reused by several orders is distinct from a repeated file',()=>{
 const r=reconcile19(table(base.line,prior,change(base.line,'amount','2')),[base.raw,base.raw])
 assert.deepEqual(r.items[0].other,[4]);assert.deepEqual(r.items[1].other,[2])
 assert.deepEqual(r.items[0].flags,['PRIOR','REUSED','REPEATED'])
 assert.deepEqual(r.items[1].flags,['PRIOR','REUSED','REPEATED','QUANTITY'])
 safe(r)
})
test('missing evidence preserves prior and reuse flags',()=>{
 const r=reconcile19(table(prior,base.line,base.line),[example(56,'BNB','0',digest('a')).raw])
 assert.deepEqual(r.items[0].flags,['PRIOR','REUSED','MISSING'])
 assert.deepEqual(r.unpaired,[1]);safe(r)
})
test('recipient and amount mismatches both survive',()=>{
 const c=change(change(base.line,'amount','2'),'recipient',address('e'))
 assert.deepEqual(one(c).flags,['RECIPIENT','QUANTITY'])
})
test('different Arbitrum assets never compare their raw amounts',()=>{
 const usdc=example(42161,'USDC'),wpci=example(42161,'WPCI')
 assert.deepEqual(one(usdc.line,[wpci.raw]).flags,['ASSET'])
 assert.deepEqual(one(change(usdc.line,'recipient',address('e')),[wpci.raw]).flags,['ASSET','RECIPIENT'])
})
test('token issuance and WPCI lockup outflow do not become normal reviews',()=>{
 const cases=[[example(56,'NXTN'),address('0'),'ISSUANCE'],[example(42161,'WPCI'),'0x49e1a68da6f399e8faabf1ea4463e69abf58c75f','LOCKUP_OUTFLOW']]
 for(const [f,sender,kind] of cases){
  const raw=toJSON({...f.record,sender,kind})
  assert.deepEqual(one(f.line,[raw]).flags,[kind])
  assert.deepEqual(one(change(f.line,'amount','2'),[raw]).flags,['QUANTITY',kind])
 }
})
test('equivalent UTC encodings and different observation times are repeats',()=>{
 const altered={...base.record,timestamp:'2025-01-01T00:00:00.000000+00:00',observedUTC:'2025-01-01T00:05:00.000Z'}
 assert.deepEqual(one(base.line,[base.raw,toJSON(altered)]).flags,['REPEATED'])
})
for(const [name,diff] of Object.entries({
 height:{block:'501'},blockHash:{blockHash:digest('a')},fraction:{timestamp:'2025-01-01T00:00:00.000001Z'},
 sender:{sender:address('d')},recipient:{recipient:address('a')},units:{units:'2000000',quantity:'2'}
}))test('same event '+name+' conflict wins over all lower priority reasons',()=>{
 const r=reconcile19(table(prior,base.line,base.line),[base.raw,toJSON({...base.record,...diff})])
 assert.equal(r.summary.counts.CONFLICT,2)
 for(const i of r.items)for(const key of ['CONFLICT','REPEATED','PRIOR','REUSED'])assert.ok(i.flags.includes(key))
 safe(r)
})
test('different events on incompatible blocks hold both matching orders',()=>{
 const pair=[base.raw,toJSON({...sub.record,block:'502'})]
 const r=reconcile19(table(base.line,sub.line),pair)
 assert.deepEqual(r.items.map(x=>x.flags),[['CONFLICT'],['CONFLICT']])
 assert.equal(one(base.line,pair).action,'CONFLICT')
})
test('historical Arbitrum source label is archival metadata only',()=>{
 const f=example(42161,'WPCI')
 const old=toJSON({...f.record,sources:['arb1.arbitrum.io/rpc','arbitrum.drpc.org']})
 const result=reconcile19(table(f.line),[old,f.raw]);safe(result)
 assert.deepEqual(result.items[0].flags,['REPEATED'])
})
test('mixed reference, testnet and synthetic records retain their individual status',()=>{
 const demo=demo19(),testnet=example(97,'tBNB')
 const r=reconcile19(table(base.line,testnet.line,renderOrder(references[0])),[demo.texts[0],testnet.raw,base.raw])
 assert.deepEqual(r.items.map(x=>x.action),['REVIEW','TESTNET','DEMO'])
 assert.deepEqual(r.items.map(x=>x.files),[[3],[2],[1]])
 safe(r)
})
const malformed={
 mode:{mode:'TESTNET'},quantity:{quantity:'2'},units:{units:'1'},decimals:{decimals:8},contract:{contract:op.record.contract},
 index:{index:'native'},eventId:{eventId:sub.record.eventId},kind:{kind:'ISSUANCE'},sender:{sender:base.record.recipient},
 timestamp:{timestamp:'2026-02-30T01:00:00.000Z'},reversed:{observedUTC:'2024-12-31T23:59:59.000Z'},
 source:{sourceMode:'OFFLINE_REPLAY'},references:{publicReference:true},hosts:{sources:op.record.sources},
 extra:{name:'sample'},missing:{observedUTC:undefined},settlement:{settlement:'CONFIRMED'},finality:{finality:'CONFIRMED'},
 attribution:{attribution:'ASSIGNED'}
}
for(const [name,diff] of Object.entries(malformed))test('file '+name+' mismatch stops the batch at file 2',()=>{
 fail(()=>one(base.line,[base.raw,toJSON({...base.record,...diff}),sub.raw]),'FILE',2)
})
test('reject malformed receipts without returning partial results',()=>{
 const invalid=['','{}','{','[]','null',null,42,base.record,base.raw.replace('{','{"version":1,'),base.raw+' '.repeat(limits.bytes)]
 for(const file of invalid)fail(()=>one(base.line,[file,base.raw]),'FILE',1)
})
test('replay metadata and public classification cannot be relabeled',()=>{
 const demo=JSON.parse(demo19().texts[0])
 for(const diff of [{publicReference:false},{observedUTC:'2026-12-16T00:00:00.000Z'},{sender:address('d')}])
  fail(()=>one(bnb.line,[toJSON({...demo,...diff})]),'FILE',1)
})
test('summary and item details omit receipt, personal and financial identifiers',()=>{
 const r=reconcile19(table(base.line,sub.line),[base.raw,sub.raw])
 safe(r)
 for(const forbidden of ['recipient','hash','sender','contract','eventId','timestamp','observedUTC','blockHash','units','sources'])
  assert.ok(!toJSON(r).includes('"'+forbidden+'"'))
})
test('all-zero transaction hash fails even if event ID agrees',()=>{
 const bad=example(8453,'USDC','0',digest('0'))
 fail(()=>one(base.line,[base.raw,bad.raw]),'FILE',2)
})
test('all-zero block hash fails on an otherwise matching record',()=>{
 fail(()=>one(base.line,[toJSON({...base.record,blockHash:digest('0')})]),'FILE',1)
})
test('different index, missing expected event and incompatible blocks preserve both flags',()=>{
 const indexed=example(8453,'USDC','2')
 const r=reconcile19(table(indexed.line),[base.raw,toJSON({...sub.record,blockHash:digest('e')})])
 assert.deepEqual(r.items[0].related,[1,2])
 assert.deepEqual(r.items[0].files,[])
 assert.deepEqual(r.items[0].flags,['CONFLICT','POSITION'])
 assert.deepEqual(r.unpaired,[1,2]);safe(r)
})
test('two positions with equal block data are only a position mismatch for an absent event',()=>{
 const indexed=example(8453,'USDC','2')
 assert.deepEqual(one(indexed.line,[base.raw,sub.raw]).flags,['POSITION'])
})
test('related repeat with conflicting sender propagates to another matching index',()=>{
 const r=reconcile19(table(sub.line),[base.raw,toJSON({...base.record,sender:address('a')}),sub.raw])
 assert.deepEqual(r.items[0].flags,['CONFLICT'])
 assert.deepEqual(r.items[0].related,[1,2])
 assert.deepEqual(r.items[0].files,[3]);safe(r)
})
test('unrelated conflicts on another chain never mark an otherwise matching event',()=>{
 const r=reconcile19(table(op.line),[base.raw,toJSON({...base.record,block:'505'}),op.raw])
 assert.deepEqual(r.items[0].flags,['REVIEW'])
 assert.deepEqual(r.items[0].related,[])
 assert.deepEqual(r.unpaired,[1,2]);safe(r)
})

test('prior position is visible without its own transfer file and does not invalidate a distinct event',()=>{
 const r=reconcile19(table(sub.line,change(prior,'tx_hash',upper(base.order.hash)),prior),[sub.raw])
 const row=r.items[0]
 assert.deepEqual(row.flags,['REVIEW'])
 assert.deepEqual(row.notices,['PRIOR_POSITION'])
 assert.deepEqual(row.priorRelatedLines,[3,4])
 assert.deepEqual(row.priorExactLines,[])
 assert.deepEqual(row.related,[])
 assert.deepEqual(r.summary.noticeCounts,{BLOCK_MISMATCH:0,PRIOR_POSITION:1,OTHER_POSITION:0})
 assert.ok(matchesOrderFilter(row,'PRIOR_POSITION'))
 assert.ok(matchesOrderFilter(row,'REVIEW'))
 assert.ok(!matchesOrderFilter(row,'PRIOR'))
 safe(r)
})
test('prior event and another position preserve both sets of CSV line numbers',()=>{
 const r=reconcile19(table(base.line,prior,renderOrder(sub.order,'PRIOR'),prior),[base.raw])
 assert.deepEqual(r.items[0].priorExactLines,[3,5])
 assert.deepEqual(r.items[0].priorRelatedLines,[4])
 assert.deepEqual(r.items[0].flags,['PRIOR'])
 assert.deepEqual(r.items[0].notices,['PRIOR_POSITION'])
 assert.equal(r.summary.counts.REVIEW,0)
 assert.ok(!JSON.stringify(r.summary).includes('Lines'))
 safe(r)
})
test('two checked positions with incomplete evidence remain independently reviewable',()=>{
 const r=reconcile19(table(base.line,sub.line),[base.raw])
 assert.deepEqual(r.items.map(i=>i.siblings),[[3],[2]])
 assert.deepEqual(r.items.map(i=>i.flags),[['REVIEW'],['POSITION']])
 assert.equal(r.summary.noticeCounts.OTHER_POSITION,2)
 for(const i of r.items)assert.ok(matchesOrderFilter(i,'OTHER_POSITION')&&!matchesOrderFilter(i,'REUSED'))
 safe(r)
})
test('Native transfer and token position zero do not alias',()=>{
 const r=reconcile19(table(prior,eth.line),[eth.raw,base.raw])
 assert.deepEqual(r.items[0].flags,['REVIEW'])
 assert.deepEqual(r.items[0].notices,['PRIOR_POSITION','OTHER_POSITION'])
 assert.deepEqual(r.items[0].priorRelatedLines,[2])
 safe(r)
})
test('other chain and unrelated transaction have no prior-position notice',()=>{
 const different=example(8453,'USDC','2',digest('a'))
 const r=reconcile19(table(prior,op.line,different.line),[op.raw,different.raw,base.raw])
 for(const i of r.items){
  assert.deepEqual(i.notices,[])
  assert.deepEqual(i.priorRelatedLines,[])
  assert.deepEqual(i.siblings,[])
  assert.ok(matchesOrderFilter(i,'ALL'))
 }
 safe(r)
})
for(const [field,change] of Object.entries({block:{block:'499'},blockHash:{blockHash:digest('1')},timestamp:{timestamp:'2025-01-01T00:00:00.000001Z'}})){
 test('block discrepancy '+field+' holds all positions including a missing log',()=>{
  const extra=example(8453,'USDC','4')
  const r=reconcile19(table(base.line,sub.line,extra.line),[base.raw,toJSON({...sub.record,...change})])
  assert.equal(r.summary.counts.CONFLICT,3)
  assert.equal(r.summary.noticeCounts.BLOCK_MISMATCH,3)
  for(const i of r.items)assert.ok(matchesOrderFilter(i,'BLOCK_MISMATCH'))
  assert.deepEqual(r.items[2].flags,['CONFLICT','POSITION'])
  safe(r)
 })
}
test('conflicting amount alone is a conflict but not a changed block',()=>{
 const r=reconcile19(table(base.line),[base.raw,toJSON({...base.record,quantity:'2',units:'2000000'})])
 assert.equal(r.items[0].action,'CONFLICT')
 assert.deepEqual(r.items[0].notices,[])
 safe(r)
})
test('one normalized UTC instant across two positions needs no block hold',()=>{
 const r=reconcile19(table(base.line,sub.line),[base.raw,toJSON({...sub.record,timestamp:'2025-01-01T00:00:00.000000+00:00'})])
 assert.equal(r.summary.counts.REVIEW,2)
 for(const i of r.items)assert.deepEqual(i.notices,['OTHER_POSITION'])
 safe(r)
})

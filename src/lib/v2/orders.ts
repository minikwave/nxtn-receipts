import {validate,type Order} from './receipt-check.ts'
import {readTransfer,maxBytes,utcInstant} from './recheck.ts'
import {inspectBatch} from './batch.ts'
import {reviewIssue} from './order-review.ts'
import {references,replayExample} from './receipt-examples.ts'
export const schema='scope,chain_id,asset,contract,tx_hash,event_index,recipient,amount'
export const limits={open:50,prior:500,orders:240000,files:50,bytes:maxBytes}
function require19(ok:unknown,code:string,n=0):asserts ok{if(!ok)throw Object.assign(Error(code),{line:n})}
type Details={asset:string,recipient:string,units:bigint}
type DetailRow=Details&{n:number}
// Caller selects a single event first. Never compare quantities across assets.
function differences(rows:DetailRow[],expected:Details){
 return {
  assetRows:rows.filter(r=>r.asset!==expected.asset).map(r=>r.n),
  recipientRows:rows.filter(r=>r.recipient!==expected.recipient).map(r=>r.n),
  quantityRows:rows.filter(r=>r.asset===expected.asset&&r.units!==expected.units).map(r=>r.n)
 }
}
function parse(raw:string){
 require19(typeof raw==='string'&&new TextEncoder().encode(raw).length<=limits.orders,'SIZE')
 const lines=raw.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').replace(/\n$/,'').split('\n')
 require19(lines.shift()===schema,'HEADER')
 require19(lines.length<=limits.open+limits.prior,'ROWS')
 const list:{order:Order,n:number,identity:string,hash:string}[]=[],prior=new Set<string>()
 // Previous credits may have no corresponding transfer file in this selection.
 // Keep CSV row references locally so an operator can check every prior entry.
 const history:{chain:number,hash:string,identity:string,n:number,asset:string,recipient:string,units:bigint}[]=[]
 for(const [i,line]of lines.entries()){
  const n=i+2,c=line.split(',')
  require19(c.length===8&&c.every(x=>/^[A-Za-z0-9.]{1,90}$/.test(x)),'FORMAT',n)
  const [scope,id,asset,contract,hash,pos,recipient,quantity]=c
  require19(['CHECK','PRIOR'].includes(scope),'SCOPE',n)
  require19(/^[1-9]\d{0,7}$/.test(id),'NETWORK',n)
  const order={chain:Number(id),hash,asset,recipient,quantity,index:pos==='native'?'':pos}
  let v
  try{v=validate(order)}catch(e){require19(false,e instanceof Error&&['NETWORK','HASH','INDEX','RECIPIENT','QUANTITY'].includes(e.message)?e.message:'FORMAT',n)}
  require19(!/^0x0+$/.test(v.hash),'HASH',n)
  require19(v.native?contract==='native':/^0x[0-9a-fA-F]{40}$/.test(contract)&&contract.toLowerCase()===v.token?.address,'CONTRACT',n)
  require19(v.native?pos==='native':!!v.index,'INDEX',n)
  const identity=[order.chain,v.hash,pos].join(':')
  if(scope==='PRIOR'){prior.add(identity);history.push({chain:order.chain,hash:v.hash,identity,n,asset,recipient:v.recipient,units:v.units})}
  else list.push({order,n,identity,hash:v.hash})
 }
 const saved=history.length
 require19(list.length>0&&list.length<=limits.open&&saved<=limits.prior,'ROWS')
 return {list,prior,saved,history}
}
// Do not expose normalized recipient or amount with the parser's public history.
export function orders19(raw:string){
 const {history,...parsed}=parse(raw)
 return {...parsed,history:history.map(({chain,hash,identity,n})=>({chain,hash,identity,n}))}
}
export const reasons=['CONFLICT','PRIOR','REUSED','REPEATED','MISSING','POSITION','NETWORK','ASSET','RECIPIENT','QUANTITY','ISSUANCE','LOCKUP_OUTFLOW','DEMO','TESTNET','REVIEW'] as const
export type Reason=typeof reasons[number]
// Advisory filters are independent of primary reasons. A different log in a
// prior credit warrants a manual check but does not prove an event was reused.
export const notices=['BLOCK_MISMATCH','PRIOR_POSITION','OTHER_POSITION'] as const
export type Notice=typeof notices[number]
export const priorChecks=['PRIOR_MULTIPLE','PRIOR_QUANTITY','PRIOR_RECIPIENT','PRIOR_ASSET'] as const
export type PriorCheck=typeof priorChecks[number]
export const reuseChecks=['REUSE_ASSET','REUSE_RECIPIENT','REUSE_QUANTITY'] as const
export type ReuseCheck=typeof reuseChecks[number]
export type OrderFilter='ALL'|Reason|Notice|PriorCheck|ReuseCheck
export function matchesOrderFilter(row:{flags:Reason[],notices:Notice[],priorLines?:Record<PriorCheck,number[]>,reuseLines?:Record<ReuseCheck,number[]>},key:OrderFilter){
 return key==='ALL'||row.flags.some(f=>f===key)||row.notices.some(f=>f===key)||priorChecks.some(f=>f===key&&!!row.priorLines?.[f].length)||reuseChecks.some(f=>f===key&&!!row.reuseLines?.[f].length)
}
export function reconcile19(raw:string,texts:string[]){
 const {list,prior,saved,history}=parse(raw)
 // Summarize every repeated prior event once, even without a corresponding CHECK.
 const repeatedPrior=[...prior].flatMap(identity=>{
  const rows=history.filter(p=>p.identity===identity)
  if(rows.length<2)return []
  const first=rows[0]
  const conflict=rows.some(p=>p.asset!==first.asset||p.recipient!==first.recipient||p.units!==first.units)
  return [{lines:rows.map(p=>p.n),conflict,linked:list.some(r=>r.identity===identity)}]
 })
 require19(Array.isArray(texts)&&texts.length>=1&&texts.length<=limits.files,'COUNT')
 const records=texts.map((v,i)=>{try{const r=readTransfer(v).record;require19(![r.hash,r.blockHash].some(x=>/^0x0+$/.test(x)),'FILE',i+1);return r}catch{require19(false,'FILE',i+1)}})
 const fileChecks=records.length>1?inspectBatch(texts).rows:[{conflict:[],repeat:[],multi:[]}]
 // A transaction can be absent from CHECK and even from PRIOR. Group the
 // entire selection before computing order flags. Keep row links local.
 const txKey=(chain:number,hash:string)=>chain+':'+hash
 const byTx=new Map<string,number[]>(),byEvent=new Map<string,number[]>()
 for(const [i,r] of records.entries()){
  for(const [map,key] of [[byTx,txKey(r.chainId,r.hash)],[byEvent,r.eventId]] as const){
   const files=map.get(key)??[]
   files.push(i+1)
   map.set(key,files)
  }
 }
 const inconsistent=new Set<string>()
 const blockGroups=[...byTx].flatMap(([key,files])=>{
  const rows=files.map(n=>records[n-1]),first=rows[0]
  const height=rows.some(r=>r.block!==first.block)
  const hash=rows.some(r=>r.blockHash!==first.blockHash)
  const time=rows.some(r=>utcInstant(r.timestamp)!==utcInstant(first.timestamp))
  if(!height&&!hash&&!time)return []
  inconsistent.add(key)
  return [{files,height,hash,time,
   checks:list.filter(q=>txKey(q.order.chain,q.hash)===key).map(q=>q.n),
   prior:history.filter(p=>txKey(p.chain,p.hash)===key).map(p=>p.n)}]
 })
 const repeatedFiles=[...byEvent].flatMap(([key,files])=>{
  if(files.length<2)return []
  const rows=files.map(n=>records[n-1]),first=rows[0]
  // Compare units inside each asset, including when the first file is
  // a different asset from two subsequent records.
  const units=new Map<string,string>()
  let quantity=false
  for(const r of rows){
   if(units.has(r.asset)&&units.get(r.asset)!==r.units)quantity=true
   units.set(r.asset,r.units)
  }
  const asset=units.size>1,recipient=rows.some(r=>r.recipient!==first.recipient)
  const sender=rows.some(r=>r.sender!==first.sender)
  return [{files,asset,recipient,sender,quantity,differs:asset||recipient||sender||quantity,
   checks:list.filter(q=>q.identity===key).map(q=>q.n),
   prior:history.filter(p=>p.identity===key).map(p=>p.n)}]
 })
 const excludedFiles=records.flatMap((r,i)=>r.publicReference||r.sourceMode!=='LIVE_PAIR'||r.mode!=='MAINNET'||r.kind!=='TRANSFER'?[i+1]:[])
 // Compare each matched file with every PRIOR row even when the same event
 // has no CHECK. Without a CHECK this is evidence about the ledger only.
 const priorFiles=records.flatMap((r,i)=>{
  const exact=history.filter(p=>p.identity===r.eventId)
  if(!exact.length)return []
  const delta=differences(exact,{asset:r.asset,recipient:r.recipient,units:BigInt(r.units)})
  const excluded=excludedFiles.includes(i+1)
  return [{file:i+1,prior:exact.map(p=>p.n),checks:list.filter(q=>q.identity===r.eventId).map(q=>q.n),
   ...delta,differs:Object.values(delta).some(lines=>lines.length>0),excluded,
   conflicts:fileChecks[i].conflict,repeats:fileChecks[i].repeat}]
 })
 const priorOnly=priorFiles.filter(f=>!f.checks.length).map(f=>f.file)
 const priorKeys=new Set(priorFiles.map(f=>records[f.file-1].eventId))
 const uncoveredPrior=history.filter(row=>!priorKeys.has(row.identity)).map(row=>row.n)
 const orderRows=list.map(({n,identity,order})=>{
  const {recipient,units}=validate(order)
  return {n,identity,asset:order.asset,recipient,units}
 })
 const used=new Set<number>()
 const items=list.map(({order,n,identity,hash})=>{
  const same=records.flatMap((v,i)=>v.eventId===identity?[i]:[])
  same.forEach(i=>used.add(i))
  const flags=new Set<string>()
  const v=validate(order)
  const previous=history.filter(p=>p.chain===order.chain&&p.hash===hash)
  const exact=previous.filter(p=>p.identity===identity)
  const priorExactLines=exact.map(p=>p.n)
  // Compare integer units only for the same asset. These checks never remove a hold.
  const expected={asset:order.asset,recipient:v.recipient,units:v.units}
  const previousDiff=differences(exact,expected)
  const priorLines:Record<PriorCheck,number[]>={
   PRIOR_MULTIPLE:exact.length>1?priorExactLines:[],
   PRIOR_QUANTITY:previousDiff.quantityRows,
   PRIOR_RECIPIENT:previousDiff.recipientRows,
   PRIOR_ASSET:previousDiff.assetRows
  }
  const priorRelatedLines=previous.filter(p=>p.identity!==identity).map(p=>p.n)
  const siblings=list.filter(p=>p.order.chain===order.chain&&p.hash===hash&&p.identity!==identity).map(p=>p.n)
  if(prior.has(identity))flags.add('PRIOR')
  const reused=orderRows.filter(row=>row.identity===identity&&row.n!==n)
  const other=reused.map(row=>row.n)
  const delta=differences(reused,expected)
  const reuseLines:Record<ReuseCheck,number[]>={REUSE_ASSET:delta.assetRows,
   REUSE_RECIPIENT:delta.recipientRows,REUSE_QUANTITY:delta.quantityRows}
  if(other.length)flags.add('REUSED')
  if(same.length>1)flags.add('REPEATED')
  const related=records.flatMap((v,i)=>v.hash===hash&&v.chainId===order.chain&&v.eventId!==identity?[i+1]:[])
  const noticesHere:Notice[]=[]
  if(inconsistent.has(txKey(order.chain,hash))){
   flags.add('CONFLICT')
   noticesHere.push('BLOCK_MISMATCH')
  }
  if(priorRelatedLines.length)noticesHere.push('PRIOR_POSITION')
  if(siblings.length||related.length)noticesHere.push('OTHER_POSITION')
  if(related.some(n=>fileChecks[n-1].conflict.length))flags.add('CONFLICT')
  if(!same.length)flags.add(related.length?'POSITION':records.some(x=>x.hash===hash)?'NETWORK':'MISSING')
  for(const i of same){
   const record=records[i],check=fileChecks[i]
   if(check.conflict.length)flags.add('CONFLICT')
   if(record.mode==='TESTNET')flags.add('TESTNET')
   if(record.publicReference||record.sourceMode!=='LIVE_PAIR')flags.add('DEMO')
   if(record.kind!=='TRANSFER')flags.add(record.kind)
   const issue=reviewIssue(order,record)
   if(issue)flags.add(issue)
   if(order.asset!==record.asset)flags.add('ASSET')
   if(v.recipient!==record.recipient)flags.add('RECIPIENT')
   if(record.asset===order.asset&&v.units.toString()!==record.units)flags.add('QUANTITY')
  }
  if(!flags.size)flags.add('REVIEW')
  const reasonsHere=reasons.filter(k=>flags.has(k))
  require19(reasonsHere.length===flags.size,'INVALID',n)
  return {line:n,chain:order.chain,asset:order.asset,files:same.map(i=>i+1),related,other,action:reasonsHere[0],flags:reasonsHere,
   reuseLines,priorLines,priorExactLines,priorRelatedLines,siblings,notices:noticesHere}
 })
 const unpaired=records.flatMap((v,i)=>used.has(i)?[]:[i+1])
 const unlinked=unpaired.filter(n=>!priorOnly.includes(n))
 const counts=Object.fromEntries(reasons.map(k=>[k,items.filter(v=>v.action===k).length]))
 const summary={schema:'NEXTON_ORDER_19',scope:'LOCAL_FILES_ONLY',quantity:'DECIMAL_EXACT',source:'UNVERIFIED',orders:list.length,
   priorRows:saved,priorDistinct:prior.size,files:records.length,withoutOrder:unpaired.length,
   rowsWithSeveralPositions:items.filter(v=>v.related.length).length,counts,
   flagCounts:Object.fromEntries(reasons.map(k=>[k,items.filter(v=>v.flags.includes(k)).length])),
   reuseCheckCounts:Object.fromEntries(reuseChecks.map(k=>[k,items.filter(v=>v.reuseLines[k].length).length])),
   priorEvidence:{withFile:priorKeys.size,withoutFile:prior.size-priorKeys.size,
    files:priorFiles.length,priorOnlyFiles:priorOnly.length,unlinkedFiles:unlinked.length,
    differingFiles:priorFiles.filter(f=>f.differs).length,excludedFiles:priorFiles.filter(f=>f.excluded).length,
    conflictingFiles:priorFiles.filter(f=>f.conflicts.length).length,repeatedFiles:priorFiles.filter(f=>f.repeats.length).length},
   priorCheckCounts:Object.fromEntries(priorChecks.map(k=>[k,items.filter(v=>v.priorLines[k].length).length])),
   priorRepeatedEvents:repeatedPrior.length,priorConflictingEvents:repeatedPrior.filter(p=>p.conflict).length,
   noticeCounts:Object.fromEntries(notices.map(k=>[k,items.filter(v=>v.notices.includes(k)).length])),
   fileReview:{blockTransactions:blockGroups.length,blockFiles:blockGroups.reduce((n,g)=>n+g.files.length,0),
    repeatedEvents:repeatedFiles.length,differingEvents:repeatedFiles.filter(g=>g.differs).length,
    conflictingFiles:fileChecks.filter(f=>f.conflict.length).length,excludedFiles:excludedFiles.length},
   usage:null,tvl:null,settlement:false,mayPay:false}
 return {items,unpaired,summary,repeatedPrior,priorFiles,priorOnly,unlinked,uncoveredPrior,blockGroups,repeatedFiles,excludedFiles}
}
export function renderOrder(order:Order,mode='CHECK'){
 const v=validate(order)
 return [mode,order.chain,order.asset,v.native?'native':v.token!.address,order.hash,order.index||'native',order.recipient,order.quantity].join(',')
}
export function demo19(){
 const rows=references.map(o=>({...o})),arr=references.map(o=>JSON.stringify({...replayExample(o),publicReference:true}))
 const base=rows.find(o=>o.chain===8453),op=rows.find(o=>o.chain===10),bnb=rows.find(o=>o.chain===56&&o.asset==='BNB')
 require19(base&&op&&bnb,'INVALID')
 base.quantity='0.018501'
 return {raw:[schema,...rows.map(o=>renderOrder(o)),renderOrder(op,'PRIOR'),renderOrder(bnb),renderOrder({...base,index:'4'})].join('\n'),texts:arr}
}

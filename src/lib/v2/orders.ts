import {validate,type Order} from './receipt-check.ts'
import {readTransfer,maxBytes,utcInstant} from './recheck.ts'
import {inspectBatch} from './batch.ts'
import {reviewIssue} from './order-review.ts'
import {references,replayExample} from './receipt-examples.ts'
export const schema='scope,chain_id,asset,contract,tx_hash,event_index,recipient,amount'
export const limits={open:50,prior:500,orders:240000,files:50,bytes:maxBytes}
function require19(ok:unknown,code:string,n=0):asserts ok{if(!ok)throw Object.assign(Error(code),{line:n})}
export function orders19(raw:string){
 require19(typeof raw==='string'&&new TextEncoder().encode(raw).length<=limits.orders,'SIZE')
 const lines=raw.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').replace(/\n$/,'').split('\n')
 require19(lines.shift()===schema,'HEADER')
 require19(lines.length<=limits.open+limits.prior,'ROWS')
 const list:{order:Order,n:number,identity:string,hash:string}[]=[],prior=new Set<string>()
 // Previous credits may have no corresponding transfer file in this selection.
 // Keep CSV row references locally so an operator can check every prior entry.
 const history:{chain:number,hash:string,identity:string,n:number}[]=[]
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
  if(scope==='PRIOR'){prior.add(identity);history.push({chain:order.chain,hash:v.hash,identity,n})}
  else list.push({order,n,identity,hash:v.hash})
 }
 const saved=history.length
 require19(list.length>0&&list.length<=limits.open&&saved<=limits.prior,'ROWS')
 return {list,prior,saved,history}
}
export const reasons=['CONFLICT','PRIOR','REUSED','REPEATED','MISSING','POSITION','NETWORK','ASSET','RECIPIENT','QUANTITY','ISSUANCE','LOCKUP_OUTFLOW','DEMO','TESTNET','REVIEW'] as const
export type Reason=typeof reasons[number]
// Advisory filters are independent of primary reasons. A different log in a
// prior credit warrants a manual check but does not prove an event was reused.
export const notices=['BLOCK_MISMATCH','PRIOR_POSITION','OTHER_POSITION'] as const
export type Notice=typeof notices[number]
export type OrderFilter='ALL'|Reason|Notice
export function matchesOrderFilter(row:{flags:Reason[],notices:Notice[]},key:OrderFilter){
 return key==='ALL'||row.flags.some(f=>f===key)||row.notices.some(f=>f===key)
}
export function reconcile19(raw:string,texts:string[]){
 const {list,prior,saved,history}=orders19(raw)
 require19(Array.isArray(texts)&&texts.length>=1&&texts.length<=limits.files,'COUNT')
 const records=texts.map((v,i)=>{try{const r=readTransfer(v).record;require19(![r.hash,r.blockHash].some(x=>/^0x0+$/.test(x)),'FILE',i+1);return r}catch{require19(false,'FILE',i+1)}})
 const fileChecks=records.length>1?inspectBatch(texts).rows:[{conflict:[],multi:[]}]
 const used=new Set<number>()
 const items=list.map(({order,n,identity,hash})=>{
  const same=records.flatMap((v,i)=>v.eventId===identity?[i]:[])
  same.forEach(i=>used.add(i))
  const flags=new Set<string>()
  const v=validate(order)
  const previous=history.filter(p=>p.chain===order.chain&&p.hash===hash)
  const priorExactLines=previous.filter(p=>p.identity===identity).map(p=>p.n)
  const priorRelatedLines=previous.filter(p=>p.identity!==identity).map(p=>p.n)
  const siblings=list.filter(p=>p.order.chain===order.chain&&p.hash===hash&&p.identity!==identity).map(p=>p.n)
  if(prior.has(identity))flags.add('PRIOR')
  const other=list.filter(v=>v.identity===identity&&v.n!==n).map(v=>v.n)
  if(other.length)flags.add('REUSED')
  if(same.length>1)flags.add('REPEATED')
  const related=records.flatMap((v,i)=>v.hash===hash&&v.chainId===order.chain&&v.eventId!==identity?[i+1]:[])
  const noticesHere:Notice[]=[]
  const snapshots=records.filter(r=>r.chainId===order.chain&&r.hash===hash)
  const first=snapshots[0]
  if(snapshots.some(r=>r.block!==first.block||r.blockHash!==first.blockHash||utcInstant(r.timestamp)!==utcInstant(first.timestamp))){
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
   priorExactLines,priorRelatedLines,siblings,notices:noticesHere}
 })
 const unpaired=records.flatMap((v,i)=>used.has(i)?[]:[i+1])
 const counts=Object.fromEntries(reasons.map(k=>[k,items.filter(v=>v.action===k).length]))
 const summary={schema:'NEXTON_ORDER_19',scope:'LOCAL_FILES_ONLY',quantity:'DECIMAL_EXACT',source:'UNVERIFIED',orders:list.length,
   priorRows:saved,priorDistinct:prior.size,files:records.length,withoutOrder:unpaired.length,
   rowsWithSeveralPositions:items.filter(v=>v.related.length).length,counts,
   noticeCounts:Object.fromEntries(notices.map(k=>[k,items.filter(v=>v.notices.includes(k)).length])),
   usage:null,tvl:null,settlement:false,mayPay:false}
 return {items,unpaired,summary}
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

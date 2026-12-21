// One order in one output asset. No network access, credits or signing.
// CHECK rows are independent payout instructions, not a copy of the uploaded JSON.
import {decimal, validate} from './receipt-check.ts'
import {readTransfer, utcInstant} from './recheck.ts'
import {orders19, reconcile19, schema, limits} from './orders.ts'

export const payoutSchema='order_id,sender,'+schema
export type Terms={orderId:string; gross:string; fee:string; swap:string}
export const maxLedgerBytes=limits.orders
export const maxFileCount=limits.files
export const maxFileBytes=limits.bytes
const guard=(value:unknown,reason:string)=>{if(!value)throw Error(reason)}
const max=(1n<<256n)-1n
const id=(s:string)=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(s)
function units(s:string){
  guard(typeof s==='string'&&/^(0|[1-9][0-9]{0,77})(?:\.[0-9]{1,6})?$/.test(s),'AMOUNT')
  const [whole,frac='']=s.split('.')
  const amount=BigInt(whole+frac.padEnd(6,'0'))
  guard(amount<=max,'AMOUNT')
  return amount
}
const display=(n:bigint)=>(n<0n?'-':'')+decimal(n<0n?-n:n,6)
function totals(terms:Terms,paid:bigint) {
  const gross=units(terms.gross),fee=units(terms.fee),swap=units(terms.swap)
  guard(fee<gross&&fee<=swap&&paid>0n&&paid<=max,'AMOUNT')
  const promised=gross-fee,net=swap-fee,delta=promised-paid
  const swapDelta=gross-swap, residual=net-paid
  // Opposing differences can cancel. A zero total does not clear the case.
  return {promised:display(promised),paid:display(paid),net:display(net),delta:display(delta),
    swapDelta:display(swapDelta),residual:display(residual),
    finding:residual>0n?'TRACE_PAYOUT':residual<0n?'EXCESS_TRANSFER':swapDelta!==0n?'REVIEW_TERMS':'CHECK_LEDGER'}
}
type Origin='LOCAL_INPUT'|'SIMULATED'
export type Result={origin:Origin; files:number; unique:number; duplicates:number; priorRows:number;
  reason:string; values:ReturnType<typeof totals>|null}
function hold(origin:Origin,reason:string,files=0):Result {
  return {origin,reason,files,unique:0,duplicates:0,priorRows:0,values:null}
}
export function reviewPayout(terms:Terms,csv:string,files:string[]):Result {
  const count=Array.isArray(files)?files.length:0
  try{
    guard(id(terms.orderId),'ORDER_ID')
    guard(typeof csv==='string'&&csv.length<=maxLedgerBytes&&new TextEncoder().encode(csv).length<=maxLedgerBytes,'LEDGER')
    guard(count>=1&&count<=maxFileCount,'COUNT')
    const lines=csv.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').replace(/\n$/,'').split('\n')
    guard(lines.shift()===payoutSchema&&lines.length>0&&lines.length<=limits.open+limits.prior,'LEDGER')
    const senders:string[]=[]
    const stripped=lines.map(line=>{
      const [orderId,sender,...rest]=line.split(',')
      guard(id(orderId)&&rest.length===8,'LEDGER')
      guard(/^0x[0-9a-fA-F]{40}$/.test(sender)&&!/^0x0+$/.test(sender),'SENDER')
      if(rest[0]==='CHECK'){
        guard(orderId===terms.orderId,'ORDER_ID')
        senders.push(sender.toLowerCase())
      }else if(rest[0]==='PRIOR')guard(orderId!==terms.orderId,'PRIOR')
      return rest.join(',')
    })
    const ledger=[schema,...stripped].join('\n')
    const {list,saved}=orders19(ledger)
    const first=list[0].order
    guard([10,8453,42161].includes(first.chain)&&first.asset==='USDC','ASSET')
    guard(list.every(x=>x.order.chain===first.chain&&x.order.asset==='USDC'&&
      x.order.recipient.toLowerCase()===first.recipient.toLowerCase()),'MIXED')
    const report=reconcile19(ledger,files)
    guard(!report.summary.fileReview.conflictingFiles&&!report.blockGroups.length,'CONFLICT')
    guard(!report.excludedFiles.length,'EXCLUDED')
    guard(!report.summary.priorConflictingEvents,'PRIOR')
    guard(!report.unpaired.length,'UNPAIRED')
    const records=files.map(x=>readTransfer(x).record)
    const blocks=new Map<string,string>(),byHash=new Map<string,string>()
    for(const r of records){
      const value=r.blockHash+':'+utcInstant(r.timestamp)
      guard(!blocks.has(r.block)||blocks.get(r.block)===value,'CONFLICT')
      guard(!byHash.has(r.blockHash)||byHash.get(r.blockHash)===r.block,'CONFLICT')
      blocks.set(r.block,value);byHash.set(r.blockHash,r.block)
    }
    let paid=0n
    for(const [i,item] of report.items.entries()){
      for(const flag of item.flags)guard(flag==='REVIEW'||flag==='REPEATED',flag)
      guard(item.files.length>0,'MISSING')
      guard(item.priorRelatedLines.length===0,'PRIOR')
      guard(item.files.every(j=>records[j-1].sender===senders[i]),'SENDER')
      // reconcile19 already checked all copies. Count each instructed event once.
      paid+=validate(list[i].order).units
    }
    const values=totals(terms,paid)
    return {origin:'LOCAL_INPUT',files:count,unique:list.length,duplicates:count-list.length,
      priorRows:saved,reason:count>list.length?'REPEATED':values.finding,values}
  }catch(err){
    const reason=err instanceof Error?err.message:''
    const known=['ORDER_ID','LEDGER','COUNT','SENDER','PRIOR','ASSET','MIXED','CONFLICT','EXCLUDED','UNPAIRED',
      'REUSED','MISSING','POSITION','NETWORK','RECIPIENT','QUANTITY','AMOUNT','FILE','CONTRACT','INDEX','HASH']
    return hold('LOCAL_INPUT',known.includes(reason)?reason:'LEDGER',count)
  }
}

// No simulated file is ever interpreted as a live receipt.
export function samplePayout(index:number):Result{
  if(index===3)return hold('SIMULATED','CONFLICT',2)
  guard([0,1,2].includes(index),'SAMPLE')
  const values=totals({orderId:'EXAMPLE',gross:'10000',fee:'5',swap:'9988'},units(index===1?'9983':'9977'))
  return {origin:'SIMULATED',files:index===0?1:2,unique:index===1?2:1,duplicates:index===2?1:0,
    priorRows:0,reason:index===2?'REPEATED':values.finding,values}
}
export function countReport(r:Result){
  return {version:1,source:r.origin,review:'HUMAN_REQUIRED',files:r.files,
    matchedEvents:r.values?r.unique:null,duplicateFiles:r.values?r.duplicates:null,
    reason:r.reason,authenticated:false,settlement:false,mayPay:false}
}
export async function readPayoutFiles(terms:Terms,ledger:Pick<File,'size'|'text'>,
  selected:Pick<File,'size'|'text'>[],current:()=>boolean):Promise<Result|null>{
  const input={...terms},files=[...selected]
  try{
    if(!current())return null
    guard(ledger.size>0&&ledger.size<=maxLedgerBytes,'LEDGER')
    guard(files.length>=1&&files.length<=maxFileCount&&files.every(f=>f.size>0&&f.size<=maxFileBytes),'FILE')
    const csv=await ledger.text(),raw:string[]=[]
    for(const f of files){if(!current())return null;raw.push(await f.text())}
    return current()?reviewPayout(input,csv,raw):null
  }catch{return current()?hold('LOCAL_INPUT','FILE',files.length):null}
}

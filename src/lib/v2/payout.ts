// One order in one output asset. No network access, credits or signing.
// CHECK rows are independent payout instructions, not a copy of the uploaded JSON.
import {decimal, validate} from './receipt-check.ts'
import {readTransfer, utcInstant} from './recheck.ts'
import {orders19, reconcile19, schema, limits} from './orders.ts'
import {linkExecution, maxRecordBytes} from './execution.ts'
import {mergeRegisters, checkClaims, writeRegister, claimLimits} from './claims.ts'

export const payoutSchema='order_id,sender,'+schema
// gross, fee and swap may stay empty when quote and fill records supply them.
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
// MANUAL: amounts typed by the reviewer. RECORDS: taken from a quote file and a fill file that passed
// the format, time, unit and fee checks. Neither says the source is authentic.
export type TermsInput='MANUAL'|'RECORDS'|'SIMULATED'
// Optional event claim register (claims.ts). organization separates equal order IDs issued by
// different teams or merchants. Several copies of one register are merged before the check.
export type ClaimInput={organization:string; registers:string[]}
// CLEAR: new claims recorded. RETRY: this order already held every listed event.
// CONTESTED: another order holds a listed event. CHANGED: this order holds events it no longer lists.
// copies: register files merged for this review. register: the merged text with this order's new claims.
export type ClaimResult={state:'CLEAR'|'RETRY'|'CONTESTED'|'CHANGED'; events:number; recorded:number;
  contested:number; stale:number; order:string; others:string[]; copies:number; register:string}
export type Result={origin:Origin; termsInput:TermsInput; files:number; unique:number; duplicates:number; priorRows:number;
  reason:string; values:ReturnType<typeof totals>|null; claims:ClaimResult|null}
function hold(origin:Origin,reason:string,files=0,termsInput:TermsInput=origin==='SIMULATED'?'SIMULATED':'MANUAL',
  claims:ClaimResult|null=null):Result {
  return {origin,termsInput,reason,files,unique:0,duplicates:0,priorRows:0,values:null,claims}
}
export const recordCount=2
export function reviewPayout(terms:Terms,csv:string,files:string[],executionRecords:string[]=[],
  claimInput:ClaimInput|null=null):Result {
  const count=Array.isArray(files)?files.length:0
  const termsInput:TermsInput=Array.isArray(executionRecords)&&executionRecords.length?'RECORDS':'MANUAL'
  let claims:ClaimResult|null=null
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
    if(claimInput){
      // Record this order's events before any other check, so a later order that lists the same
      // event is held even when this review stops for another reason.
      const c=checkClaims(mergeRegisters(claimInput.registers),claimInput.organization,terms.orderId,list.map(x=>x.identity))
      claims={state:c.contested?'CONTESTED':c.stale?'CHANGED':c.recorded?'CLEAR':'RETRY',events:c.events,recorded:c.recorded,
        contested:c.contested,stale:c.stale,order:c.order,others:c.others,copies:claimInput.registers.length,
        register:writeRegister(c.next)}
      guard(!c.contested,'CLAIMED')
      guard(!c.stale,'CLAIM_CHANGED')
    }
    let used=terms
    if(termsInput==='RECORDS'){
      // The records must belong to this order and this USDC network. Typed amounts, if any, must agree.
      const linked=linkExecution(executionRecords,{orderId:terms.orderId,chainId:first.chain})
      for(const k of ['gross','fee','swap'] as const)if(terms[k]!=='')guard(units(terms[k])===units(linked[k]),'TERMS_MISMATCH')
      used={...terms,...linked}
    }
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
    const values=totals(used,paid)
    return {origin:'LOCAL_INPUT',termsInput,files:count,unique:list.length,duplicates:count-list.length,
      priorRows:saved,reason:count>list.length?'REPEATED':values.finding,values,claims}
  }catch(err){
    const reason=err instanceof Error?err.message:''
    const known=['ORDER_ID','LEDGER','COUNT','SENDER','PRIOR','ASSET','MIXED','CONFLICT','EXCLUDED','UNPAIRED',
      'REUSED','MISSING','POSITION','NETWORK','RECIPIENT','QUANTITY','AMOUNT','FILE','CONTRACT','INDEX','HASH',
      'RECORD','RECORD_ORDER','RECORD_NETWORK','RECORD_UNITS','RECORD_INPUT','PARTIAL','EXPIRED','FEE_MODE','FEE_TWICE','TERMS_MISMATCH',
      'CLAIMED','CLAIM_CHANGED','REGISTER','REGISTER_MISMATCH','REGISTER_FULL','ORG']
    return hold('LOCAL_INPUT',known.includes(reason)?reason:'LEDGER',count,termsInput,claims)
  }
}

// No simulated file is ever interpreted as a live receipt.
export function samplePayout(index:number):Result{
  if(index===3)return hold('SIMULATED','CONFLICT',2)
  guard([0,1,2].includes(index),'SAMPLE')
  const values=totals({orderId:'EXAMPLE',gross:'10000',fee:'5',swap:'9988'},units(index===1?'9983':'9977'))
  return {origin:'SIMULATED',termsInput:'SIMULATED',files:index===0?1:2,unique:index===1?2:1,duplicates:index===2?1:0,
    priorRows:0,reason:index===2?'REPEATED':values.finding,values,claims:null}
}
// Counts only. Fingerprints and the register itself stay out of the saved counts.
export function countReport(r:Result){
  const c=r.claims
  return {version:1,source:r.origin,terms:r.termsInput,review:'HUMAN_REQUIRED',files:r.files,
    matchedEvents:r.values?r.unique:null,duplicateFiles:r.values?r.duplicates:null,
    claims:c?{state:c.state,events:c.events,recorded:c.recorded,contested:c.contested,stale:c.stale}:null,
    reason:r.reason,authenticated:false,settlement:false,mayPay:false}
}
export type ClaimFiles={organization:string; registers:Pick<File,'size'|'text'>[]}
export async function readPayoutFiles(terms:Terms,ledger:Pick<File,'size'|'text'>,
  selected:Pick<File,'size'|'text'>[],current:()=>boolean,recordFiles:Pick<File,'size'|'text'>[]=[],
  claimFiles:ClaimFiles|null=null):Promise<Result|null>{
  const input={...terms},files=[...selected],kept=[...recordFiles]
  const claim=claimFiles?{organization:claimFiles.organization,registers:[...claimFiles.registers]}:null
  const termsInput:TermsInput=kept.length?'RECORDS':'MANUAL'
  try{
    if(!current())return null
    guard(ledger.size>0&&ledger.size<=maxLedgerBytes,'LEDGER')
    guard(files.length>=1&&files.length<=maxFileCount&&files.every(f=>f.size>0&&f.size<=maxFileBytes),'FILE')
    if(kept.length&&!(kept.length===recordCount&&kept.every(f=>f.size>0&&f.size<=maxRecordBytes)))
      return current()?hold('LOCAL_INPUT','RECORD',files.length,termsInput):null
    if(claim&&!(claim.registers.length>=1&&claim.registers.length<=claimLimits.files&&
      claim.registers.every(f=>f.size>0&&f.size<=claimLimits.bytes)))
      return current()?hold('LOCAL_INPUT','REGISTER',files.length,termsInput):null
    const csv=await ledger.text(),raw:string[]=[],records:string[]=[],registers:string[]=[]
    for(const f of files){if(!current())return null;raw.push(await f.text())}
    for(const f of kept){if(!current())return null;records.push(await f.text())}
    for(const f of claim?.registers??[]){if(!current())return null;registers.push(await f.text())}
    return current()?reviewPayout(input,csv,raw,records,claim?{organization:claim.organization,registers}:null):null
  }catch{return current()?hold('LOCAL_INPUT','FILE',files.length,termsInput):null}
}

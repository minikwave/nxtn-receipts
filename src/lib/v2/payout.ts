// One order in one output asset. No network access, credits or signing.
// CHECK rows are independent payout instructions, not a copy of the uploaded JSON.
import {decimal, validate} from './receipt-check.ts'
import {readTransfer, utcInstant} from './recheck.ts'
import {orders19, reconcile19, schema, limits} from './orders.ts'
import {inspectBatch} from './batch.ts'
import {linkExecution, maxRecordBytes} from './execution.ts'
import {mergeRegisters, checkClaims, writeRegister, claimLimits, registerCapacity} from './claims.ts'
import {registerHandoff} from './register-handoff.ts'
import type {RegisterHandoff} from './register-handoff.ts'

export const payoutSchema='order_id,sender,'+schema
// gross, fee and swap may stay empty when quote and fill records supply them.
export type Terms={orderId:string; gross:string; fee:string; swap:string}
export type TermField='gross'|'fee'|'swap'
const termFields:TermField[]=['gross','fee','swap']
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
  contested:number; stale:number; order:string; others:string[]; copies:number; register:string; capacity:ReturnType<typeof registerCapacity>;
  handoff:RegisterHandoff}
// Where a reviewer finds the evidence again for one reason. rows: payout CSV rows, header = row 1.
// files: positions of the selected transfer files in the order the browser passed them, first = 1.
// fields: typed amounts that differ from the quote and fill records. For the current screen only:
// countReport keeps how many rows and files each reason points at, never the positions.
export type Where={reason:string; rows:number[]; files:number[]; fields:TermField[]}
// NO_PRIOR: the CSV has no PRIOR rows, so an earlier credit of the same transfer cannot be seen.
// NO_REGISTER: no event claim register, so another order listing the same transfer is not checked.
// REGISTER_SCOPE: selected copies cannot prove that every reviewer supplied their latest copy.
export type Warning='NO_PRIOR'|'NO_REGISTER'|'REGISTER_SCOPE'
export type Result={origin:Origin; termsInput:TermsInput; files:number; unique:number; duplicates:number; priorRows:number;
  reason:string; values:ReturnType<typeof totals>|null; claims:ClaimResult|null; where:Where[]; warnings:Warning[]}
function hold(origin:Origin,reason:string,files=0,termsInput:TermsInput=origin==='SIMULATED'?'SIMULATED':'MANUAL',
  claims:ClaimResult|null=null,where:Where[]=[],warnings:Warning[]=[]):Result {
  return {origin,termsInput,reason,files,unique:0,duplicates:0,priorRows:0,values:null,claims,where,warnings}
}
const positions=(xs:number[])=>[...new Set(xs.filter(n=>Number.isSafeInteger(n)&&n>0))].sort((a,b)=>a-b)
const at=(reason:string,rows:number[]=[],files:number[]=[],fields:TermField[]=[]):Where=>
  ({reason,rows:positions(rows),files:positions(files),fields:[...fields]})
// Every reason found at the stage where the review stopped. The first one is the result's reason.
// No parameter properties: the tests load this file through Node's type stripping.
class Held extends Error{where:Where[];constructor(where:Where[]){super(where[0].reason);this.where=where}}
// Merges locations per reason and keeps the order in which reasons were first met.
function collect(){
  const list:Where[]=[]
  return {list,add(w:Where){
    const same=list.find(x=>x.reason===w.reason)
    if(!same){list.push(w);return}
    same.rows=positions([...same.rows,...w.rows]);same.files=positions([...same.files,...w.files])
    same.fields=termFields.filter(k=>same.fields.includes(k)||w.fields.includes(k))
  }}
}
const known=['ORDER_ID','LEDGER','COUNT','SENDER','PRIOR','ASSET','MIXED','CONFLICT','EXCLUDED','UNPAIRED',
  'REUSED','MISSING','POSITION','NETWORK','RECIPIENT','QUANTITY','AMOUNT','FILE','CONTRACT','INDEX','HASH',
  'RECORD','RECORD_ORDER','RECORD_NETWORK','RECORD_UNITS','RECORD_INPUT','PARTIAL','EXPIRED','FEE_MODE','FEE_TWICE','TERMS_MISMATCH',
  'CLAIMED','CLAIM_CHANGED','REGISTER','REGISTER_MISMATCH','REGISTER_FULL','REGISTER_HISTORY','ORG']
export const recordCount=2
export function reviewPayout(terms:Terms,csv:string,files:string[],executionRecords:string[]=[],
  claimInput:ClaimInput|null=null):Result {
  const count=Array.isArray(files)?files.length:0
  const termsInput:TermsInput=Array.isArray(executionRecords)&&executionRecords.length?'RECORDS':'MANUAL'
  let claims:ClaimResult|null=null,priorRows:number|null=null
  // Missing history is reported with every result, held or not. It never blocks and never clears a review.
  const warnings=():Warning[]=>[...(priorRows===0?['NO_PRIOR' as const]:[]),...(claimInput?['REGISTER_SCOPE' as const]:['NO_REGISTER' as const])]
  try{
    guard(id(terms.orderId),'ORDER_ID')
    guard(typeof csv==='string'&&csv.length<=maxLedgerBytes&&new TextEncoder().encode(csv).length<=maxLedgerBytes,'LEDGER')
    guard(count>=1&&count<=maxFileCount,'COUNT')
    const lines=csv.replace(/^\uFEFF/,'').replaceAll('\r\n','\n').replace(/\n$/,'').split('\n')
    if(lines.shift()!==payoutSchema)throw new Held([at('LEDGER',[1])])
    guard(lines.length>0&&lines.length<=limits.open+limits.prior,'LEDGER')
    const senders:string[]=[]
    const stripped=lines.map((line,i)=>{
      const stop=(reason:string)=>{throw new Held([at(reason,[i+2])])}
      const [orderId,sender,...rest]=line.split(',')
      if(!(id(orderId)&&rest.length===8))stop('LEDGER')
      if(!(/^0x[0-9a-fA-F]{40}$/.test(sender)&&!/^0x0+$/.test(sender)))stop('SENDER')
      if(rest[0]==='CHECK'){
        if(orderId!==terms.orderId)stop('ORDER_ID')
        senders.push(sender.toLowerCase())
      }else if(rest[0]==='PRIOR'&&orderId===terms.orderId)stop('PRIOR')
      return rest.join(',')
    })
    const ledger=[schema,...stripped].join('\n')
    const parsed=orders19(ledger),list=parsed.list
    priorRows=parsed.saved
    const first=list[0].order
    if(!([10,8453,42161].includes(first.chain)&&first.asset==='USDC'))throw new Held([at('ASSET',[list[0].n])])
    const mixed=list.filter(x=>!(x.order.chain===first.chain&&x.order.asset==='USDC'&&
      x.order.recipient.toLowerCase()===first.recipient.toLowerCase()))
    if(mixed.length)throw new Held([at('MIXED',[list[0].n,...mixed.map(x=>x.n)])])
    if(claimInput){
      // Record this order's events before any other check, so a later order that lists the same
      // event is held even when this review stops for another reason.
      const c=checkClaims(mergeRegisters(claimInput.registers),claimInput.organization,terms.orderId,list.map(x=>x.identity))
      const updatedRegister=writeRegister(c.next)
      claims={state:c.contested?'CONTESTED':c.stale?'CHANGED':c.recorded?'CLEAR':'RETRY',events:c.events,recorded:c.recorded,
        contested:c.contested,stale:c.stale,order:c.order,others:c.others,copies:claimInput.registers.length,
        register:updatedRegister,capacity:registerCapacity(c.next),handoff:registerHandoff(claimInput.registers,updatedRegister)}
      if(c.contested)throw new Held([at('CLAIMED',list.filter(x=>c.contestedIdentities.includes(x.identity)).map(x=>x.n))])
      // Stale claims belong to rows this CSV no longer has, so there is no row to point at.
      guard(!c.stale,'CLAIM_CHANGED')
    }
    let used=terms
    if(termsInput==='RECORDS'){
      // The records must belong to this order and this USDC network. Typed amounts, if any, must agree.
      // The first malformed or differing amount decides the reason. Later differences are listed with it.
      const linked=linkExecution(executionRecords,{orderId:terms.orderId,chainId:first.chain})
      const differ:TermField[]=[]
      for(const k of termFields){
        if(terms[k]==='')continue
        let typed:bigint
        try{typed=units(terms[k])}catch(err){if(differ.length)break;throw err}
        if(typed!==units(linked[k]))differ.push(k)
      }
      if(differ.length)throw new Held([at('TERMS_MISMATCH',[],[],differ)])
      used={...terms,...linked}
    }
    const report=reconcile19(ledger,files)
    // Each check below adds its rows and files. The review stops after the last one, so the reviewer
    // sees every location at once. The order of the checks still decides the result's reason.
    const found=collect()
    if(report.summary.fileReview.conflictingFiles||report.blockGroups.length){
      const checked=count>1?inspectBatch(files).rows:[]
      found.add(at('CONFLICT',report.blockGroups.flatMap(g=>[...g.checks,...g.prior]),
        [...checked.flatMap(r=>r.conflict.length?[r.position,...r.conflict]:[]),...report.blockGroups.flatMap(g=>g.files)]))
    }
    if(report.excludedFiles.length)found.add(at('EXCLUDED',[],report.excludedFiles))
    if(report.summary.priorConflictingEvents)found.add(at('PRIOR',report.repeatedPrior.filter(p=>p.conflict).flatMap(p=>p.lines)))
    if(report.unpaired.length)found.add(at('UNPAIRED',[],report.unpaired))
    const records=files.map(x=>readTransfer(x).record)
    const blocks=new Map<string,{value:string,file:number}>(),byHash=new Map<string,{block:string,file:number}>()
    for(const [j,r] of records.entries()){
      const value=r.blockHash+':'+utcInstant(r.timestamp)
      const a=blocks.get(r.block),b=byHash.get(r.blockHash)
      if(a&&a.value!==value)found.add(at('CONFLICT',[],[a.file,j+1]))
      if(b&&b.block!==r.block)found.add(at('CONFLICT',[],[b.file,j+1]))
      if(!a)blocks.set(r.block,{value,file:j+1})
      if(!b)byHash.set(r.blockHash,{block:r.block,file:j+1})
    }
    let paid=0n
    for(const [i,item] of report.items.entries()){
      const flagged=item.flags.filter(f=>f!=='REVIEW'&&f!=='REPEATED')
      // For a difference in one field, point only at the files that differ in that field.
      const order=list[i].order,v=validate(order)
      const differs=(flag:string,j:number)=>{
        const r=records[j-1]
        return flag==='ASSET'?r.asset!==order.asset:flag==='RECIPIENT'?r.recipient!==v.recipient:
          flag==='QUANTITY'?r.asset===order.asset&&r.units!==v.units.toString():true
      }
      for(const flag of flagged)found.add(at(flag,
        [item.line,...(flag==='PRIOR'?item.priorExactLines:flag==='REUSED'?item.other:[])],
        [...item.files.filter(j=>differs(flag,j)),...(flag==='CONFLICT'||flag==='POSITION'?item.related:[])]))
      if(!item.files.length&&!flagged.length)found.add(at('MISSING',[item.line]))
      if(item.priorRelatedLines.length)found.add(at('PRIOR',[item.line,...item.priorRelatedLines],item.files))
      const wrong=item.files.filter(j=>records[j-1].sender!==senders[i])
      if(wrong.length)found.add(at('SENDER',[item.line],wrong))
      // reconcile19 already checked all copies. Count each instructed event once.
      paid+=v.units
    }
    if(found.list.length)throw new Held(found.list)
    const values=totals(used,paid)
    const repeats=collect()
    if(count>list.length)for(const g of report.repeatedFiles)repeats.add(at('REPEATED',g.checks,g.files))
    return {origin:'LOCAL_INPUT',termsInput,files:count,unique:list.length,duplicates:count-list.length,
      priorRows:parsed.saved,reason:count>list.length?'REPEATED':values.finding,values,claims,where:repeats.list,warnings:warnings()}
  }catch(err){
    const message=err instanceof Error?err.message:''
    const reason=known.includes(message)?message:'LEDGER'
    let where:Where[]=[]
    if(err instanceof Held)where=err.where.map((w,k)=>k===0?{...w,reason}:w)
    else{
      // The CSV parser and the file reader number what they reject: rows, or file positions for FILE.
      const line=(err as {line?:unknown}).line
      if(typeof line==='number'&&Number.isSafeInteger(line)&&line>0)where=[reason==='FILE'?at(reason,[],[line]):at(reason,[line])]
    }
    return hold('LOCAL_INPUT',reason,count,termsInput,claims,where,warnings())
  }
}

// No simulated file is ever interpreted as a live receipt.
export function samplePayout(index:number):Result{
  if(index===3)return hold('SIMULATED','CONFLICT',2,'SIMULATED',null,[at('CONFLICT',[2],[1,2])])
  guard([0,1,2].includes(index),'SAMPLE')
  const values=totals({orderId:'EXAMPLE',gross:'10000',fee:'5',swap:'9988'},units(index===1?'9983':'9977'))
  return {origin:'SIMULATED',termsInput:'SIMULATED',files:index===0?1:2,unique:index===1?2:1,duplicates:index===2?1:0,
    priorRows:0,reason:index===2?'REPEATED':values.finding,values,claims:null,
    where:index===2?[at('REPEATED',[2],[1,2])]:[],warnings:[]}
}
// Counts only. Fingerprints, the register, row numbers and file positions stay out of the saved counts.
export function countReport(r:Result){
  const c=r.claims
  return {version:2,source:r.origin,terms:r.termsInput,review:'HUMAN_REQUIRED',files:r.files,
    matchedEvents:r.values?r.unique:null,duplicateFiles:r.values?r.duplicates:null,
    claims:c?{state:c.state,events:c.events,recorded:c.recorded,contested:c.contested,stale:c.stale}:null,
    reason:r.reason,whereCounts:r.where.map(w=>({reason:w.reason,rows:w.rows.length,files:w.files.length,fields:w.fields.length})),
    warnings:[...r.warnings],authenticated:false,settlement:false,mayPay:false}
}
export type ClaimFiles={organization:string; registers:Pick<File,'size'|'text'>[]}
export async function readPayoutFiles(terms:Terms,ledger:Pick<File,'size'|'text'>,
  selected:Pick<File,'size'|'text'>[],current:()=>boolean,recordFiles:Pick<File,'size'|'text'>[]=[],
  claimFiles:ClaimFiles|null=null):Promise<Result|null>{
  const input={...terms},files=[...selected],kept=[...recordFiles]
  const claim=claimFiles?{organization:claimFiles.organization,registers:[...claimFiles.registers]}:null
  const termsInput:TermsInput=kept.length?'RECORDS':'MANUAL'
  const early:Warning[]=claim?['REGISTER_SCOPE']:['NO_REGISTER']
  try{
    if(!current())return null
    guard(ledger.size>0&&ledger.size<=maxLedgerBytes,'LEDGER')
    guard(files.length>=1&&files.length<=maxFileCount&&files.every(f=>f.size>0&&f.size<=maxFileBytes),'FILE')
    if(kept.length&&!(kept.length===recordCount&&kept.every(f=>f.size>0&&f.size<=maxRecordBytes)))
      return current()?hold('LOCAL_INPUT','RECORD',files.length,termsInput,null,[],early):null
    if(claim&&!(claim.registers.length>=1&&claim.registers.length<=claimLimits.files&&
      claim.registers.every(f=>f.size>0&&f.size<=claimLimits.bytes)))
      return current()?hold('LOCAL_INPUT','REGISTER',files.length,termsInput,null,[],early):null
    const csv=await ledger.text(),raw:string[]=[],records:string[]=[],registers:string[]=[]
    for(const f of files){if(!current())return null;raw.push(await f.text())}
    for(const f of kept){if(!current())return null;records.push(await f.text())}
    for(const f of claim?.registers??[]){if(!current())return null;registers.push(await f.text())}
    return current()?reviewPayout(input,csv,raw,records,claim?{organization:claim.organization,registers}:null):null
  }catch{return current()?hold('LOCAL_INPUT','FILE',files.length,termsInput,null,[],early):null}
}

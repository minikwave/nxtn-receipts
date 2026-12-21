// Quote and fill originals for one payout order, read as two separate files.
// Format, time, unit and fee checks only: neither file proves who wrote it or that it is true.
// No network access, signing or credits. A record never authorizes a payment.
import {networks,decimal} from './receipt-check.ts'
import {validTime,utcInstant} from './recheck.ts'

export const maxRecordBytes=4096
export const recordKind='NEXTON_EXECUTION_RECORD'
const quoteKeys=['version','kind','type','orderId','chainId','inputContract','inputDecimals','inputUnits',
  'outputContract','outputDecimals','grossOutputUnits','feeUnits','feeMode','issuedUTC','expiresUTC','source'] as const
const fillKeys=['version','kind','type','orderId','chainId','inputContract','inputDecimals','inputUnits',
  'outputContract','outputDecimals','outputUnits','outputBasis','partial','filledUTC','source'] as const
export type FeeMode='OUTPUT_ONCE'|'INPUT'|'SEPARATE'|'NONE'
export type QuoteRecord={version:1; kind:typeof recordKind; type:'QUOTE'; orderId:string; chainId:number;
  inputContract:string; inputDecimals:number; inputUnits:string; outputContract:string; outputDecimals:number;
  grossOutputUnits:string; feeUnits:string; feeMode:FeeMode; issuedUTC:string; expiresUTC:string; source:string}
export type FillRecord={version:1; kind:typeof recordKind; type:'FILL'; orderId:string; chainId:number;
  inputContract:string; inputDecimals:number; inputUnits:string; outputContract:string; outputDecimals:number;
  outputUnits:string; outputBasis:'GROSS'|'NET'; partial:boolean; filledUTC:string; source:string}
export type LinkedTerms={gross:string; fee:string; swap:string}

const fail=(reason:string):never=>{throw Error(reason)}
const guard=(value:unknown,reason:string)=>{if(!value)fail(reason)}
const max=(1n<<256n)-1n
const orderId=(s:unknown)=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(s)
const contract=(s:unknown)=>typeof s==='string'&&/^0x[0-9a-fA-F]{40}$/.test(s)&&!/^0x0{40}$/.test(s)
const decimals=(n:unknown)=>Number.isInteger(n)&&(n as number)>=0&&(n as number)<=36
const chain=(n:unknown)=>Number.isSafeInteger(n)&&(n as number)>0
function amount(s:unknown){
  guard(typeof s==='string'&&/^(0|[1-9][0-9]{0,77})$/.test(s),'RECORD')
  const n=BigInt(s as string)
  guard(n<=max,'RECORD')
  return n
}

// Flat ASCII JSON with exactly the keys of its type, each once, no escapes and no nested values.
export function readExecutionRecord(raw:string):QuoteRecord|FillRecord{
  guard(typeof raw==='string'&&raw.length>0&&new TextEncoder().encode(raw).length<=maxRecordBytes,'RECORD')
  guard(!/[^\x09\x0a\x0d\x20-\x7e]|\\/.test(raw),'RECORD')
  let r:Record<string,unknown>
  try{r=JSON.parse(raw)}catch{return fail('RECORD')}
  guard(r&&typeof r==='object'&&!Array.isArray(r),'RECORD')
  const type=r.type
  guard(type==='QUOTE'||type==='FILL','RECORD')
  const keys:readonly string[]=type==='QUOTE'?quoteKeys:fillKeys
  const seen=Array.from(raw.matchAll(/"([^"]*)"\s*:/g),m=>m[1])
  guard(seen.length===keys.length&&new Set(seen).size===seen.length&&Object.keys(r).length===keys.length&&
    keys.every(k=>Object.hasOwn(r,k)),'RECORD')
  for(const v of Object.values(r))guard(['string','number','boolean'].includes(typeof v),'RECORD')
  guard(r.version===1&&r.kind===recordKind,'RECORD')
  guard(orderId(r.orderId)&&chain(r.chainId)&&contract(r.inputContract)&&contract(r.outputContract)&&
    decimals(r.inputDecimals)&&decimals(r.outputDecimals),'RECORD')
  guard(typeof r.source==='string'&&/^[A-Za-z0-9][A-Za-z0-9_.-]{0,31}$/.test(r.source),'RECORD')
  amount(r.inputUnits)
  if(type==='QUOTE'){
    amount(r.grossOutputUnits);amount(r.feeUnits)
    guard(['OUTPUT_ONCE','INPUT','SEPARATE','NONE'].includes(r.feeMode as string),'RECORD')
    guard(validTime(r.issuedUTC as string)&&validTime(r.expiresUTC as string),'RECORD')
    return r as QuoteRecord
  }
  amount(r.outputUnits)
  guard((r.outputBasis==='GROSS'||r.outputBasis==='NET')&&typeof r.partial==='boolean','RECORD')
  guard(validTime(r.filledUTC as string),'RECORD')
  return r as FillRecord
}

/**
 * Links one quote and one fill to the payout order and its USDC network, then gives the terms the
 * payout formula needs: gross quote, agreed fee and gross swap output, in USDC. Throws a reason code
 * when the records cannot be linked or fall outside the formula (expiry, partial fill, unit mix, a fee
 * taken another way or twice). A quote on another network is never joined to a USDC payout.
 */
export function linkExecution(raws:string[],payout:{orderId:string; chainId:number}):LinkedTerms{
  guard(Array.isArray(raws)&&raws.length===2,'RECORD')
  const records=raws.map(readExecutionRecord)
  const quote=records.find((r):r is QuoteRecord=>r.type==='QUOTE')
  const fill=records.find((r):r is FillRecord=>r.type==='FILL')
  guard(quote&&fill,'RECORD')
  const q=quote as QuoteRecord,f=fill as FillRecord
  guard(q.orderId===payout.orderId&&f.orderId===payout.orderId,'RECORD_ORDER')
  const net=networks.find(n=>n.id===payout.chainId)
  const usdc=net&&!net.test&&net.token?.symbol==='USDC'?net.token:undefined
  guard(usdc,'RECORD_NETWORK')
  const lower=(s:string)=>s.toLowerCase()
  guard(q.chainId===payout.chainId&&f.chainId===payout.chainId&&
    lower(q.outputContract)===usdc!.address&&lower(f.outputContract)===usdc!.address,'RECORD_NETWORK')
  guard(q.outputDecimals===usdc!.decimals&&f.outputDecimals===usdc!.decimals,'RECORD_UNITS')
  guard(lower(q.inputContract)===lower(f.inputContract)&&q.inputDecimals===f.inputDecimals,'RECORD_UNITS')
  const issued=utcInstant(q.issuedUTC),expires=utcInstant(q.expiresUTC),filled=utcInstant(f.filledUTC)
  guard(issued<expires&&issued<=filled&&filled<=expires,'EXPIRED')
  const quotedIn=BigInt(q.inputUnits),filledIn=BigInt(f.inputUnits)
  guard(filledIn<=quotedIn,'RECORD_INPUT')
  guard(!f.partial&&filledIn===quotedIn,'PARTIAL')
  const fee=BigInt(q.feeUnits)
  guard(q.feeMode==='OUTPUT_ONCE'||(q.feeMode==='NONE'&&fee===0n),'FEE_MODE')
  // A fill already net of an output fee would have the fee subtracted twice by the formula.
  guard(f.outputBasis==='GROSS'||fee===0n,'FEE_TWICE')
  const d=usdc!.decimals
  return {gross:decimal(BigInt(q.grossOutputUnits),d),fee:decimal(fee,d),swap:decimal(BigInt(f.outputUnits),d)}
}

/** Blank templates, so a team can fill them from its own order system and venue exports. */
export function recordTemplate(type:'QUOTE'|'FILL'){
  const common={version:1,kind:recordKind,type,orderId:'',chainId:8453,inputContract:'',inputDecimals:18,inputUnits:'',
    outputContract:networks.find(n=>n.id===8453)!.token!.address,outputDecimals:6}
  return JSON.stringify(type==='QUOTE'
    ?{...common,grossOutputUnits:'',feeUnits:'',feeMode:'OUTPUT_ONCE',issuedUTC:'',expiresUTC:'',source:''}
    :{...common,outputUnits:'',outputBasis:'GROSS',partial:false,filledUTC:'',source:''},null,2)
}

// Event claim register for /payout. It records which order listed which transfer event as its
// payout, so the same event cannot quietly serve two orders. Only fingerprints are stored:
// no order ID, organization ID, transaction hash, address or amount appears in the file.
// A register is review evidence. It never authorizes a payment, a reissue or a settlement.
import {sha256Hex} from './sha256.ts'

export const claimKind='NEXTON_EVENT_CLAIMS'
// Each accepted CLAIM reserves one RELEASE slot for its entire lifetime. A legacy register
// containing 10,000 CLAIMs can therefore still cancel every order without deleting history.
export const claimLimits={bytes:4_000_000,entries:20_000,claims:10_000,files:10,rounds:1000}
export type ClaimEntry={type:'CLAIM'|'RELEASE'; event:string; order:string; round:number}
export type Register={version:1; kind:typeof claimKind; register:string; mayPay:false; entries:ClaimEntry[]}

function must(ok:unknown,code='REGISTER'):asserts ok{if(!ok)throw Error(code)}
const claimCount=(r:Register)=>r.entries.filter(e=>e.type==='CLAIM').length
function checkCapacity(r:Register,code='REGISTER_FULL'){
  must(r.entries.length<=claimLimits.entries&&claimCount(r)<=claimLimits.claims,code)
}
export function registerCapacity(r:Register){
  const claims=claimCount(r)
  return {claims,events:r.entries.length,releases:r.entries.length-claims}
}
const hex=(s:unknown,n:number)=>typeof s==='string'&&s.length===n&&/^[0-9a-f]+$/.test(s)
export const validId=(s:unknown)=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/.test(s)
// The register ID is random per register and salts every fingerprint, so two registers never
// share fingerprints. Anyone holding the file and a candidate value can still test a match:
// keep the register inside the team that reviews payouts.
export const eventPrint=(register:string,identity:string)=>sha256Hex(['NEXTON_EVENT_CLAIMS_V1','EVENT',register,identity].join('\n'))
export function orderPrint(register:string,organization:string,orderId:string){
  must(validId(organization),'ORG')
  must(validId(orderId),'ORDER_ID')
  return sha256Hex(['NEXTON_EVENT_CLAIMS_V1','ORDER',register,organization,orderId].join('\n'))
}
export function newRegister(id:string):Register{
  must(hex(id,32))
  return {version:1,kind:claimKind,register:id,mayPay:false,entries:[]}
}
const sortEntries=(a:ClaimEntry,b:ClaimEntry)=>a.event<b.event?-1:a.event>b.event?1:a.order<b.order?-1:a.order>b.order?1:
  a.round-b.round||(a.type===b.type?0:a.type==='CLAIM'?-1:1)
// One canonical text per register state, so a retry or a second reviewer's identical copy
// produces the same bytes and merging is a plain union.
export function writeRegister(r:Register){
  const rows=[...r.entries].sort(sortEntries).map(e=>JSON.stringify({type:e.type,event:e.event,order:e.order,round:e.round}))
  return '{"version":1,"kind":"'+claimKind+'","register":"'+r.register+'","mayPay":false,"entries":['+
    (rows.length?'\n'+rows.join(',\n')+'\n':'')+']}\n'
}
// Each pair of event and order has claim rounds 1..n. A round above 1 needs every earlier
// round released, and a release needs its claim. Unions of valid copies keep this shape.
function checkRounds(r:Register){
  const claims=new Map<string,Set<number>>(),releases=new Map<string,Set<number>>()
  for(const e of r.entries){
    const map=e.type==='CLAIM'?claims:releases,key=e.event+':'+e.order
    const set=map.get(key)??new Set<number>()
    must(!set.has(e.round))
    set.add(e.round);map.set(key,set)
  }
  for(const [key,rounds] of claims){
    const top=Math.max(...rounds),freed=releases.get(key)??new Set<number>()
    for(let n=1;n<=top;n++){
      must(rounds.has(n))
      if(n<top)must(freed.has(n))
    }
  }
  for(const [key,freed] of releases)for(const n of freed)must(claims.get(key)?.has(n))
}
export function readRegister(raw:string):Register{
  must(typeof raw==='string'&&raw.length>0&&raw.length<=claimLimits.bytes)
  const text=raw.replaceAll('\r\n','\n')
  must(/^[\x20-\x7e\n]*$/.test(text)&&!text.includes('\\'))
  let x:any
  try{x=JSON.parse(text)}catch{must(false)}
  must(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).join()==='version,kind,register,mayPay,entries')
  must(x.version===1&&x.kind===claimKind&&hex(x.register,32)&&x.mayPay===false)
  must(Array.isArray(x.entries)&&x.entries.length<=claimLimits.entries)
  const entries:ClaimEntry[]=x.entries.map((e:any)=>{
    must(e&&typeof e==='object'&&!Array.isArray(e)&&Object.keys(e).join()==='type,event,order,round')
    must((e.type==='CLAIM'||e.type==='RELEASE')&&hex(e.event,64)&&hex(e.order,64))
    must(Number.isSafeInteger(e.round)&&e.round>=1&&e.round<=claimLimits.rounds)
    return {type:e.type,event:e.event,order:e.order,round:e.round}
  })
  const r:Register={version:1,kind:claimKind,register:x.register,mayPay:false,entries}
  checkCapacity(r,'REGISTER')
  checkRounds(r)
  // Only the exact text this page writes is accepted. Hand edits, reordering, repeated keys
  // and repeated entries all change the text.
  must(writeRegister(r)===(text.endsWith('\n')?text:text+'\n'))
  return r
}
export function mergeRegisters(raws:string[]):Register{
  must(Array.isArray(raws)&&raws.length>=1&&raws.length<=claimLimits.files)
  const list=raws.map(readRegister)
  must(list.every(r=>r.register===list[0].register),'REGISTER_MISMATCH')
  const union=new Map<string,ClaimEntry>()
  for(const r of list)for(const e of r.entries)union.set([e.type,e.event,e.order,e.round].join(':'),e)
  const merged:Register={...list[0],entries:[...union.values()]}
  checkCapacity(merged)
  checkRounds(merged)
  return merged
}
// Claims still in force: for each event, the orders whose latest claim round is not released.
function standing(r:Register){
  const top=new Map<string,number>(),freed=new Set<string>()
  for(const e of r.entries){
    const key=e.event+':'+e.order
    if(e.type==='CLAIM')top.set(key,Math.max(top.get(key)??0,e.round))
    else freed.add(key+':'+e.round)
  }
  const byEvent=new Map<string,Map<string,number>>()
  for(const [key,round] of top){
    if(freed.has(key+':'+round))continue
    const [event,order]=key.split(':')
    const holders=byEvent.get(event)??new Map<string,number>()
    holders.set(order,round);byEvent.set(event,holders)
  }
  return {top,byEvent}
}
// contestedIdentities stays in memory for the reviewer's screen. The register never holds it.
export type ClaimCheck={next:Register; order:string; events:number; recorded:number; contested:number; stale:number; others:string[];
  contestedIdentities:string[]}
// identities are chain:hash:index keys of the CHECK rows of one order. The order's claims are
// added whatever the outcome, so a second order listing the same event is held, and so is this
// one when it is reviewed again with the merged register.
export function checkClaims(r:Register,organization:string,orderId:string,identities:string[]):ClaimCheck{
  const mine=orderPrint(r.register,organization,orderId)
  const {top,byEvent}=standing(r)
  const unique=[...new Set(identities)]
  const prints=unique.map(identity=>eventPrint(r.register,identity))
  const added:ClaimEntry[]=[],others=new Set<string>(),contestedIdentities:string[]=[]
  let contested=0
  for(const [k,event] of prints.entries()){
    const holders=byEvent.get(event)??new Map<string,number>()
    const rivals=[...holders.keys()].filter(o=>o!==mine)
    if(rivals.length){contested++;rivals.forEach(o=>others.add(o));contestedIdentities.push(unique[k])}
    if(!holders.has(mine)){
      const round=(top.get(event+':'+mine)??0)+1
      must(round<=claimLimits.rounds,'REGISTER_FULL')
      added.push({type:'CLAIM',event,order:mine,round})
    }
  }
  // Events this order claimed before but no longer lists. A changed instruction needs an
  // explicit cancellation first, so the register keeps the history.
  const listed=new Set(prints)
  let stale=0
  for(const [event,holders] of byEvent)if(holders.has(mine)&&!listed.has(event))stale++
  const next:Register={...r,entries:[...r.entries,...added]}
  checkCapacity(next)
  return {next,order:mine,events:prints.length,recorded:added.length,contested,stale,others:[...others].sort(),contestedIdentities}
}
// Cancelling an order releases every claim it holds. Reviewing it again opens a new round.
export function releaseOrder(r:Register,organization:string,orderId:string){
  const mine=orderPrint(r.register,organization,orderId)
  const added:ClaimEntry[]=[]
  for(const [event,holders] of standing(r).byEvent){
    const round=holders.get(mine)
    if(round)added.push({type:'RELEASE',event,order:mine,round})
  }
  const next:Register={...r,entries:[...r.entries,...added]}
  checkCapacity(next)
  return {next,order:mine,released:added.length}
}
export function registerSummary(r:Register){
  const {byEvent}=standing(r)
  let active=0,contested=0
  for(const holders of byEvent.values()){active+=holders.size;if(holders.size>1)contested++}
  return {entries:r.entries.length,activeClaims:active,contestedEvents:contested}
}

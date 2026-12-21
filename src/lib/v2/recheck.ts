import {check,decimal,validate,transferKind} from './receipt-check.ts';
import {isPublicReference,replayExample} from './receipt-examples.ts';
import type {Order} from './receipt-check.ts';

export const maxBytes=16384;
const fields=[
  'version','mode','chainId','hash','block','blockHash','timestamp','asset','contract',
  'units','decimals','quantity','recipient','sender','index','kind','eventId',
  'attribution','finality','settlement'
] as const;
const envelope=[...fields,'sourceMode','observedUTC','sources','publicReference'];
type Live=Awaited<ReturnType<typeof check>>;
type RecordV1=Pick<Live,typeof fields[number]> & {
  sourceMode:'LIVE_PAIR'|'OFFLINE_REPLAY';observedUTC:string;sources:string[];publicReference:boolean;
};
export type Pending={record:RecordV1; order:Order};
function ensure(x:unknown, reason='INVALID_FILE'):asserts x {
  if(!x)throw Error(reason);
}
export function validTime(t:string){
  if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3,6}(Z|\+00:00)$/.test(t))return false;
  const n=Date.parse(t);
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,23)===t.slice(0,23);
}
// Call only after validTime has accepted a UTC timestamp. Fixed width preserves
// all six fractional digits while treating UTC suffixes consistently.
export function utcInstant(t:string){
  return t.slice(0,20)+t.slice(20).replace(/(?:Z|\+00:00)$/,'').padEnd(6,'0')+'Z';
}
export function sameEvent(a:RecordV1,b:Pick<Live,typeof fields[number]>){
  return fields.every(k=>k==='timestamp'?utcInstant(a[k])===utcInstant(b[k]):a[k]===b[k]);
}

// Version 1 transfer files have a flat set of fields and one array of two host names.
// Uploaded URLs never select endpoints. File contents cannot authorize a payment.
export function readTransfer(raw:string):Pending{
  ensure(typeof raw==='string' && raw.length>0 && raw.length<=maxBytes && new TextEncoder().encode(raw).length<=maxBytes);
  const r=JSON.parse(raw) as RecordV1;
  ensure(r && typeof r==='object' && !Array.isArray(r));
  // Every supported value is plain ASCII without escapes. Reject escaped names,
  // nested objects and repeated keys before interpreting any parsed value.
  ensure(!/[^\x09\x0a\x0d\x20-\x7e]|\\/.test(raw));
  const keys=Array.from(raw.matchAll(/"([^"]*)"\s*:/g),m=>m[1]);
  ensure(keys.length===envelope.length && new Set(keys).size===keys.length &&
    Object.keys(r).length===keys.length && envelope.every(k=>Object.hasOwn(r,k)));
  ensure(r.version===1 && (r.sourceMode==='OFFLINE_REPLAY'||r.sourceMode==='LIVE_PAIR'));
  for(const key of fields){
    if(!['version','chainId','decimals','contract'].includes(key)) ensure(typeof r[key]==='string');
  }
  ensure(typeof r.timestamp==='string' && typeof r.observedUTC==='string' &&
    validTime(r.timestamp)&&validTime(r.observedUTC)&&utcInstant(r.timestamp)<=utcInstant(r.observedUTC));
  const order={chain:r.chainId,asset:r.asset,hash:r.hash,recipient:r.recipient,quantity:r.quantity,
    index:r.index==='native'?'':r.index};
  const {net,token,native,hash,index,units,d,recipient}=validate(order);
  ensure(r.hash===hash && r.recipient===recipient && r.quantity===decimal(units,d) &&
    r.units===String(units) && r.decimals===d && r.contract===(token?.address??null));
  ensure(r.mode===(net.test?'TESTNET':'MAINNET') && (native?r.index==='native':!!index && r.index===index));
  ensure(r.eventId===[r.chainId,hash,r.index].join(':') && /^[1-9]\d{0,19}$/.test(r.block) &&
    /^0x[0-9a-f]{64}$/.test(r.blockHash)&&/^0x[0-9a-f]{40}$/.test(r.sender));
  ensure(r.sender!==recipient && r.kind===transferKind(token,r.sender) && (!native||r.kind==='TRANSFER'));
  ensure(r.attribution==='UNATTRIBUTED' && r.finality==='NOT_ASSESSED' && r.settlement==='NOT_ASSESSED');
  ensure(r.publicReference===isPublicReference(r.chainId,hash));
  ensure(Array.isArray(r.sources) && r.sources.length===2);
  if(r.sourceMode==='OFFLINE_REPLAY'){
    const sample=replayExample(order);
    ensure(sameEvent(r,sample) && r.observedUTC===sample.observedUTC && sample.sources.every((v,i)=>v===r.sources[i]));
  }else {
    // Prior source labels are accepted only as historical metadata.
    // All fresh reads use the current pair configured for the network.
    const previous=(net.id===11155420 && r.sources[0]==='sepolia.optimism.io' &&
      r.sources[1]==='optimism-sepolia-rpc.publicnode.com') ||
      (net.id===42161 && r.sources[0]==='arb1.arbitrum.io/rpc' &&
      r.sources[1]==='arbitrum.drpc.org');
    ensure(previous || net.urls.every((v,i)=>v===r.sources[i]));
  }
  return {record:r,order};
}

export async function verifyTransfer(raw:string,signal?:AbortSignal){
  const {order,record}=readTransfer(raw);
  const fresh=await check(order,signal);
  ensure(sameEvent(record,fresh),'CHANGED');
  return {...fresh,sourceMode:'LIVE_PAIR' as const,publicReference:isPublicReference(fresh.chainId,fresh.hash)};
}

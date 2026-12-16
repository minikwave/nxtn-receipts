import {readTransfer, sameEvent, utcInstant, maxBytes} from './recheck.ts';
import {references,replayExample} from './receipt-examples.ts';

export const maxFiles=50;
type Evidence=ReturnType<typeof readTransfer>['record'];
export type Row={
  position:number; chainId:number; asset:string; index:string; example:boolean;
  testnet:boolean; kind:Evidence['kind']; source:Evidence['sourceMode'];
  repeat:number[]; conflict:number[]; multi:number[]; excluded:boolean;
};
export class BatchError extends Error {
  position:number;
  constructor(position=0){super(position?'FILE':'COUNT');this.position=position}
}
function count(n:number){if(n<2||n>maxFiles)throw new BatchError()}
export function inspectBatch(texts:string[]){
 count(texts.length);
 const records=texts.map((raw,i)=>{
   try{return readTransfer(raw).record}catch{throw new BatchError(i+1)}
 });
 const rows:Row[]=records.map((r,i)=>({
   position:i+1,chainId:r.chainId,asset:r.asset,index:r.index,
   example:r.publicReference,testnet:r.mode==='TESTNET',kind:r.kind,source:r.sourceMode,
   repeat:[],conflict:[],multi:[],
   excluded:r.publicReference||r.mode!=='MAINNET'||r.kind!=='TRANSFER'||r.sourceMode!=='LIVE_PAIR'
 }));
 const distinct=new Set<string>(),duplicates=new Set<string>();
 const link=(i:number,j:number,type:'repeat'|'conflict'|'multi')=>{
  rows[i][type].push(j+1);rows[j][type].push(i+1);
 };
 for(const [i,a] of records.entries()){
   distinct.add(a.eventId);
   for(let j=0;j<i;j++){
     const b=records[j];
     if(a.chainId!==b.chainId||a.hash!==b.hash) continue;
     const changedBlock=a.block!==b.block||a.blockHash!==b.blockHash||utcInstant(a.timestamp)!==utcInstant(b.timestamp);
     if(a.eventId===b.eventId){
       duplicates.add(a.eventId);
       link(i,j,'repeat');
       if(!sameEvent(a,b))link(i,j,'conflict');
     }else{
       link(i,j,'multi');
       if(changedBlock)link(i,j,'conflict');
     }
   }
 }
 const summary={
  version:1,scope:'LOCAL_SELECTION_ONLY',source:'NOT_AUTHENTICATED',
  settlement:'NOT_ASSESSED',usage:'NOT_MEASURED',files:rows.length,
  distinctEventKeys:distinct.size,repeatedEventKeys:duplicates.size,
  conflictingFiles:rows.filter(x=>x.conflict.length>0).length,
  multiEventFiles:rows.filter(x=>x.multi.length>0).length,
  exampleFiles:rows.filter(x=>x.example).length,testnetFiles:rows.filter(x=>x.testnet).length,
  excludedFiles:rows.filter(x=>x.excluded).length
 };
 return {rows,summary};
}
export function exampleBatch(){
 return inspectBatch([8453,8453,42161,97,56].map((id,i)=>{
   const wanted=i===2?'WPCI':i===4?'NXTN':null;
   const sample=references.find(o=>o.chain===id&&(!wanted||o.asset===wanted))!;
   return JSON.stringify({...replayExample(sample),publicReference:true});
 }));
}
type Input=Pick<File,'size'|'text'>;
export async function readBatch(files:Input[],current:()=>boolean=()=>true){
 count(files.length);
 const texts:string[]=[];
 for(const [i,f]of files.entries()){
  if(!current())return null;
  if(!f.size||f.size>maxBytes)throw new BatchError(i+1);
  try{texts.push(await f.text())}catch{throw new BatchError(i+1)}
 }
 return current()?inspectBatch(texts):null;
}

// Each row has one first action. The evidence and the exported report are immutable.
export const queues=['CONFLICT','REPEATED','MULTIPLE','EXCLUDED','REVIEW'] as const;
export type Queue=typeof queues[number];
export type Filter='ALL'|'RELATED'|Queue;
export function nextStep(row:Row):Queue{
 if(row.conflict.length)return 'CONFLICT';
 if(row.repeat.length)return 'REPEATED';
 if(row.multi.length)return 'MULTIPLE';
 return row.excluded?'EXCLUDED':'REVIEW';
}
export function selectRows(rows:Row[],filter:Filter){
 return rows.filter(r=>filter==='ALL'||(filter==='RELATED'?
  !!(r.conflict.length+r.repeat.length+r.multi.length):nextStep(r)===filter));
}
export function workload(rows:Row[]):Record<Filter,number>{
 const counts={ALL:rows.length,RELATED:0,CONFLICT:0,REPEATED:0,MULTIPLE:0,EXCLUDED:0,REVIEW:0};
 for(const row of rows){
  counts[nextStep(row)]++;
  if(row.conflict.length+row.repeat.length+row.multi.length)counts.RELATED++;
 }
 return counts;
}

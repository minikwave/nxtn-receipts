import {validate, type Order} from './receipt-check.ts';
import {readTransfer, verifyTransfer} from './recheck.ts';

type RecordV1=ReturnType<typeof readTransfer>['record'];
export type Issue='NETWORK'|'ASSET'|'HASH'|'RECIPIENT'|'QUANTITY'|'INDEX'|'ISSUANCE'|'LOCKUP_OUTFLOW'|'INVALID_FILE';
export const emptyOrder=():Order=>({chain:0,asset:'',hash:'',recipient:'',quantity:'',index:''});

// Expected values must come from a different source. Never copy them out of the file.
export function reviewIssue(input:Order,r:RecordV1):Issue|null{
  if(input.chain!==r.chainId)return 'NETWORK';
  if(input.asset!==r.asset)return 'ASSET';
  if(r.kind!=='TRANSFER')return r.kind;
  if([input.hash,input.recipient,input.quantity,input.index].some(v=>typeof v!=='string'||v.length>128))return 'INVALID_FILE';
  try{
    const v=validate(input);
    if(v.hash!==r.hash)return 'HASH';
    if(v.recipient!==r.recipient)return 'RECIPIENT';
    if(v.units.toString()!==r.units || v.d!==r.decimals)return 'QUANTITY';
    if((v.token?.address??null)!==r.contract)return 'ASSET';
    if((v.native?'native':v.index)!==r.index)return 'INDEX';
    return null;
  }catch(error){
    const msg=error instanceof Error?error.message:'';
    if(msg==='HASH'||msg==='RECIPIENT'||msg==='QUANTITY'||msg==='INDEX'||msg==='NETWORK')return msg;
    return 'INVALID_FILE';
  }
}
export async function verifyOrder(raw:string,input:Order,signal?:AbortSignal){
  const expected={...input};
  const {record}=readTransfer(raw);
  const issue=reviewIssue(expected,record);
  if(issue)throw Error(issue);
  const fresh=await verifyTransfer(raw,signal);
  if(reviewIssue(expected,fresh))throw Error('CHANGED');
  return fresh;
}
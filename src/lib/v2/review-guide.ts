import {assetContract,networks,validate,type Order} from './receipt-check.ts';
import {reviewIssue,type Issue} from './order-review.ts';
import type {Pending} from './recheck.ts';

export const targets={NETWORK:'chain',ASSET:'asset',RECIPIENT:'recipient',QUANTITY:'quantity',INDEX:'index',HASH:'hash'} as const;
export type Field=keyof typeof targets;
// A blank index is allowed for a lookup, never for an independent token comparison.
export function firstInputIssue(order:Order):Field|null{
 const net=networks.find(n=>n.id===order.chain);
 if(!net)return 'NETWORK';
 if(order.asset!==net.native&&!assetContract(net,order.asset))return 'ASSET';
 for(const k of ['RECIPIENT','QUANTITY','INDEX','HASH'] as const){
  const text=order[targets[k]];
  if(typeof text!=='string'||text.length>128||(!text.trim()&&(k!=='INDEX'||order.asset!==net.native)))return k;
 }
 try{
  const x=validate(order);
  return !x.native&&!x.index?'INDEX':null;
 }catch(err){
  const code=err instanceof Error?err.message:'';
  return Object.hasOwn(targets,code)?code as Field:'NETWORK';
 }
}

type Evidence=Pick<Pending['record'],'mode'|'kind'|'publicReference'>;
export function exclusions(r:Evidence){
 const reasons:('ISSUANCE'|'LOCKUP_OUTFLOW'|'TESTNET'|'PUBLIC')[]=[];
 if(r.kind!=='TRANSFER')reasons.push(r.kind);
 if(r.mode==='TESTNET')reasons.push('TESTNET');
 if(r.publicReference)reasons.push('PUBLIC');
 return reasons;
}

// The display cannot vouch for the independence of manually supplied values.
export function guide(order:Order,file?:Pending['record']){
 const input=firstInputIssue(order);
 const issue:Issue|null=input??(file?reviewIssue(order,file):null);
 const target=issue&&Object.hasOwn(targets,issue)?targets[issue as Field]:null;
 return {input,issue,target,canCompare:!!file&&issue===null};
}

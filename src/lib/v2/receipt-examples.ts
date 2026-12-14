import {inspect,validate} from './receipt-check.ts';
import type {Order} from './receipt-check.ts';
import {fixtures} from './receipt-fixtures.ts';

export const references = fixtures.map(f=>f.order);

// Only named networks are linkable. Never read a hash or address from the URL.
const landing = new Map<string,number>([
  ['bnb',56],['arbitrum',42161],['base',8453],['optimism',10],
]);
export function landingOrder(value:unknown){
  if(typeof value!=='string')return undefined;
  const chain=landing.get(value.toLowerCase());
  return chain===undefined ? undefined : references.find(o=>o.chain===chain);
}
export function replayExample(order:Order) {
  const {hash,index}=validate(order);
  const match=fixtures.find(({order:o})=>o.hash===hash && o.chain===order.chain &&
    o.asset===order.asset && o.index===index);
  if(!match)throw Error('EXAMPLE_ONLY');
  const {sources,snapshot,observedUTC}=match;
  return {...inspect(order,snapshot),sources:[...sources] as [string,string],observedUTC,sourceMode:'OFFLINE_REPLAY' as const};
}
export function isPublicReference(chainId:number,hash:string){
  return references.some(o=>o.chain===chainId && o.hash===hash.toLowerCase());
}

import {arbitrumPair,arbWPCI,decimal,inspect,networks,validate} from './receipt-check.ts';
import type {Snapshot} from './receipt-check.ts';

// Pinned Arbitrum One WPCI/native USDC pool, Uniswap V3 fee 3000.
// https://developers.uniswap.org/docs/protocols/v3/deployments/v3-arbitrum-deployments
export const pool='0x467f4b89cd73fa2984d299db9a743137dd774eb7';
export const router='0xe592427a0aece92de3edee1f18e0157c05861564';
const swap='0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67';
const transfer='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const mint='0x7a53080ba414158be7ec69b987b5fb7d07dee101fe85488f0853ae16239d0bde';
const burn='0x0c396cd989a39f4459b5fa1aed6a9a8dcdbc45908acfd67e028cd568da98982c';
const collect='0x70935338e69775456a85ddef226c395fb668b63fa0115f5f20610b388e6ca9c0';
const usdc=networks.find(n=>n.id===42161)!.token!;
const zero='0x'+'0'.repeat(40);
const lockup='0x49e1a68da6f399e8faabf1ea4463e69abf58c75f';
type Log=Snapshot['receipt']['logs'][number];
export type Review={hash:string;recipient:string;ref:string;inputAsset:string;input:string;quote:string};
function need(ok:unknown,code='INVALID_EVIDENCE'):asserts ok {if(!ok)throw Error(code)}
function addr(t:string){
  need(/^0x0{24}[a-f0-9]{40}$/.test(t));
  return '0x'+t.slice(-40);
}
function words(data:string,n:number){
  need(/^0x[a-f0-9]+$/.test(data)&&data.length===2+n*64);
  return Array.from({length:n},(_,i)=>'0x'+data.slice(2+64*i,66+64*i));
}
function validateReview(o:Review){
  need(o.inputAsset==='WPCI'||o.inputAsset==='USDC','ASSET');
  need(/^[a-zA-Z0-9._-]{0,48}$/.test(o.ref),'REFERENCE');
  const output=o.inputAsset==='WPCI'?'USDC':'WPCI';
  const base={chain:42161,hash:o.hash,recipient:o.recipient,index:''};
  const a=validate({...base,asset:o.inputAsset,quantity:o.input});
  const b=o.quote?validate({...base,asset:output,quantity:o.quote}):null;
  need(![pool,router,lockup].includes(a.recipient),'RECIPIENT');
  return {base,hash:a.hash,recipient:a.recipient,input:a.units,quote:b?.units??null};
}
export function reviewSwap(o:Review,s:Snapshot){
  const {base,hash,recipient,input,quote}=validateReview(o);
  const {receipt:r,transaction:t,block}=s;
  const relevant=r.logs.filter(l=>[pool,arbWPCI.address,usdc.address].includes(l.address.toLowerCase()));
  let prev=-1n;
  for(const l of relevant){
    need(l.removed===false&&l.blockHash===block.hash&&l.blockNumber===block.number&&l.transactionHash===hash);
    need(/^0x(0|[1-9a-f][0-9a-f]{0,63})$/.test(l.logIndex)&&BigInt(l.logIndex)>prev);
    prev=BigInt(l.logIndex);
  }
  const swaps=relevant.filter(l=>l.address.toLowerCase()===pool&&l.topics[0]===swap);
  need(swaps.length===1,'POOL');
  const x=swaps[0];
  need(x.topics.length===3);
  const caller=addr(x.topics[1]),receiver=addr(x.topics[2]);
  need(![zero,pool,lockup].includes(receiver)&&caller!==zero);
  const [a,b,price,liquidity,tick]=words(x.data,5).map(BigInt);
  const v0=BigInt.asIntN(256,a),v1=BigInt.asIntN(256,b);
  need((v0>0n&&v1<0n)||(v1>0n&&v0<0n));
  need(price>0n&&price<2n**160n&&liquidity<2n**128n&&BigInt.asIntN(24,tick)===BigInt.asIntN(256,tick));
  const [src,dst,paid,got]=v0>0n?[arbWPCI,usdc,v0,-v1] as const:[usdc,arbWPCI,v1,-v0] as const;
  need(src.symbol===o.inputAsset,'DIRECTION');
  const moves=relevant.filter(l=>l.address.toLowerCase()!==pool&&l.topics[0]===transfer);
  for(const l of moves){
    need(l.topics.length===3);
    need(![zero,lockup].includes(addr(l.topics[1]))&&addr(l.topics[2])!==zero,'SPECIAL');
  }
  const movement=(token:string,value:bigint,who:string,from?:string)=>{
    const found=moves.filter(l=>l.address.toLowerCase()===token&&addr(l.topics[2])===who&&
      (!from||addr(l.topics[1])===from)&&BigInt(words(l.data,1)[0])===value);
    need(found.length===1&&BigInt(found[0].logIndex)<BigInt(x.logIndex),'LEGS');
    return found[0];
  };
  const incoming=movement(src.address,paid,pool),outgoing=movement(dst.address,got,receiver,pool);
  need(BigInt(outgoing.logIndex)<BigInt(incoming.logIndex),'LEGS');
  const leg=(l:Log,token:typeof src,units:bigint,to:string)=>{
    const row=inspect({...base,asset:token.symbol,recipient:to,quantity:decimal(units,token.decimals),
      index:BigInt(l.logIndex).toString()},s);
    need(row.kind==='TRANSFER','SPECIAL');
    return {eventId:row.eventId,sender:row.sender,recipient:row.recipient,asset:row.asset,
      contract:row.contract,quantity:row.quantity,units:row.units};
  };
  const intoPool=leg(incoming,src,paid,pool),fromPool=leg(outgoing,dst,got,receiver);
  // Only decode the original V3 router exactInputSingle struct. Other calls are pool observations.
  const sender=t.from.toLowerCase(),target=t.to.toLowerCase();
  need(sender!==zero&&/^0x[a-f0-9]{40}$/.test(target)&&/^0x[0-9a-f]+$/.test(t.input));
  let instruction=null;
  if(target===router&&t.input.startsWith('0x414bf389')){
    const w=words('0x'+t.input.slice(10),8);
    const requested=BigInt(w[5]),minimum=BigInt(w[6]),limit=BigInt(w[7]);
    need(caller===router&&intoPool.sender===sender&&t.value==='0x0'&&addr(w[0])===src.address&&
      addr(w[1])===dst.address&&BigInt(w[2])===3000n&&addr(w[3])===receiver&&
      BigInt(w[4])>=BigInt(block.timestamp)&&requested>=paid&&minimum<=got&&limit<2n**160n);
    instruction={requested:decimal(requested,src.decimals),minimum:decimal(minimum,dst.decimals),
      unspent:decimal(requested-paid,src.decimals),fill:requested>paid?'PARTIAL':'FULL',
      limitReached:limit!==0n&&limit===price,priceLimitX96:limit.toString(),deadline:w[4]};
  }
  const count=(topic:string)=>relevant.filter(l=>l.address.toLowerCase()===pool&&l.topics[0]===topic).length;
  const positionEvents={mint:count(mint),burn:count(burn),collect:count(collect)};
  const simple=!Object.values(positionEvents).some(Boolean)&&!!instruction&&moves.length===2&&receiver===sender&&intoPool.sender===sender;
  const outcome=receiver!==recipient?'ADDRESS_MISMATCH':!simple?'POOL_ONLY':
    instruction?.fill==='PARTIAL'?'PARTIAL_INPUT':paid!==input?'INPUT_MISMATCH':'DIRECT_OBSERVED';
  const comparable=quote!==null&&paid===input&&simple&&receiver===recipient;
  const diff=got-(quote??0n);
  return {schema:'nexton.arb-swap.v1',chainId:42161,hash,block:BigInt(block.number).toString(),
    blockHash:block.hash,timestamp:new Date(Number(BigInt(block.timestamp))*1000).toISOString(),
    pool,caller,origin:sender,target,swapId:['42161',hash,BigInt(x.logIndex)].join(':'),intoPool,fromPool,
    positionEvents,instruction,outcome,local:{ref:o.ref,recipient,input:decimal(input,src.decimals),quote:quote===null?null:decimal(quote,dst.decimals),
      source:'USER_INPUT_UNVERIFIED',inputMatches:input===paid,comparable,
      outputDelta:comparable?(diff<0n?'-':'')+decimal(diff<0n?-diff:diff,dst.decimals):null},
    attribution:'UNATTRIBUTED',finality:'NOT_ASSESSED',settlement:'NOT_ASSESSED'} as const;
}
export function compareSwaps(o:Review,a:Snapshot,b:Snapshot){
  const left=reviewSwap(o,a),right=reviewSwap(o,b);
  const evidence=(s:Snapshot)=>s.receipt.logs.filter(l=>[pool,arbWPCI.address,usdc.address].includes(l.address.toLowerCase()))
    .map(l=>[l.logIndex,l.address.toLowerCase(),l.data,l.topics]);
  need(JSON.stringify(evidence(a))===JSON.stringify(evidence(b))&&a.transaction.input===b.transaction.input&&a.transaction.value===b.transaction.value&&
    JSON.stringify(left)===JSON.stringify(right),'DISAGREEMENT');
  return left;
}
export async function checkSwap(o:Review){
  const {hash}=validateReview(o);
  const {first,second,sources}=await arbitrumPair(hash);
  return {...compareSwaps(o,first,second),sources,observedUTC:new Date().toISOString()};
}

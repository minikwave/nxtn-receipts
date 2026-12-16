/** Public transaction observations only. No wallet, account service or credit decisions. */
export type Network = {
  id: number; name: string; test: boolean; native: string; explorer: string;
  urls: [string, string]; token?: {symbol:string; address:string; decimals:number};
};
const usdc = (address:string) => ({symbol:'USDC',address:address.toLowerCase(),decimals:6});
// Native USDC addresses per https://developers.circle.com/stablecoins/usdc-contract-addresses.
// Do not resolve symbols from user-controlled token metadata or accept bridged substitutes.
export const networks: Network[] = [
  {id:56,name:'BNB Smart Chain',native:'BNB',test:false,explorer:'bscscan.com',
   urls:['bsc-dataseed.bnbchain.org','bsc-dataseed1.bnbchain.org'],
   token:{symbol:'NXTN',address:'0xd415fae36719507a9d5fc6b58e992c4fa26d0889',decimals:18}},
  {id:42161,name:'Arbitrum One',native:'ETH',test:false,explorer:'arbiscan.io',
   urls:['arb1.arbitrum.io/rpc','arb-mainnet.g.alchemy.com/public'],token:usdc('0xaf88d065e77c8cc2239327c5edb3a432268e5831')},
  {id:8453,name:'Base',native:'ETH',test:false,explorer:'basescan.org',
   urls:['mainnet.base.org','base-rpc.publicnode.com'],token:usdc('0x833589fcd6edb6e08f4c7c32d4f71b54bda02913')},
  {id:10,name:'OP Mainnet',native:'ETH',test:false,explorer:'optimistic.etherscan.io',
   urls:['mainnet.optimism.io','optimism.drpc.org'],token:usdc('0x0b2c639c533813f4aa9d7837caf62653d097ff85')},
  {id:97,name:'BSC Testnet',native:'tBNB',test:true,explorer:'testnet.bscscan.com',
   urls:['bsc-testnet-dataseed.bnbchain.org','bsc-testnet-rpc.publicnode.com']},
  {id:421614,name:'Arbitrum Sepolia',native:'ETH',test:true,explorer:'sepolia.arbiscan.io',
   urls:['sepolia-rollup.arbitrum.io/rpc','arbitrum-sepolia-rpc.publicnode.com'],token:usdc('0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d')},
  {id:84532,name:'Base Sepolia',native:'ETH',test:true,explorer:'sepolia.basescan.org',
   urls:['sepolia.base.org','base-sepolia-rpc.publicnode.com'],token:usdc('0x036cbd53842c5426634e7929541ec2318f3dcf7e')},
  {id:11155420,name:'OP Sepolia',native:'ETH',test:true,explorer:'sepolia-optimism.etherscan.io',
   urls:['sepolia.optimism.io','optimism-sepolia.drpc.org'],token:usdc('0x5fd84259d66cd46123540766be93dfe6d43130d7')},
];
// https://www.payprotocol.io/lockup — Arbitrum One only.
// Read-only recognition does not imply allocation, partnership or a redemption route.
export const arbWPCI={symbol:'WPCI',address:'0xa3924788e7c308a33d0a2dccccaf7bdfadd9d5ed',decimals:8};
const lockup='0x49e1a68da6f399e8faabf1ea4463e69abf58c75f';
export function assetContract(net:Network,symbol:string){
  if(net.id===42161 && symbol===arbWPCI.symbol)return arbWPCI;
  return net.token?.symbol===symbol ? net.token : undefined;
}
const EVENT='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO='0x'+'0'.repeat(40);
export type Order = {chain:number; hash:string; asset:string; recipient:string; quantity:string; index:string};
function must(x:unknown, code='INCONSISTENT'):asserts x {if(!x) throw new Error(code)}
function word(x:unknown,n:number,code='INCONSISTENT'):string {
  must(typeof x==='string' && x.length===2+n && /^0x[0-9a-fA-F]+$/.test(x),code);
  return x.toLowerCase();
}
function uint(x:unknown) {
  must(typeof x==='string' && /^0x(?:0|[1-9a-fA-F][a-fA-F0-9]{0,63})$/.test(x));
  return BigInt(x);
}
export function decimal(n:bigint,d:number) {
  const s=n.toString().padStart(d+1,'0');
  return s.slice(0,-d)+(('.'+s.slice(-d)).replace(/0+$/,'').replace(/\.$/,''));
}
export function validate(order:Order) {
  const net=networks.find(x=>x.id===order.chain);
  must(net,'NETWORK');
  const token=assetContract(net,order.asset);
  must(net.native===order.asset || token,'NETWORK');
  const hash=word(order.hash.trim(),64,'HASH');
  const recipient=word(order.recipient.trim(),40,'RECIPIENT');
  must(recipient!==ZERO,'RECIPIENT');
  const native=order.asset===net.native;
  const d=native?18:token!.decimals;
  const value=order.quantity.trim();
  must(/^(?:0|[1-9]\d{0,77})(?:\.\d+)?$/.test(value),'QUANTITY');
  const [whole,dec='']=value.split('.');
  must(dec.length<=d,'QUANTITY');
  const units=BigInt(whole+dec.padEnd(d,'0'));
  must(units>0n && units<(1n<<256n),'QUANTITY');
  const index=order.index.trim();
  must(!index || (!native && /^(0|[1-9]\d{0,9})$/.test(index)),'INDEX');
  return {net,hash,recipient,native,d,units,index,token};
}
type Log={address:string;topics:string[];blockNumber:string;blockHash:string;transactionHash:string;logIndex:string;data:string;removed:boolean};
type Tx={from:string;to:string;transactionIndex:string;blockHash:string;blockNumber:string};
export type Snapshot={
  chainId:string;block:{hash:string;number:string;timestamp:string};member:boolean;
  receipt:Tx&{transactionHash:string;status:string;logs:Log[]};
  transaction:Tx&{hash:string;value:string;input:string;chainId:string;type:string};
};
export function transferKind(token:ReturnType<typeof assetContract>,sender:string){
  if(sender===ZERO)return 'ISSUANCE';
  if(token===arbWPCI && sender===lockup)return 'LOCKUP_OUTFLOW';
  return 'TRANSFER';
}

export function inspect(order:Order,s:Snapshot) {
  const {net,hash,recipient,native,d,units,index,token}=validate(order);
  const {receipt:r,transaction:t,block:b}=s;
  must(uint(s.chainId)===BigInt(net.id) && uint(t.chainId)===BigInt(net.id),'NETWORK');
  must(word(t.hash,64)===hash && word(r.transactionHash,64)===hash);
  must(r.status==='0x1','FAILED');
  must(typeof t.input==='string' && typeof t.type==='string' && typeof t.value==='string');
  const blockHash=word(b.hash,64),block=uint(b.number).toString();
  must(s.member===true && r.blockHash===blockHash && t.blockHash===blockHash &&
    t.blockNumber===b.number && r.blockNumber===b.number && uint(t.transactionIndex)===uint(r.transactionIndex));
  must(word(r.from,40)===word(t.from,40) && r.to===t.to);
  const rows:{sender:string;index:string;kind:'TRANSFER'|'ISSUANCE'|'LOCKUP_OUTFLOW'}[]=[];
  if(native){
    must(t.input==='0x' && ['0x0','0x1','0x2'].includes(t.type),'UNSUPPORTED');
    must(word(t.to,40)===recipient && uint(t.value)===units && t.from.toLowerCase()!==recipient && t.from.toLowerCase()!==ZERO,'NO_MATCH');
    rows.push({sender:t.from.toLowerCase(),index:'native',kind:'TRANSFER'});
  }else{
    const seen=new Set<string>();
    must(Array.isArray(r.logs));
    for(const l of r.logs){
      if(l.address.toLowerCase()!==token!.address || l.topics[0]!==EVENT)continue;
      must(l.removed===false && l.blockHash===blockHash && l.transactionHash===hash && l.blockNumber===b.number);
      const id=uint(l.logIndex).toString();
      must(!seen.has(id) && l.topics.length===3);seen.add(id);
      const addr=(v:string)=>{const a=word(v,64);must(a.startsWith('0x'+'0'.repeat(24)));return '0x'+a.slice(-40)};
      const sender=addr(l.topics[1]),to=addr(l.topics[2]);
      if(to===recipient && sender!==to && BigInt(word(l.data,64))===units && (!index || index===id)){
        rows.push({sender,index:id,kind:transferKind(token,sender)});
      }
    }
  }
  must(rows.length>0,'NO_MATCH');
  must(rows.length===1,'AMBIGUOUS');
  const row=rows[0];
  return {version:1,mode:net.test?'TESTNET':'MAINNET',chainId:net.id,hash,block,blockHash,
    timestamp:new Date(Number(uint(b.timestamp))*1000).toISOString(),asset:order.asset,
    contract:native?null:token!.address,units:units.toString(),decimals:d,quantity:decimal(units,d),
    recipient,...row,eventId:[net.id,hash,row.index].join(':'),attribution:'UNATTRIBUTED',
    finality:'NOT_ASSESSED',settlement:'NOT_ASSESSED'} as const;
}
export function compare(order:Order,a:Snapshot,b:Snapshot){
  const x=inspect(order,a),y=inspect(order,b);
  // Event agreement alone does not rule out conflicting transaction envelopes.
  const ta=a.transaction,tb=b.transaction;
  must(ta.from.toLowerCase()===tb.from.toLowerCase() && ta.to?.toLowerCase()===tb.to?.toLowerCase()
    && ta.transactionIndex===tb.transactionIndex && ta.type===tb.type && ta.value===tb.value
    && ta.input===tb.input && JSON.stringify(x)===JSON.stringify(y),'DISAGREEMENT');
  return x;
}
async function read(url:string,hash:string,signal:AbortSignal){
  async function rpc(method:string,params:unknown[]){
    const res=await fetch('https://'+url,{method:'POST',body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),
      headers:{'Content-Type':'application/json'},signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
    must(res.ok,'RPC');
    const body=await res.json();
    must(body.jsonrpc==='2.0' && body.id===1 && !body.error && body.result!=null,'RPC');
    return body.result;
  }
  const [chainId,receipt,transaction]=await Promise.all([rpc('eth_chainId',[]),rpc('eth_getTransactionReceipt',[hash]),rpc('eth_getTransactionByHash',[hash])]);
  must(typeof transaction.input==='string' && /^0x(?:[0-9a-fA-F]{2})*$/.test(transaction.input),'RPC');
  uint(transaction.type);uint(transaction.value);uint(receipt.blockNumber);
  const block=await rpc('eth_getBlockByNumber',[receipt.blockNumber,false]);
  const i=Number(uint(receipt.transactionIndex));
  must(Number.isSafeInteger(i) && Array.isArray(block.transactions));
  return {chainId,receipt,transaction,block,member:block.transactions[i]===hash} as Snapshot;
}
export async function check(order:Order,signal?:AbortSignal){
  const {net,hash}=validate(order);
  const controller=new AbortController();
  if(signal?.aborted)throw Error('CANCELLED');
  const cancel=()=>controller.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  const timer=setTimeout(()=>controller.abort(),35000);
  try {
    const [a,b]=await Promise.all(net.urls.map(url=>read(url,hash,controller.signal))).catch(()=>{throw Error('RPC')});
    const report=compare(order,a,b);
    return {...report,sources:net.urls,observedUTC:new Date().toISOString()};
  } finally {signal?.removeEventListener('abort',cancel);clearTimeout(timer);controller.abort()}
}

// The review page's existing Arbitrum allowlist applies. Only the hash leaves the form.
export async function arbitrumPair(txHash:string) {
  const hash=word(txHash.trim(),64,'HASH');
  const sources=networks.find(n=>n.id===42161)!.urls;
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),35000);
  try {
    const [first,second]=await Promise.all(sources.map(url=>read(url,hash,controller.signal)));
    return {first,second,sources};
  } catch {throw Error('RPC')}
  finally {clearTimeout(timer);controller.abort()}
}

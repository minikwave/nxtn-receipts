// Read only. No user-supplied calls, contracts or endpoints. No wallet provider.
import {atoms} from './engine.ts';
export const sources=['https://bsc-rpc.publicnode.com/','https://rpc.nodeflare.app/bnb/public/'] as const;
const SL='0xb0b84d294e0c75a6abe60171b70edeb2efd14a1b',WB='0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c';
export const manager='0x1adb950d8bb3da4be104211d5ab038628e477fe6';
const PF='0x0bfbcf9fa4f9c56b0f40a671ad40e0805a091865',PQ='0xb048bbc1ee6b733fffcfb9e9cef7375518e25997';
export const paths=[
 {id:'P01',venue:'PancakeSwap V3',pool:'0xe1b404aaf60eec5c8a1fede7dcdc0eab9c69662f',fee:100,factory:PF,quoter:PQ},
 {id:'P05',venue:'PancakeSwap V3',pool:'0x9474e972f49605315763c296b122cbb998b615cf',fee:500,factory:PF,quoter:PQ},
 {id:'U1',venue:'Uniswap V3',pool:'0x4fa74f7346a8dde3f02e03abcb527a71829a0ab4',fee:10000,factory:'0xdb1d10011ad0ff90774d0c6bb92e5c5c8b4461f7',quoter:'0x78d78e420da98ad378d7799be8f4af69033eb077'}
] as const;
export const lots=['0.01','0.1','0.5','1','1.25','1.5','2','5','10','25'] as const;
export type Lot=typeof lots[number];
export type PoolId=typeof paths[number]['id'];
export type Snapshot={height:number,hash:string,time:number,size:Lot,rate:string,values:Record<PoolId,string|null>};
export const lifetime=120;
const hex=(n:number)=>'0x'+n.toString(16);
const word=(v:string|bigint|number)=>BigInt(v).toString(16).padStart(64,'0');
const base=word(SL)+word(WB);
type Request={method:'eth_chainId'|'eth_getBlockByNumber'|'eth_blockNumber'|'eth_call',params:unknown[]};
const chain:Request={method:'eth_chainId',params:[]};
const header=(n:number):Request=>({method:'eth_getBlockByNumber',params:[hex(n),false]});
const call=(n:number,to:string,data:string):Request=>({method:'eth_call',params:[{to,data:'0x'+data},hex(n)]});
function ok(test:unknown,code:string):asserts test{if(!test)throw Error(code)}
function number(s:unknown){
 ok(typeof s==='string'&&/^0x[1-9a-f][0-9a-f]{0,11}$/.test(s),'format');return Number(BigInt(s))
}
function abi(s:unknown,words:number){
 ok(typeof s==='string'&&s.length===2+64*words&&/^0x[0-9a-f]+$/.test(s),'format');
 return Array.from({length:words},(_,i)=>BigInt('0x'+s.slice(2+i*64,66+i*64)))
}
export function decodeOutput(slot:unknown,quote:unknown,size:Lot){
 const [spot,,,,,,unlocked]=abi(slot,7);
 const [out,after,ticks,gas]=abi(quote,4);
 ok(spot>4295128740n&&spot<2n**160n&&unlocked===1n,'pool');
 ok(after>=4295128740n&&after<spot&&ticks<2n**32n&&gas>0n&&out>0n,'quote');
 ok(out*2n**192n<spot**2n*atoms(size),'quote');
 // token0 -> token1 with sqrtPriceLimitX96 = 0 stops at MIN_SQRT_RATIO + 1.
 // At the limit the returned amount cannot establish consumption of all input.
 return after===4295128740n?null:String(out)
}
export function fresh(s:Snapshot,clock=Date.now()){
 const age=clock/1000-s.time;return age>=-10&&age<lifetime
}
function anchor(v:any,n:number,clock:number){
 ok(v&&number(v.number)===n&&typeof v.hash==='string'&&/^0x[0-9a-f]{64}$/.test(v.hash)&&!/^0x0+$/.test(v.hash),'block');
 const t=number(v.timestamp);ok(t<=clock/1000+10&&clock/1000-t<lifetime,'stale');
 return {height:n,hash:v.hash as string,time:t}
}
async function packet(url:string,list:Request[],signal:AbortSignal,send:typeof fetch){
 const body=list.map((r,i)=>({id:i+1,jsonrpc:'2.0',...r}));
 const res=await send(url,{method:'POST',signal,body:JSON.stringify(body),headers:{'Content-Type':'application/json'},redirect:'error',cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer'});
 ok(res.ok&&Number(res.headers.get('content-length')||0)<2000000,'http');
 const text=await res.text();ok(text.length<=2000000,'format');
 const raw=JSON.parse(text);
 ok(Array.isArray(raw)&&raw.length===list.length,'format');
 return list.map((_,i)=>{
  const e=raw.find(x=>x?.id===i+1);
  ok(e?.jsonrpc==='2.0'&&!Object.hasOwn(e,'error')&&e.result!=null,'rpc');
  return e.result
 })
}
type Hooks={signal?:AbortSignal,progress?:(step:number)=>void,send?:typeof fetch,clock?:()=>number};
export async function lookup(size:Lot,{signal,progress,send=fetch,clock=Date.now}:Hooks={}):Promise<Snapshot>{
 ok(lots.includes(size),'size');
 const gate=new AbortController(),stop=()=>gate.abort();
 if(signal?.aborted)throw Error('aborted');
 signal?.addEventListener('abort',stop,{once:true});
 const timer=setTimeout(stop,45000);
 async function both(list:Request[]){
  const a=await Promise.all(sources.map(url=>packet(url,list,gate.signal,send)));
  ok(!gate.signal.aborted,'aborted');return a
 }
 const same=(a:unknown,b:unknown)=>ok(JSON.stringify(a)===JSON.stringify(b),'mismatch');
 try{
  progress?.(1);
  const heads=await both([chain,{method:'eth_blockNumber',params:[]}]);
  const heights=heads.map(([c,h])=>{ok(c==='0x38','chain');return number(h)});
  const n=Math.min(...heights)-8;
  ok(n>0&&Math.max(...heights)-Math.min(...heights)<=100,'lag');
  progress?.(2);
  const first=await both([chain,header(n),call(n,SL,'313ce567'),call(n,WB,'313ce567'),call(n,manager,'ce6298e1'+word(atoms(size)))]);
  const meta=first.map(([c,h,d1,d2,rate])=>{
   ok(c==='0x38','chain');
   ok(abi(d1,1)[0]===18n&&abi(d2,1)[0]===18n,'unit');
   const val=abi(rate,1)[0];ok(val>0n,'rate');
   return {...anchor(h,n,clock()),rate:String(val)}
  });
  same(meta[0],meta[1]);progress?.(3);
  const results=await Promise.all(paths.map(async r=>{
   const res=await both([
    call(n,r.factory,'1698ee82'+base+word(r.fee)),call(n,r.pool,'0dfe1681'),
    call(n,r.pool,'d21220a7'),call(n,r.pool,'3850c7bd'),
    call(n,r.quoter,'c6a5026a'+base+word(atoms(size))+word(r.fee)+word(0))
   ]);
   same(res[0],res[1]);
   const [p,a,b,s,q]=res[0];
   ok(p==='0x'+word(r.pool)&&a==='0x'+word(SL)&&b==='0x'+word(WB),'pool');
   return [r.id,decodeOutput(s,q,size)] as const
  }));
  progress?.(4);
  for(const [c,h] of await both([chain,header(n)])){
   ok(c==='0x38','chain');
   const last=anchor(h,n,clock());same({...last,rate:meta[0].rate},meta[0])
  }
  const snapshot:Snapshot={...meta[0],size,values:Object.fromEntries(results) as Snapshot['values']};
  ok(fresh(snapshot,clock()),'stale');return snapshot
 }catch(err){if(gate.signal.aborted)throw Error(signal?.aborted?'aborted':'timeout');throw err}
 finally{clearTimeout(timer);signal?.removeEventListener('abort',stop);gate.abort()}
}
export function adjusted(s:Snapshot,gas:string[],decline:number){
 ok(gas.length===paths.length&&Number.isInteger(decline)&&decline>=0&&decline<=500,'cost');
 const rows=paths.map((path,i)=>{
  const val=s.values[path.id],g=atoms(gas[i]);
  if(val===null)return {path,quoted:null,after:null,held:'limit'} as const;
  ok(/^[1-9]\d{0,77}$/.test(val),'quote');
  const quoted=BigInt(val);
  const m=quoted*BigInt(10000-decline)/10000n-g;
  return {path,quoted,after:m>0n?m:null,held:m>0n?null:'cost'} as const
 });
 const usable=rows.filter(x=>x.after!==null).sort((x,y)=>x.after===y.after?0:x.after!>y.after!?-1:1);
 const diff=usable.length>=2?usable[0].after!-usable[1].after!:null;
 return {rows,diff,best:diff!==null&&diff>0n?usable[0].path.id:null}
}
export function toReview(s:Snapshot,gas:string[],decline:number,origin:'archive'|'rpc'){
 const calc=adjusted(s,gas,decline);
 return {format:'nxtn.quote-review/1',origin,chainId:56,block:s.height,blockHash:s.hash,blockTimeUTC:new Date(s.time*1000).toISOString(),
  assetIn:SL,assetOut:WB,decimals:18,amountInWei:String(atoms(s.size)),assumedGasBnb:gas,extraDeclineBps:decline,
  routes:calc.rows.map(({path,quoted,after,held})=>({...path,quotedWei:quoted?.toString()??null,scenarioWei:after?.toString()??null,excluded:held})),
  reference:{address:manager,conversionBnbWei:s.rate,withdrawalConfirmed:false},
  rpc:sources,executed:false,settled:false,externalUse:null,tvl:null}
}

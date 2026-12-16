import {library} from './inspection-data.ts';
import {atoms} from './engine.ts';
export type Tier=typeof library.uni.rows[number];
export type Trade=typeof library.trades[number];
export type Input={kind:'tiers';block:number;reverse:boolean;amount:string;floor:string}|{kind:'receipt';tx:string};
function freezeData(v:unknown){
 if(v!==null&&typeof v==='object'&&!Object.isFrozen(v)){
  for(const child of Object.values(v))freezeData(child);
  Object.freeze(v)
 }
}
freezeData(library);
export const {uni,trades}=library;
const src=['bsc-rpc.publicnode.com','rpc.nodeflare.app/bnb/public'];
const pool='0x9474e972f49605315763c296b122cbb998b615cf';
const hex=/^0x[0-9a-f]{64}$/;
function guard(v:unknown):asserts v{if(!v)throw Error('INVALID_EVIDENCE')}
function positive(n:string){
 guard(typeof n==='string'&&/^[1-9]\d{0,77}$/.test(n)&&BigInt(n)<2n**256n);return BigInt(n)
}
function provenance(d:{providers:string[],rawSha:string}){
 guard(Array.isArray(d.providers)&&d.providers.length===src.length&&src.every(s=>d.providers.includes(s))&&/^[0-9a-f]{64}$/.test(d.rawSha))
}
export function assess(row:Tier,floor:string){
 provenance(row);
 guard(row.gateA==='OK'&&row.gateB==='OK'&&hex.test(row.hash)&&BigInt(row.hash)>0n&&
  Number.isSafeInteger(row.height)&&row.height>0&&Number.isSafeInteger(Date.parse(row.utc))&&row.utc.endsWith('Z'));
 guard(positive(row.amountWei)===atoms(row.amount));
 const a=positive(row.aWei),b=positive(row.bWei);
 guard(typeof floor==='string'&&floor.length<27);
 const minimum=floor===''?null:atoms(floor);
 guard(minimum===null||minimum>0n);
 const delta=a>b?a-b:b-a;
 return {a,b,minimum,delta,lead:a>b?'A':a<b?'B':'tie',aPass:minimum===null?null:a>=minimum,bPass:minimum===null?null:b>=minimum,
  gapBps100:delta*1000000n/(a>b?a:b)}
}
// Restricted to the recorded slisBNB token0-in swaps within one price tick.
export function step(p:bigint,L:bigint,gross:bigint){
 guard(0n<L&&L<2n**128n&&0n<gross&&gross<2n**128n&&p>4295128740n&&p<2n**160n);
 const unit=2n**96n,net=gross*999500n/1000000n,d=L*unit+net*p;
 const next=(L*unit*p+d-1n)/d;
 guard(next<p&&next>4295128740n);
 return {next,out:L*(p-next)/unit}
}
export function validate(t:Trade){
 provenance(t);
 guard(t.chainId===56&&t.quoteOrigin==='parent-block-reconstruction'&&t.pool===pool&&t.quoter==='0xb048bbc1ee6b733fffcfb9e9cef7375518e25997');
 guard(t.orderVerified===false&&t.productAttribution===null&&t.customerOutput===null);
 guard([t.blockHash,t.tx,t.parentHash].every(h=>hex.test(h)&&BigInt(h)>0n)&&t.parentHash!==t.blockHash);
 guard([t.parentTime,t.time,t.height,t.txIndex,t.parent].every(v=>Number.isSafeInteger(v)&&v>=0)&&t.time>=t.parentTime&&t.height===t.parent+1);
 guard(positive(t.gasUsed)*positive(t.gasPrice)===positive(t.txGasWei)&&t.entries.length>0);
 guard(t.fee===500&&t.tick===384);
 let p=positive(t.initial);
 const L=positive(t.liquidity);
 let x=0n,y=0n,alone=0n,prior=0n,prev=-1;
 for(const e of t.entries){
  guard(Number.isSafeInteger(e.index)&&e.index>prev);prev=e.index;
  const out=positive(e.output),q=positive(e.independent),diff=positive(e.increment);
  guard(e.nextAction==='WBNB_WITHDRAWAL_LOG'||e.nextAction==='WBNB_TO_ANOTHER_POOL');
  const moved=step(p,L,positive(e.input));
  guard(moved.out===out&&moved.next===positive(e.endPrice)&&step(positive(t.initial),L,positive(e.input)).out===q);
  p=moved.next;
  x+=positive(e.input);y+=out;alone+=q;
  guard(step(positive(t.initial),L,x).out===positive(e.cumulative));
  guard(positive(e.cumulative)===prior+diff&&(prior!==0n||diff===q));
  guard(String(out-diff)===e.vsIncrement&&String(out-q)===e.vsIndependent);prior+=diff
 }
 guard(positive(t.input)===x&&positive(t.output)===y&&positive(t.independent)===alone&&positive(t.joint)===prior);
 guard(String(y-alone)===t.vsIndependent&&String(y-prior)===t.vsJoint);
 return t
}
export function getTier(s:Extract<Input,{kind:'tiers'}>){
 guard(typeof s.reverse==='boolean'&&typeof s.amount==='string');
 const rows=(s.reverse?uni.reverse:uni.rows).filter(r=>s.block===r.height&&r.amount===s.amount);
 guard(rows.length===1);
 return rows[0]
}
export function packet(s:Input){
 const common={format:'nxtn.inspect/1',chainId:56,historical:true,submittedByTool:false,customerOrder:null,customerOutput:null,productVolume:null,externalUsers:null,pnl:null,tvl:null};
 if(s.kind==='tiers'){
  const selection={kind:s.kind,block:s.block,reverse:s.reverse,amount:s.amount,floor:s.floor};
  const record=getTier(s),calc=assess(record,s.floor);
  return {...common,selection,model:'Uniswap V3',assetIn:s.reverse?uni.tokenOut:uni.tokenIn,assetOut:s.reverse?uni.tokenIn:uni.tokenOut,decimals:18,
   poolA:uni.poolA,poolB:uni.poolB,feeA:uni.feeA,feeB:uni.feeB,record,thresholdWei:calc.minimum?.toString()??null,meetsA:calc.aPass,meetsB:calc.bPass,lead:calc.lead,gapWei:String(calc.delta),execution:null,gasMeasured:false}
 }
 guard(s.kind==='receipt');
 const matches=trades.filter(t=>t.tx===s.tx);guard(matches.length===1);
 return {...common,selection:{kind:s.kind,tx:s.tx},model:'PancakeSwap V3',assetIn:'0xb0b84d294e0c75a6abe60171b70edeb2efd14a1b',assetOut:uni.tokenIn,decimals:18,
  record:validate(matches[0]),execution:'historical-pool-events',gasScope:'whole-transaction-once'}
}
export function reopen(text:string):Input{
 guard(typeof text==='string'&&text.length<24000&&text.length>0);
 const parsed=JSON.parse(text);guard(parsed?.format==='nxtn.inspect/1'&&parsed.selection);
 const checked=packet(parsed.selection);
 // Only allow this app's exact export. Reject duplicate keys, reformatting and unexpected metadata.
 guard(text===JSON.stringify(checked,null,2));
 return checked.selection
}

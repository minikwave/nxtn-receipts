import {rails,railOf,addressOn,showAddress,tronToHex,type Rail,type Source,type Token} from './rails.ts'
import {decimal} from './receipt-check.ts'

/**
 * Did every payout in a list arrive in full, at the address and in the token it was meant for?
 *
 * The list is a CSV of payouts that were already sent. Each transaction is read from public sources run by
 * different operators, and a row counts as arrived only when two of them show the same transfer. Of the list, only the
 * transaction hashes leave the machine. Nothing is signed or sent, and no result authorizes a payment or a refund.
 */
export const limits={rows:300,bytes:200_000}
export const columns=['id','chain','asset','tx_hash','recipient','sent','quoted','quoted_at'] as const
const needed=['chain','asset','tx_hash','sent']
export type Row={n:number; id:string; rail:Rail; token:Token; hash:string; recipient:string|null
  sent:bigint; quoted:bigint|null; quotedAt:number|null}
export type Field='COLUMNS'|'CHAIN'|'ASSET'|'HASH'|'RECIPIENT'|'SENT'|'QUOTED'|'TIME'
export type Unread={n:number; id:string; why:Field}

const fail=(code:string):never=>{throw Error(code)}
/** Cells of a CSV as spreadsheets save it: quoted cells, and a comma, a semicolon or a tab between them. */
function cells(text:string):string[][]{
  const first=text.slice(0,text.search(/\r?\n|$/))
  const between=[',',';','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0]
  const out:string[][]=[];let row:string[]=[],cell='',quoted=false
  for(let i=0;i<text.length;i++){
    const c=text[i]
    if(quoted){
      if(c!=='"')cell+=c
      else if(text[i+1]==='"'){cell+='"';i++}
      else quoted=false
    }else if(c==='"'&&cell==='')quoted=true
    else if(c===between){row.push(cell);cell=''}
    else if(c==='\n'){row.push(cell.replace(/\r$/,''));out.push(row);row=[];cell=''}
    else cell+=c
  }
  if(quoted)fail('CSV')
  if(cell!==''||row.length)out.push([...row,cell.replace(/\r$/,'')])
  return out
}
function amount(text:string,decimals:number):bigint|null{
  const value=/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)?text.replaceAll(',',''):text
  if(!/^(0|[1-9]\d{0,29})(\.\d+)?$/.test(value))return null
  const [whole,part='']=value.split('.')
  if(/[1-9]/.test(part.slice(decimals)))return null
  const units=BigInt(whole+part.slice(0,decimals).padEnd(decimals,'0'))
  return units>0n?units:null
}
/** A time without its zone could be hours off, so it is not accepted. */
function instant(text:string):number|null{
  const m=/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)? ?(Z|[+-]\d{2}:?\d{2})$/i.exec(text)
  if(!m)return null
  const [year,month,day,hour,minute,second]=[m[1],m[2],m[3],m[4],m[5],m[6]??'0'].map(Number)
  const leap=year%4===0&&(year%100!==0||year%400===0)
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31]
  // Date.parse rolls February 31 and 24:00 into another day. Do not change the time supplied by the reviewer.
  if(month<1||month>12||day<1||day>days[month-1]||hour>23||minute>59||second>59)return null
  const time=m[4]+':'+m[5]+(m[6]?':'+m[6]+(m[7]?'.'+m[7]:''):'')
  const at=Date.parse(`${m[1]}-${m[2]}-${m[3]}T${time}${m[8].toUpperCase().replace(/^([+-]\d{2})(\d{2})$/,'$1:$2')}`)
  return Number.isFinite(at)?at:null
}
// Chain timestamps describe elapsed time since the epoch. The upper bound is JavaScript's Date range.
const maxTimestamp=8_640_000_000_000_000
const validTimestamp=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=maxTimestamp
/** Rows are numbered as a spreadsheet shows them, with the header as row 1. A row that cannot be read does not stop the others. */
export function parsePayouts(text:string):{rows:Row[]; unread:Unread[]}{
  if(typeof text!=='string'||text.length>limits.bytes)fail('SIZE')
  const [head=[],...body]=cells(text.replace(/^\uFEFF/,''))
  const names=head.map(h=>h.trim().toLowerCase())
  const column=(name:string)=>names.indexOf(name)
  if(needed.some(name=>column(name)<0)||columns.some(name=>names.indexOf(name)!==names.lastIndexOf(name)))fail('HEADER')
  const rows:Row[]=[],unread:Unread[]=[]
  for(const [i,line] of body.entries()){
    if(line.every(c=>c.trim()===''))continue
    if(rows.length+unread.length>=limits.rows)fail('ROWS')
    // Never guess shifted fields. An unquoted 1,234 can otherwise become a payment of 1.
    // Even the id may be in the wrong column, so refer to this row by its position only.
    if(line.length!==names.length){unread.push({n:i+2,id:'',why:'COLUMNS'});continue}
    const get=(name:typeof columns[number])=>(line[column(name)]??'').trim()
    const n=i+2,id=get('id').slice(0,80)
    const rail=railOf(get('chain')),symbol=get('asset').toUpperCase().replace('₮','T')
    const token=rail?.tokens.find(t=>t.symbol===symbol)
    const hash=/^(?:0x)?([0-9a-fA-F]{64})$/.exec(get('tx_hash'))?.[1].toLowerCase()
    const recipient=get('recipient')===''?null:rail?addressOn(rail,get('recipient')):undefined
    const sent=token?amount(get('sent'),token.decimals):null
    const quoted=get('quoted')===''?null:token?amount(get('quoted'),token.decimals):null
    const quotedAt=get('quoted_at')===''?null:instant(get('quoted_at'))
    const why:Field|null=!rail?'CHAIN':!token?'ASSET':!hash?'HASH':get('recipient')!==''&&!recipient?'RECIPIENT':sent===null?'SENT'
      :get('quoted')!==''&&quoted===null?'QUOTED':get('quoted_at')!==''&&quotedAt===null?'TIME':null
    if(why)unread.push({n,id,why})
    else rows.push({n,id,rail:rail!,token:token!,hash:'0x'+hash,recipient:recipient??null,sent:sent!,quoted,quotedAt})
  }
  if(!rows.length&&!unread.length)fail('ROWS')
  return {rows,unread}
}

/** One question to one source. An unknown transaction is an answer, and anything the source could not answer throws. */
export type Call=(source:Source,method:string,params:unknown[])=>Promise<unknown>
export type Move={token:string; from:string; to:string; units:bigint}
/** `poor`: every operation that failed inside the transaction says that the balance was too small. */
export type Seen={ok:boolean; block:string; blockHash:string|null; at:number|null; moves:Move[]; poor?:true}
const TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
// Smart accounts (ERC-4337) pay through one of these contracts, the same ones on every network. It records how each operation ended.
const ENTRY_POINTS=new Set(['0x5ff137d4b0fdcd49dca30c7cf57e578a026d2789','0x0000000071727de22e5e9d8baf0edac6f37da032',
  '0x4337084d9e255ff0702461cf8895ce9e3b5ff108','0x433709009b8330fda32311df1c2afa402ed8d009'])
const OPERATION='0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f',REVERTED='0x1c4fada7374c0a9ee8841fc38afe82932dc0f8e69012e927f061a8bae611a201'
// "transfer amount exceeds balance", ERC20InsufficientBalance and InsufficientBalance().
const TOO_LITTLE=/7472616e7366657220616d6f756e7420657863656564732062616c616e6365|e450d38c|f4d678b8/i
const isWord=(x:unknown):x is string=>typeof x==='string'&&/^0x[0-9a-fA-F]{64}$/.test(x)
type Raw={transactionHash?:unknown;status?:unknown;blockNumber?:unknown;blockHash?:unknown;logs?:unknown}
type RawLog={address?:unknown;topics?:unknown;data?:unknown}

/** What a node says about a transaction, reduced to its token transfers. */
export function readReceipt(receipt:unknown,hash:string):Seen|null{
  if(receipt===null)return null
  const r=receipt as Raw
  if(!isWord(r.transactionHash)||r.transactionHash.toLowerCase()!==hash||!isWord(r.blockHash)||typeof r.blockNumber!=='string'
    ||!/^0x[0-9a-f]+$/i.test(r.blockNumber)||(r.status!=='0x1'&&r.status!=='0x0')||!Array.isArray(r.logs))throw Error('RECEIPT')
  const moves=(r.logs as RawLog[]).flatMap((l):Move[]=>{
    const topics=l.topics
    // An NFT transfer has a fourth topic and no amount.
    if(!Array.isArray(topics)||topics[0]!==TRANSFER||topics.length!==3||!isWord(l.data))return []
    if(!isWord(topics[1])||!isWord(topics[2])||typeof l.address!=='string')throw Error('RECEIPT')
    const account=(word:string)=>'0x'+word.slice(-40).toLowerCase()
    return [{token:l.address.toLowerCase(),from:account(topics[1]),to:account(topics[2]),units:BigInt(l.data)}]
  })
  return {ok:r.status==='0x1',block:BigInt(r.blockNumber).toString(),blockHash:r.blockHash.toLowerCase(),at:null,moves,...(ranShort(r.logs as RawLog[])?{poor:true as const}:{})}
}
function ranShort(logs:readonly RawLog[]):boolean{
  const of=(kind:string)=>logs.flatMap(l=>Array.isArray(l.topics)&&l.topics[0]===kind&&typeof l.address==='string'&&ENTRY_POINTS.has(l.address.toLowerCase())&&typeof l.data==='string'
    ?[{operation:l.topics[1],data:l.data}]:[])
  // The second word of the record is 1 when the operation went through.
  const failed=of(OPERATION).filter(o=>/^0*$/.test(o.data.slice(66,130)))
  return failed.length>0&&failed.every(o=>of(REVERTED).some(x=>x.operation===o.operation&&TOO_LITTLE.test(x.data)))
}
type Scan={hash?:unknown;contractRet?:unknown;block?:unknown;timestamp?:unknown;trc20TransferInfo?:unknown}
type ScanMove={contract_address?:unknown;from_address?:unknown;to_address?:unknown;amount_str?:unknown}
/** The same from Tronscan. It lists the transfers of a failed transaction too, so its result is read first. */
export function readTronscan(answer:unknown,hash:string):Seen|null{
  const r=answer as Scan|null
  if(r!==null&&typeof r==='object'&&!Object.keys(r).length)return null
  if(typeof r?.hash!=='string'||'0x'+r.hash.toLowerCase()!==hash||typeof r.contractRet!=='string'||!Number.isSafeInteger(r.block)||!Number.isSafeInteger(r.timestamp))throw Error('RECEIPT')
  const ok=r.contractRet==='SUCCESS'
  const moves=(ok&&Array.isArray(r.trc20TransferInfo)?r.trc20TransferInfo as ScanMove[]:[]).map((m):Move=>{
    const [token,from,to]=[m.contract_address,m.from_address,m.to_address].map(x=>typeof x==='string'?tronToHex(x):null)
    if(!token||!from||!to||typeof m.amount_str!=='string'||!/^\d+$/.test(m.amount_str))throw Error('RECEIPT')
    return {token,from,to,units:BigInt(m.amount_str)}
  })
  return {ok,block:String(r.block),blockHash:null,at:validTimestamp(r.timestamp)?r.timestamp:null,moves}
}
const print=(m:Move)=>[m.token,m.from,m.to,m.units].join(' ')
/** Both sources must name the same block and show the same transfers of the tokens we know. Of other tokens only what both show is kept. */
function agree(rail:Rail,a:Seen,b:Seen):Seen|null{
  const known=new Set([...rail.tokens,...rail.lookalikes].map(t=>t.address))
  const list=(s:Seen)=>s.moves.filter(m=>known.has(m.token)).map(print).sort().join('\n')
  if(a.ok!==b.ok||a.block!==b.block||(a.blockHash&&b.blockHash&&a.blockHash!==b.blockHash)||list(a)!==list(b))return null
  const seen=new Set(b.moves.map(print)),{poor,...rest}=a
  return {...rest,at:a.at??b.at,moves:a.moves.filter(m=>seen.has(print(m))),...(poor&&b.poor?{poor}:{})}
}
/**
 * READ: two sources show the same. NONE: two do not know it. ONE_SOURCE: one has it and no second one does.
 * DIFFER: two show different things. NO_ANSWER: fewer than two answered.
 */
export type Look={state:'READ'; seen:Seen; by:string[]; input?:string|null}|{state:'NONE'|'ONE_SOURCE'|'DIFFER'|'NO_ANSWER'}
const ask=async(source:Source,hash:string,call:Call)=>source.reads==='tronscan'
  ?readTronscan(await call(source,'transaction-info',[hash]),hash):readReceipt(await call(source,'eth_getTransactionReceipt',[hash]),hash)
export async function look(rail:Rail,hash:string,call:Call):Promise<Look>{
  // An answer of null says that the source does not know the transaction. No entry means that it did not answer.
  const answers=new Map<Source,Seen|null>()
  const next=async(source:Source)=>{try{answers.set(source,await ask(source,hash,call))}catch{/* another source is asked instead */}}
  await Promise.all(rail.sources.slice(0,2).map(next))
  for(let i=2;;i++){
    const know=rail.sources.flatMap(source=>{const seen=answers.get(source);return seen?[{source,seen}]:[]}),unknown=answers.size-know.length
    if(know.length>=2){
      const seen=agree(rail,know[0].seen,know[1].seen)
      return seen?{state:'READ',seen:seen.at===null?await dated(seen,know.map(k=>k.source),call):seen,by:know.map(k=>new URL(k.source.url).host)}:{state:'DIFFER'}
    }
    if(!know.length&&unknown>=2)return {state:'NONE'}
    if(i>=rail.sources.length)return {state:know.length&&unknown?'ONE_SOURCE':'NO_ANSWER'}
    await next(rail.sources[i])
  }
}
/** A receipt has no time. It comes with the block that both sources named, and without it the transfer still counts. */
async function dated(seen:Seen,sources:readonly Source[],call:Call):Promise<Seen>{
  for(const source of sources){
    try{
      const block=await call(source,'eth_getBlockByNumber',['0x'+BigInt(seen.block).toString(16),false]) as {hash?:unknown;timestamp?:unknown}|null
      if(block&&typeof block.hash==='string'&&block.hash.toLowerCase()===seen.blockHash&&typeof block.timestamp==='string'&&/^0x[0-9a-f]+$/i.test(block.timestamp)){
        const at=Number(BigInt(block.timestamp))*1000
        if(validTimestamp(at))return {...seen,at}
      }
    }catch{/* the other source may answer */}
  }
  return seen
}
/** What the transaction was asked to do. One source is enough: it only explains a transfer that two sources do not show. */
async function calldata(rail:Rail,hash:string,by:readonly string[],call:Call):Promise<string|null>{
  for(const source of rail.sources.filter(s=>by.includes(new URL(s.url).host))){
    try{
      const tx=await call(source,'eth_getTransactionByHash',[hash]) as {hash?:unknown;input?:unknown}|null
      if(typeof tx?.hash==='string'&&tx.hash.toLowerCase()===hash&&typeof tx.input==='string'&&/^0x[0-9a-f]*$/i.test(tx.input))return tx.input.toLowerCase()
    }catch{/* the other source may answer */}
  }
  return null
}
/**
 * The amount that the transaction was asked to send to the recipient, or null. A smart account or a Safe carries the token's own
 * transfer(recipient, amount) inside its call, and its transaction can succeed when that part failed.
 */
export function askedFor(input:string,row:Pick<Row,'token'|'recipient'|'sent'>):bigint|null{
  if(row.recipient===null||!input.includes(row.token.address.slice(2)))return null
  const to=row.recipient.slice(2).padStart(64,'0'),amounts:bigint[]=[]
  for(let i=input.indexOf(to);i>=0;i=input.indexOf(to,i+1)){
    const units=input.slice(i+64,i+128)
    // transfer(to, amount), or transferFrom(from, to, amount)
    if(i%2===0&&units.length===64&&(input.slice(i-8,i)==='a9059cbb'||input.slice(i-72,i-64)==='23b872dd')&&/[1-9a-f]/.test(units))amounts.push(BigInt('0x'+units))
  }
  return amounts.find(n=>n===row.sent)??amounts[0]??null
}
/** A hash that this network does not know may belong to another one: the usual slip when a list is put together by hand. */
export async function findElsewhere(hash:string,except:number,call:Call):Promise<string[]>{
  const found=await Promise.all(rails.filter(r=>r.id!==except).map(async r=>{
    try{return await ask(r.sources[0],hash,call)?[r.name]:[]}catch{return []}
  }))
  return found.flat()
}

export const verdicts=['ARRIVED','SHORT','OVER','OTHER_TOKEN','OTHER_RECIPIENT','NO_TRANSFER','FAILED','FAILED_INSIDE','SAME_TRANSFER','NOT_FOUND','UNCLEAR'] as const
export type Verdict=typeof verdicts[number]
export const notices=['BELOW_QUOTE','REPEAT','RECENT','NO_RECIPIENT','BEFORE_QUOTE'] as const
export type Notice=typeof notices[number]
/** What explains the verdict, where the transaction itself shows it. */
export type Detail={
  feeTo?:string                    // SHORT: the missing part went to this address in the same transaction
  other?:{label:string;amount:string|null}  // OTHER_TOKEN: what reached the recipient instead
  went?:string                     // OTHER_RECIPIENT: where the exact amount went
  self?:true                       // NO_TRANSFER: the address sent the token to itself
  tried?:bigint                    // FAILED_INSIDE: what the transaction was asked to send to the recipient
  poor?:true                       // FAILED_INSIDE: because the paying wallet held too little
  sameAs?:number[]                 // SAME_TRANSFER: rows that already use the transfer
  foundOn?:string[]                // NOT_FOUND: networks that do know the hash
  source?:Exclude<Look['state'],'READ'|'NONE'>|'SEVERAL'|'ALLOCATION'  // UNCLEAR: source disagreement or transfers that cannot be attributed to one row
}
export type Result={row:Row; verdict:Verdict; arrived:bigint|null; parts:number; at:number|null; minutes:number|null
  notices:Notice[]; repeats:number[]; detail:Detail; by:string[]}
const HOUR=3_600_000
export const keyOf=(r:Pick<Row,'rail'|'hash'>)=>r.rail.id+':'+r.hash

/** Every transfer goes to one row at most. Exact matches are made first. Remaining transfers
 * are attributed only when one unresolved row can use them; amounts alone do not map split payments to orders. */
function share(rows:readonly Row[],moves:readonly Move[]){
  const used=new Map<Move,number>(),got=new Map<Row,Move[]>()
  const fits=(r:Row,m:Move)=>m.token===r.token.address&&m.units>0n&&m.from!==m.to&&(r.recipient===null||m.to===r.recipient)
  const free=(r:Row)=>moves.filter(m=>!used.has(m)&&fits(r,m))
  const take=(r:Row,list:Move[])=>{for(const m of list)used.set(m,r.n);got.set(r,list)}
  for(const named of [true,false])for(const r of rows){
    if((r.recipient!==null)!==named)continue
    const exact=free(r).find(m=>m.units===r.sent)
    if(exact)take(r,[exact])
  }
  const pending=rows.filter(r=>!got.has(r)),candidates=new Map(pending.map(r=>[r,free(r)]))
  const wanted=new Map<Move,Row[]>(),ambiguous=new Set<Row>()
  for(const [r,list] of candidates)for(const m of list)wanted.set(m,[...(wanted.get(m)??[]),r])
  for(const owners of wanted.values())if(owners.length>1)owners.forEach(r=>ambiguous.add(r))
  for(const r of pending){
    if(ambiguous.has(r))continue
    const left=candidates.get(r)!
    if(left.length&&(r.recipient!==null||left.length===1))take(r,left)
  }
  return {used,got,fits,free,ambiguous}
}
function judge(row:Row,seen:Seen,input:string|null,s:ReturnType<typeof share>):Pick<Result,'verdict'|'arrived'|'parts'|'detail'>{
  if(!seen.ok)return {verdict:'FAILED',arrived:0n,parts:0,detail:{}}
  if(s.ambiguous.has(row))return {verdict:'UNCLEAR',arrived:null,parts:0,detail:{source:'ALLOCATION'}}
  const mine=s.got.get(row)
  if(mine){
    const arrived=mine.reduce((sum,m)=>sum+m.units,0n)
    const missing=row.sent-arrived
    const fee=missing>0n?seen.moves.find(m=>m.token===row.token.address&&m.units===missing&&!s.used.has(m)&&mine.some(x=>x.from===m.from)):undefined
    return {verdict:missing===0n?'ARRIVED':missing>0n?'SHORT':'OVER',arrived,parts:mine.length,detail:fee?{feeTo:fee.to}:{}}
  }
  if(s.free(row).length)return {verdict:'UNCLEAR',arrived:null,parts:0,detail:{source:'SEVERAL'}}
  const taken=[...s.used].filter(([m])=>s.fits(row,m)).map(([,n])=>n)
  if(taken.length)return {verdict:'SAME_TRANSFER',arrived:null,parts:0,detail:{sameAs:[...new Set(taken)].sort((a,b)=>a-b)}}
  const instead=row.recipient===null?undefined:seen.moves.find(m=>m.to===row.recipient&&m.token!==row.token.address&&m.units>0n)
  if(instead){
    const known=[...row.rail.lookalikes,...row.rail.tokens.map(t=>({label:t.symbol,...t}))].find(t=>t.address===instead.token)
    return {verdict:'OTHER_TOKEN',arrived:0n,parts:0,detail:{other:{label:known?.label??showAddress(row.rail,instead.token),amount:known?decimal(instead.units,known.decimals):null}}}
  }
  const tried=input===null?null:askedFor(input,row)
  if(tried!==null)return {verdict:'FAILED_INSIDE',arrived:0n,parts:0,detail:{tried,...(seen.poor?{poor:true as const}:{})}}
  const same=seen.moves.filter(m=>m.token===row.token.address&&m.units>0n),away=same.filter(m=>m.from!==m.to)
  if(!away.length)return {verdict:'NO_TRANSFER',arrived:0n,parts:0,detail:same.length?{self:true}:{}}
  const exact=away.find(m=>m.units===row.sent&&!s.used.has(m))
  return {verdict:'OTHER_RECIPIENT',arrived:0n,parts:0,detail:exact?{went:exact.to}:{}}
}
/** The verdicts for a whole list. `looks` and `elsewhere` are keyed by keyOf(row). */
export function settle(rows:readonly Row[],looks:ReadonlyMap<string,Look>,elsewhere:ReadonlyMap<string,string[]>,now:number):Result[]{
  const groups=new Map<string,Row[]>()
  for(const r of rows)groups.set(keyOf(r),[...(groups.get(keyOf(r))??[]),r])
  const results=new Map<Row,Result>()
  for(const [key,group] of groups){
    const found=looks.get(key)??{state:'NO_ANSWER' as const}
    const shared=found.state==='READ'&&found.seen.ok?share(group,found.seen.moves):share([],[])
    for(const row of group){
      const at=found.state==='READ'?found.seen.at:null
      const part=found.state==='READ'?judge(row,found.seen,found.input??null,shared)
        :found.state==='NONE'?{verdict:'NOT_FOUND' as const,arrived:null,parts:0,detail:elsewhere.get(key)?.length?{foundOn:elsewhere.get(key)!}:{}}
        :{verdict:'UNCLEAR' as const,arrived:null,parts:0,detail:{source:found.state}}
      const landed=part.parts>0
      const minutes=landed&&at!==null&&row.quotedAt!==null?(at-row.quotedAt)/60_000:null
      const list:Notice[]=[]
      if(landed&&row.quoted!==null&&part.arrived!<row.quoted)list.push('BELOW_QUOTE')
      if(landed&&at!==null&&now-at<HOUR)list.push('RECENT')
      if(landed&&row.recipient===null)list.push('NO_RECIPIENT')
      if(minutes!==null&&minutes<0)list.push('BEFORE_QUOTE')
      results.set(row,{row,...part,at,minutes,notices:list,repeats:[],by:found.state==='READ'?found.by:[]})
    }
  }
  const all=rows.map(r=>results.get(r)!)
  // The same amount to the same address twice within a day may be one payout sent twice.
  const alike=new Map<string,Result[]>()
  for(const r of all)if(r.parts>0&&r.at!==null&&r.row.recipient!==null){
    const key=[r.row.rail.id,r.row.token.address,r.row.recipient,r.row.sent].join(':')
    alike.set(key,[...(alike.get(key)??[]),r])
  }
  for(const same of alike.values())for(const r of same){
    r.repeats=same.filter(x=>x!==r&&Math.abs(x.at!-r.at!)<=24*HOUR).map(x=>x.row.n)
    if(r.repeats.length)r.notices.splice(r.notices.includes('BELOW_QUOTE')?1:0,0,'REPEAT')
  }
  return all
}

export type Options={call:Call; now?:()=>number; progress?:(done:number,all:number)=>void; signal?:AbortSignal; atOnce?:number}
export async function checkPayouts(rows:readonly Row[],{call,now=Date.now,progress,signal,atOnce=5}:Options):Promise<Result[]>{
  const waiting=[...new Map(rows.map(r=>[keyOf(r),r])).values()]
  const looks=new Map<string,Look>(),elsewhere=new Map<string,string[]>(),all=waiting.length
  await Promise.all(Array.from({length:Math.min(atOnce,all)},async()=>{
    for(let r=waiting.shift();r;r=waiting.shift()){
      if(signal?.aborted)fail('CANCELLED')
      const found=await look(r.rail,r.hash,call)
      // The transaction went through and something in the list did not arrive: was it asked for?
      if(found.state==='READ'&&found.seen.ok&&!r.rail.base58&&rows.some(x=>keyOf(x)===keyOf(r)&&!found.seen.moves.some(m=>m.token===x.token.address&&m.to===x.recipient)))
        found.input=await calldata(r.rail,r.hash,found.by,call)
      looks.set(keyOf(r),found)
      if(found.state==='NONE')elsewhere.set(keyOf(r),await findElsewhere(r.hash,r.rail.id,call))
      progress?.(looks.size,all)
    }
  }))
  if(signal?.aborted)fail('CANCELLED')
  return settle(rows,looks,elsewhere,now())
}
type Tools={get?:typeof fetch; wait?:(ms:number)=>Promise<void>; clock?:()=>number}
/** Public sources refuse now and then when asked quickly, so a question is asked three times at most. */
export function fetchCall(signal?:AbortSignal,{get=fetch,wait=ms=>new Promise(done=>setTimeout(done,ms)),clock=Date.now}:Tools={}):Call{
  const next=new Map<string,number>()
  const turn=async({url,pace}:Source)=>{
    if(!pace)return
    const at=Math.max(clock(),next.get(url)??0)
    next.set(url,at+pace)
    if(at>clock())await wait(at-clock())
  }
  return async(source,method,params)=>{
    for(let attempt=1;;attempt++){
      await turn(source)
      if(signal?.aborted)fail('CANCELLED')
      try{
        const timeout=AbortSignal.timeout(15_000)
        const rpc=source.reads===undefined
        const res=await get(rpc?source.url:source.url+'?hash='+String(params[0]).slice(2),{
          ...(rpc?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}:{}),
          signal:signal?AbortSignal.any([signal,timeout]):timeout,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'})
        if(!res.ok)throw Error('SOURCE')
        const body=await res.json() as {result?:unknown;error?:unknown}
        if(!rpc)return body
        if(body.error||body.result===undefined)throw Error('SOURCE')
        return body.result
      }catch(err){
        if(attempt===3||signal?.aborted)throw err
        await wait(attempt*800)
      }
    }
  }
}

/** Every notice needs review, including a missing recipient or an observation less than an hour old. */
export const needsAttention=(r:Result)=>r.verdict!=='ARRIVED'||r.notices.length>0
export function summarize(results:readonly Result[],unread:readonly Unread[]){
  const count=<K extends string>(keys:readonly K[],of:(r:Result)=>readonly K[])=>
    Object.fromEntries(keys.map(k=>[k,results.filter(r=>of(r).includes(k)).length])) as Record<K,number>
  const money=[...new Set(results.map(r=>r.row.token.symbol))].sort().map(symbol=>{
    const of=results.filter(r=>r.row.token.symbol===symbol)
    // Eighteen decimals hold every token here, so amounts from different networks can be added.
    const sum=(f:(r:Result)=>bigint|null)=>decimal(of.reduce((s,r)=>s+(f(r)??0n)*10n**BigInt(18-r.row.token.decimals),0n),18)
    return {symbol,sent:sum(r=>r.row.sent),arrived:sum(r=>r.arrived),
      short:sum(r=>r.arrived!==null&&r.arrived<r.row.sent?r.row.sent-r.arrived:0n),unknown:sum(r=>r.arrived===null?r.row.sent:0n)}
  })
  const waits=results.flatMap(r=>r.minutes!==null&&r.minutes>=0?[r.minutes]:[]).sort((a,b)=>a-b)
  return {rows:results.length+unread.length,unread:unread.length,needsReview:results.filter(needsAttention).length+unread.length,
    verdicts:count(verdicts,r=>[r.verdict]),notices:count(notices,r=>r.notices),
    networks:Object.fromEntries(rails.flatMap(rail=>{const n=results.filter(r=>r.row.rail.id===rail.id).length;return n?[[rail.names[0],n]]:[]})) as Record<string,number>,
    money,minutes:waits.length?{rows:waits.length,middle:(waits[(waits.length-1)>>1]+waits[waits.length>>1])/2,slowest:waits.at(-1)!}:null}
}
export type Summary=ReturnType<typeof summarize>
/** For someone who may not share the list itself: how many rows ended how, without amounts, addresses, hashes or ids. */
export function countsOnly(s:Summary){
  return {schema:'NEXTON_ARRIVALS_1',rows:s.rows,unread:s.unread,needsReview:s.needsReview,verdicts:s.verdicts,notices:s.notices,networks:s.networks,minutes:s.minutes,
    settlement:false,mayPay:false}
}
const signed=(n:bigint,d:number)=>(n<0n?'-':'')+decimal(n<0n?-n:n,d)
/** One line for each row of the list. A spreadsheet would run an id that starts like a formula, so that gets a quote mark in front. */
export function reportCsv(results:readonly Result[],unread:readonly Unread[]):string{
  const cell=(v:string)=>/[",\r\n]/.test(v)?'"'+v.replaceAll('"','""')+'"':v
  const id=(v:string)=>/^[=+\-@\t\r]/.test(v)?"'"+v:v
  const reason=(r:Result)=>{
    const d=r.detail
    return d.feeTo?'to '+showAddress(r.row.rail,d.feeTo):d.other?[d.other.amount,d.other.label].filter(Boolean).join(' '):d.went?'to '+showAddress(r.row.rail,d.went)
      :d.tried!==undefined?'tried '+decimal(d.tried,r.row.token.decimals)+(d.poor?', balance too low':'')
      :d.self?'sent to itself':d.sameAs?'row '+d.sameAs.join(' '):d.foundOn?'on '+d.foundOn.join(' '):d.source??''
  }
  const lines=[...results.map(r=>{
    const show=(n:bigint|null)=>n===null?'':signed(n,r.row.token.decimals)
    return {n:r.row.n,line:[String(r.row.n),id(r.row.id),r.row.rail.names[0],r.row.token.symbol,r.row.hash,r.verdict,show(r.row.sent),show(r.arrived),
      show(r.arrived===null?null:r.arrived-r.row.sent),show(r.row.quoted),show(r.parts>0&&r.row.quoted!==null?r.arrived!-r.row.quoted:null),
      // The block time describes the transaction. Only an attributed transfer has an arrival time.
      r.parts===0||r.at===null?'':new Date(r.at).toISOString(),r.minutes===null?'':r.minutes.toFixed(1),reason(r),
      r.notices.map(k=>k==='REPEAT'?'REPEAT row '+r.repeats.join(' '):k).join('; '),r.by.join(' ')]}
  }),...unread.map(u=>({n:u.n,line:[String(u.n),id(u.id),'','','','NOT_READ','','','','','','','',u.why,'','']}))].sort((a,b)=>a.n-b.n)
  return ['row,id,chain,asset,tx_hash,result,sent,arrived,difference,quoted,difference_to_quote,arrived_at,minutes_from_quote,reason,notices,sources',
    ...lines.map(l=>l.line.map(cell).join(','))].join('\r\n')+'\r\n'
}

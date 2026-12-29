import {useRef,useState} from 'react';
import {checkPayouts,columns,countsOnly,fetchCall,limits,needsAttention,parsePayouts,reportCsv,summarize,verdicts,type Field,type Result,type Unread,type Verdict} from './src/lib/v2/arrivals';
import {sampleList} from './src/lib/v2/arrivals-sample';
import {bindPaperFile} from './src/lib/v2/paper-file';
import {rails,showAddress} from './src/lib/v2/rails';
import {decimal} from './src/lib/v2/receipt-check';
import './arrivals.css';

type View={results:Result[];unread:Unread[];sample:boolean};
type Filter='CHECK'|'ALL'|Verdict;
const label:Record<Verdict,[string,string]>={
 ARRIVED:['전액 도착','Arrived in full'],SHORT:['모자람','Short'],OVER:['더 도착','More than sent'],OTHER_TOKEN:['다른 토큰','Different token'],
 OTHER_RECIPIENT:['다른 주소','Different address'],NO_TRANSFER:['전송 없음','No transfer'],FAILED:['실패한 거래','Failed'],
 FAILED_INSIDE:['지급만 실패','Payout failed inside'],
 SAME_TRANSFER:['두 번 적힘','Listed twice'],NOT_FOUND:['거래 없음','Not found'],UNCLEAR:['확인 못 함','Not confirmed']
};
const field:Record<Field,[string,string]>={
 COLUMNS:['첫 줄과 열 수가 다릅니다. 빈칸의 구분자를 남기고 금액에 쉼표가 있으면 큰따옴표로 묶어 주세요.','The column count differs from the header. Keep separators for empty cells and quote amounts containing commas.'],
 CHAIN:['지원하지 않는 체인입니다.','This network is not supported.'],ASSET:['이 체인에서 지원하지 않는 토큰입니다.','This token is not supported on this network.'],
 HASH:['거래 해시의 형식이 다릅니다.','The transaction hash has the wrong form.'],RECIPIENT:['받는 주소가 이 체인의 주소가 아닙니다.','The recipient is not an address of this network.'],
 SENT:['보낸 금액을 읽을 수 없습니다.','The sent amount cannot be read.'],QUOTED:['안내한 금액을 읽을 수 없습니다.','The quoted amount cannot be read.'],
 TIME:['안내한 시각은 실제 날짜와 시간대가 필요합니다. 예: 2026-11-13T04:00:00Z','The quote time needs a valid calendar date and time zone, as in 2026-11-13T04:00:00Z.']
};
const errors:Record<string,[string,string]>={
 HEADER:['첫 줄에 chain, asset, tx_hash, sent 열이 하나씩 있어야 합니다.','The first line needs one column each for chain, asset, tx_hash and sent.'],
 ROWS:[`지급 1~${limits.rows}건을 넣어 주세요.`,`Use 1 to ${limits.rows} payouts.`],
 SIZE:[`CSV는 ${limits.bytes/1000}KB까지 읽습니다.`,`The CSV can be up to ${limits.bytes/1000} KB.`],
 CSV:['따옴표가 닫히지 않은 칸이 있습니다.','A quoted cell is not closed.']
};
const grouped=(s:string)=>s.replace(/^\d+/,v=>v.replace(/\B(?=(\d{3})+(?!\d))/g,','));

export default function Arrivals({ko}:{ko:boolean}){
 const t=(k:string,e:string)=>ko?k:e;
 const [view,setView]=useState<View|null>(null);
 const [progress,setProgress]=useState<[number,number]|null>(null);
 const [error,setError]=useState('');
 const [filter,setFilter]=useState<Filter>('ALL');
 const running=useRef<AbortController|null>(null);
 const input=useRef<HTMLInputElement>(null);

 function clear(){
  running.current?.abort();running.current=null;
  setView(null);setProgress(null);setError('');setFilter('ALL');
  if(input.current)input.current.value='';
 }
 async function run(read:()=>Promise<string>,sample:boolean){
  clear();
  const mine=running.current=new AbortController();
  try{
   const {rows,unread}=parsePayouts(await read());
   if(mine.signal.aborted)return;
   setProgress([0,rows.length]);
   const results=await checkPayouts(rows,{call:fetchCall(mine.signal),signal:mine.signal,progress:(done,all)=>{if(!mine.signal.aborted)setProgress([done,all])}});
   if(mine.signal.aborted)return;
   setView({results,unread,sample});
   setFilter(results.some(needsAttention)||unread.length?'CHECK':'ALL');
  }catch(e){
   if(mine.signal.aborted)return;
   const key=e instanceof Error?e.message:'';
   setError(Object.hasOwn(errors,key)?t(...errors[key]):t('파일을 읽지 못했습니다. UTF-8 CSV인지 확인하세요.','The file cannot be read. Check that it is a UTF-8 CSV.'));
  }finally{if(running.current===mine)setProgress(null)}
 }
 const pick=(file?:File)=>{
  if(!file)return;
  void run(async()=>{
   if(file.size>limits.bytes)throw Error('SIZE');
   return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  },false);
 };

 const summary=view&&summarize(view.results,view.unread);
 const shown=view?view.results.filter(r=>filter==='ALL'||(filter==='CHECK'?needsAttention(r):r.verdict===filter)):[];
 const lost=view&&(filter==='ALL'||filter==='CHECK')?view.unread:[];
 const checks=summary?.needsReview??0;
 const status=progress?t(`조회처 두 곳에서 ${progress[1]}건 가운데 ${progress[0]}건을 확인했습니다.`,`Read ${progress[0]} of ${progress[1]} transactions from two sources.`)
  :error||(view?.sample?t('공개된 거래로 만든 예시입니다. 고객의 지급이 아니고, 문제를 보여 주려고 일부 값을 일부러 틀리게 적었습니다.','A sample made from public transactions. They are not customer payouts, and some values are wrong on purpose.'):'');
 return <main className="nx-home nx-batch nx-arrivals">
  <div className="nx-kicker">Receipts &nbsp; / &nbsp; {t('지급 도착 점검','Payout arrival check')}</div>
  <h1>{t('보낸 지급이 모두 도착했나요?','Did every payout arrive?')}</h1>
  <p>{t('보낸 지급의 목록을 넣으면 거래마다 운영자가 다른 조회처 두 곳을 읽습니다. 받는 주소에 보내려던 토큰이 전액 도착했는지, 모자라면 왜 그런지 보여 줍니다.','Add a list of the payouts you sent. For each transaction the page reads two sources run by different operators and shows whether the full amount reached the recipient in the right token, and if not, why.')}</p>
  <section className="nx-pick">
   <b>{t('목록은 이 탭에만 남습니다','Your list stays in this tab')}</b>
   <div className="nx-small">{t('조회처에는 거래 해시만 보냅니다. 주소, 금액, 지급 번호는 보내지 않습니다.','The sources receive transaction hashes only. Addresses, amounts and payout ids are not sent.')}</div>
   <input ref={input} hidden id="arrivals-file" type="file" accept=".csv,text/csv" onChange={e=>pick(e.currentTarget.files?.[0])}/>
   <div className="nx-bactions">
    <button className="prime" id="pick-arrivals" onClick={()=>input.current?.click()}>{t('지급 목록 CSV 선택','Choose a payout CSV')}</button>
    <button id="sample-arrivals" onClick={()=>void run(async()=>sampleList,true)}>{t('예시 10건 점검','Check 10 sample payouts')}</button>
    <a id="arrivals-template" download="NEXTON_Payouts.csv" ref={a=>bindPaperFile(a,'\uFEFF'+columns.join(',')+'\r\n','text/csv')}>{t('CSV 양식 받기','Get the CSV template')}</a>
    <button id="clear-arrivals" disabled={!view&&!progress&&!error} onClick={clear}>{progress?t('멈추기','Stop'):t('비우기','Clear')}</button>
   </div>
  </section>
  <div role="status" id="arrivals-status" aria-live="polite">{status}</div>
  {view&&summary&&<section id="arrivals-results">
   <h2>{checks?t(`${summary.rows}건 가운데 ${checks}건을 확인하세요`,`${checks} of ${summary.rows} payouts need a look`):t(`${summary.rows}건이 모두 전액 도착했습니다`,`All ${summary.rows} payouts arrived in full`)}</h2>
   <p id="arrivals-observation-scope">{t(
    `수취인 주소까지 대조한 관측 ${view.results.filter(r=>r.parts>0&&r.row.recipient!==null).length}건 · 주소 없이 금액만 대조 ${summary.notices.NO_RECIPIENT}건 · 한 시간 이내 관측 ${summary.notices.RECENT}건`,
    `Recipient-matched observations ${view.results.filter(r=>r.parts>0&&r.row.recipient!==null).length} · Amount-only matches ${summary.notices.NO_RECIPIENT} · Recorded within the last hour ${summary.notices.RECENT}`)}</p>
   <div className="arrive-money">{summary.money.map(m=><dl key={m.symbol}>
    <div><dt>{t(`보낸 ${m.symbol}`,`${m.symbol} sent`)}</dt><dd>{grouped(m.sent)}</dd></div>
    <div><dt>{t('도착 확인','Seen to arrive')}</dt><dd>{grouped(m.arrived)}</dd></div>
    <div data-off={m.short!=='0'}><dt>{t('도착하지 않음','Did not arrive')}</dt><dd>{grouped(m.short)}</dd></div>
    <div data-off={m.unknown!=='0'}><dt>{t('확인 못 함','Not confirmed')}</dt><dd>{grouped(m.unknown)}</dd></div>
   </dl>)}</div>
   {summary.minutes&&<p id="arrivals-minutes">{t(`안내한 시각을 적은 ${summary.minutes.rows}건은 도착까지 중앙값 ${span(summary.minutes.middle,true)}, 가장 늦은 것 ${span(summary.minutes.slowest,true)}이 걸렸습니다.`,`For the ${summary.minutes.rows} payouts with a quote time, the median wait was ${span(summary.minutes.middle,false)} and the longest ${span(summary.minutes.slowest,false)}.`)} <small>{t('건수가 짝수이면 가운데 두 시간의 평균입니다.','For an even count, the median is the mean of the two middle waits.')}</small></p>}
   <div className="nx-filters" role="group" aria-label={t('결과별로 보기','Filter by result')}>
    {(['CHECK','ALL',...verdicts] as const).map(key=>{
     const n=key==='CHECK'?checks:key==='ALL'?summary.rows:summary.verdicts[key];
     return n>0&&<button key={key} data-filter={key} aria-pressed={filter===key} onClick={()=>setFilter(key)}>{key==='CHECK'?t('확인할 것','To check'):key==='ALL'?t('전체','All'):t(...label[key])} <b>{n}</b></button>;
    })}
   </div>
   <ul id="arrival-rows">
    {[...lost.map(u=>({n:u.n,item:<li key={u.n} data-row={u.n} data-result="NOT_READ"><div className="arrive-line"><b>{u.id||t(`${u.n}행`,`Row ${u.n}`)}</b><span>{t('읽지 못한 행','Row not read')}</span></div><p>{t(...field[u.why])}</p><small>{t(`CSV ${u.n}행`,`CSV row ${u.n}`)}</small></li>})),
      ...shown.map(r=>({n:r.row.n,item:<Item key={r.row.n} r={r} t={t} ko={ko}/>}))].sort((a,b)=>a.n-b.n).map(x=>x.item)}
   </ul>
   <div className="nx-bactions">
    <a id="save-arrivals" download="NEXTON_Arrivals.csv" ref={a=>bindPaperFile(a,'\uFEFF'+reportCsv(view.results,view.unread),'text/csv')}>{t('결과 CSV 저장','Save the results as CSV')}</a>
    <a id="save-counts" download="NEXTON_Arrival_Counts.json" ref={a=>bindPaperFile(a,JSON.stringify({...countsOnly(summary),sample:view.sample},null,2))}>{t('건수만 저장','Save counts only')}</a>
   </div>
   <small>{t('결과 CSV에는 목록의 주소와 금액이 들어 있습니다. 건수 파일에는 주소, 금액, 해시, 지급 번호가 없습니다.','The results hold the addresses and amounts of your list. The counts hold no addresses, amounts, hashes or payout ids.')}</small>
  </section>}
  <details>
   <summary>{t('CSV 작성법','CSV format')}</summary>
   <p>{t('첫 줄에 열 이름을 적습니다. chain, asset, tx_hash, sent는 꼭 있어야 하고 순서는 상관없습니다. 모르는 열은 건너뜁니다.','Name the columns in the first line. chain, asset, tx_hash and sent are required, in any order. Other columns are ignored.')}</p>
   <ul>
    <li><code>recipient</code> {t('받는 주소입니다. 비우면 같은 금액의 전송이 있는지만 봅니다.','The recipient. Without it, only a transfer of the same amount is looked for.')}</li>
    <li><code>sent</code> {t('보낸 금액입니다. 1234.50 또는 "1,234.50"처럼 적어 주세요.','The amount in token units. Use 1234.50 or "1,234.50".')}</li>
    <li><code>quoted</code> {t('고객에게 안내한 금액입니다. 같은 토큰일 때만 적습니다.','The amount you promised the customer, in the same token.')}</li>
    <li><code>quoted_at</code> {t('안내한 시각입니다. 시간대까지 적으면 도착까지 걸린 시간을 셉니다.','When you promised it, with the time zone. The page then counts how long the payout took.')}</li>
    <li><code>id</code> {t('내부 지급 번호입니다. 조회처로 보내지 않습니다.','Your payout id. It is not sent to the sources.')}</li>
   </ul>
  </details>
  <details>
   <summary>{t('지원하는 체인과 조회처','Networks and sources')}</summary>
   <ul>{rails.map(r=><li key={r.id}><b>{r.name}</b> <code>{r.names[0]}</code> {r.tokens.map(x=>x.symbol).join(', ')}<small>{r.sources.map(s=>new URL(s.url).host).join(' / ')}</small></li>)}</ul>
   <p>{t('USDC는 발행사가 적은 컨트랙트만 인정합니다. BNB Smart Chain의 두 토큰은 바이낸스가 발행한 Binance-Peg입니다. 트론은 조회처의 속도 제한 때문에 한 건에 0.5초쯤 걸립니다. 솔라나는 열쇠 없이 읽을 수 있는 조회처가 한 곳뿐이라 넣지 않았습니다.','USDC counts only in the contract its issuer lists. Both tokens on BNB Smart Chain are the Binance-Peg versions. A Tron payout takes about half a second, because its sources limit how fast they answer. Solana is not included, because only one source answers without a key.')}</p>
  </details>
  <p className="nx-limit">{t('체인에 남은 토큰 전송만 봅니다. 은행 계좌로 나간 구간, 받는 주소의 주인, 지급할 의무가 있었는지는 확인하지 않습니다. 이 결과만으로 다시 보내거나 환불하지 마세요.','The page sees token transfers on the chain only. It does not check bank legs, who owns an address, or whether a payout was owed. Do not resend or refund on this result alone.')}</p>
  <div className="nx-bactions"><a href={'/payout'+(ko?'?lang=ko':'')}>{t('한 건의 견적과 지급 차이 검토','Review the quote and payout of one order')} →</a></div>
 </main>;
}
function span(minutes:number,ko:boolean){
 if(minutes<1){const s=Math.round(minutes*60);return ko?`${s}초`:`${s} s`}
 if(minutes<90){const m=Math.round(minutes);return ko?`${m}분`:`${m} min`}
 const h=(minutes/60).toFixed(1);return ko?`${h}시간`:`${h} h`;
}
function Item({r,t,ko}:{r:Result;t:(k:string,e:string)=>string;ko:boolean}){
 const {row}=r,d=r.detail,symbol=row.token.symbol;
 const money=(n:bigint)=>grouped(decimal(n<0n?-n:n,row.token.decimals))+' '+symbol;
 const place=(address:string)=>showAddress(row.rail,address);
 const lines=(list:number[])=>list.join(', ');
 const gap=r.arrived===null?0n:r.arrived-row.sent;
 const why:Record<Verdict,()=>string>={
  ARRIVED:()=>r.parts>1?t(`${r.parts}번에 나뉘어 전액 도착했습니다.`,`The full amount arrived in ${r.parts} parts.`):t('전액 도착했습니다.','The full amount arrived.'),
  SHORT:()=>d.feeTo?t(`${money(gap)}가 같은 거래에서 ${place(d.feeTo)}로 나갔습니다. 수수료로 뗀 금액인지 확인하세요.`,`${money(gap)} went to ${place(d.feeTo)} in the same transaction. Check whether it is a fee taken from the payout.`)
   :t(`${money(gap)}가 모자랍니다. 이 거래에는 이유가 나타나지 않습니다.`,`${money(gap)} is missing. This transaction does not show why.`),
  OVER:()=>t(`목록보다 ${money(gap)}가 더 도착했습니다.`,`${money(gap)} more than listed arrived.`),
  OTHER_TOKEN:()=>d.other!.amount===null?t(`받는 주소에 다른 토큰이 도착했습니다. 컨트랙트 ${d.other!.label}`,`A different token reached the recipient. Contract ${d.other!.label}`)
   :t(`받는 주소에 ${grouped(d.other!.amount)} ${d.other!.label}가 도착했습니다. 목록에 적힌 ${symbol}와 다른 토큰입니다.`,`The recipient got ${grouped(d.other!.amount)} ${d.other!.label}, a different token from the ${symbol} in your list.`),
  OTHER_RECIPIENT:()=>d.went?t(`같은 금액이 ${place(d.went)}로 갔습니다. 목록의 받는 주소와 다릅니다.`,`The same amount went to ${place(d.went)}, which is not the recipient in your list.`)
   :t(`이 거래의 ${symbol}는 목록에 적힌 주소로 가지 않았습니다.`,`No ${symbol} in this transaction went to the recipient in your list.`),
  NO_TRANSFER:()=>d.self?t('보낸 주소와 받는 주소가 같아 옮겨진 금액이 없습니다.','The sender and the recipient are the same address, so nothing moved.')
   :t(`이 거래에는 ${symbol} 전송이 없습니다. 거래 해시를 확인하세요.`,`This transaction has no ${symbol} transfer. Check the hash.`),
  FAILED:()=>t('거래가 실패해 옮겨진 금액이 없습니다.','The transaction failed, so nothing moved.'),
  FAILED_INSIDE:()=>t(`거래는 성공했지만 그 안의 지급이 실패했습니다. 이 주소로 ${money(d.tried!)}를 보내려 했고 옮겨진 금액은 없습니다.${d.poor?' 보낸 지갑의 잔액이 모자랐습니다. 지급액은 있어도 지갑이 함께 떼는 수수료가 모자라면 이렇게 끝납니다.':''}`,
   `The transaction succeeded, but the payout inside it failed. It tried to send ${money(d.tried!)} to this address, and nothing moved.${d.poor?' The paying wallet held too little. A wallet that takes its fee in the same token ends like this even when the payout itself is covered.':''}`),
  SAME_TRANSFER:()=>t(`CSV ${lines(d.sameAs!)}행과 같은 전송입니다. 한 건을 두 번 적었는지, 보내지 않은 지급이 있는지 확인하세요.`,`This is the transfer of CSV row ${lines(d.sameAs!)}. Either one payout is listed twice or one was never sent.`),
  NOT_FOUND:()=>d.foundOn?t(`${row.rail.name}에는 없고 ${d.foundOn.join(', ')}에 있는 거래입니다. 체인을 확인하세요.`,`${row.rail.name} does not have this transaction, but ${d.foundOn.join(', ')} does. Check the network.`)
   :t('두 조회처 모두 이 거래를 모릅니다. 해시와 체인을 확인하세요.','Neither source knows this transaction. Check the hash and the network.'),
  UNCLEAR:()=>d.source==='ALLOCATION'?t('같은 거래의 전송이 여러 지급 행에 대응합니다. 주문별 이체 이벤트와 원장을 대조해 지급을 구분하세요.','Several payout rows match the same transfers. Review the order-to-event mapping in the ledger before attributing these amounts.')
   :d.source==='SEVERAL'?t('한 거래에 전송이 여러 건 있습니다. 목록에 받는 주소를 넣으면 구분할 수 있습니다.','The transaction holds several transfers. Add the recipient to your list to tell them apart.')
   :d.source==='DIFFER'?t('두 조회처의 내용이 서로 다릅니다. 잠시 뒤 다시 점검하세요.','The two sources show different things. Check again later.')
   :d.source==='ONE_SOURCE'?t('조회처 한 곳에만 있는 거래입니다. 잠시 뒤 다시 점검하세요.','Only one source has this transaction. Check again later.')
   :t('조회처가 답하지 않았습니다. 잠시 뒤 다시 점검하세요.','A source did not answer. Check again later.')
 };
 const more=r.notices.map(n=>n==='BELOW_QUOTE'?t(`안내한 금액보다 ${money(row.quoted!-r.arrived!)} 적게 도착했습니다.`,`${money(row.quoted!-r.arrived!)} less than the quote arrived.`)
  :n==='REPEAT'?t(`하루 안에 같은 주소로 같은 금액을 보낸 행이 있습니다. CSV ${lines(r.repeats)}행`,`The same amount went to the same address within a day in CSV row ${lines(r.repeats)}.`)
  :n==='RECENT'?t('한 시간 안에 기록된 거래입니다. 나중에 한 번 더 점검하세요.','Recorded within the last hour. Check once more later.')
  :n==='NO_RECIPIENT'?t('목록에 받는 주소가 없어 금액만 맞춰 봤습니다.','The list has no recipient, so only the amount was matched.')
  :t('안내한 시각보다 먼저 기록된 거래입니다. 시각과 시간대를 확인하세요.','Recorded before the quote time. Check the time and its zone.'));
 return <li data-row={row.n} data-result={r.verdict}>
  <div className="arrive-line"><b>{row.id||t(`${row.n}행`,`Row ${row.n}`)}</b><span>{t(...label[r.verdict])}</span><i>{money(row.sent)}</i></div>
  <p>{why[r.verdict]()}{more.map(m=><span key={m}> {m}</span>)}</p>
  <small>{t(`CSV ${row.n}행`,`CSV row ${row.n}`)}, {row.rail.name}{r.at!==null&&<>, {t('거래 기록 시각','Transaction time')} {new Date(r.at).toISOString().slice(0,16).replace('T',' ')} UTC{r.minutes!==null&&r.minutes>=0&&<> ({t(`안내한 뒤 ${span(r.minutes,true)}`,`${span(r.minutes,false)} after the quote`)})</>}</>}, <a href={row.rail.explorer+(row.rail.base58?row.hash.slice(2):row.hash)} target="_blank" rel="noreferrer noopener">{t('탐색기에서 보기','Open in the explorer')}</a></small>
 </li>;
}

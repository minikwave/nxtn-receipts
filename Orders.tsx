import {useRef,useState} from 'react';
import {schema,orders19,reconcile19,limits,demo19,reasons,notices,priorChecks,reuseChecks,type ReuseCheck,type PriorCheck,matchesOrderFilter,type Reason,type Notice,type OrderFilter} from './src/lib/v2/orders';
import {networks} from './src/lib/v2/receipt-check';
import {bindPaperFile} from './src/lib/v2/paper-file';

type State=ReturnType<typeof reconcile19> & {sample:boolean;names:string[]};
const risk=['CONFLICT','PRIOR','REUSED','REPEATED'];
const excluded=['DEMO','TESTNET','ISSUANCE','LOCKUP_OUTFLOW'];
const numbers=(ids:number[])=>ids.map(n=>'#'+n).join(', ');
const label:Record<Reason|Notice|PriorCheck|ReuseCheck,[string,string]>={
 REUSE_QUANTITY:['주문 간 금액 차이','Orders differ in amount'],
 REUSE_RECIPIENT:['주문 간 수취인 차이','Orders differ in recipient'],
 REUSE_ASSET:['주문 간 자산 차이','Orders differ in asset'],
 PRIOR_MULTIPLE:['동일 이력 여러 행','Multiple prior rows'],
 PRIOR_QUANTITY:['이력 금액 차이','Prior amount differs'],
 PRIOR_RECIPIENT:['이력 수취인 차이','Prior recipient differs'],
 PRIOR_ASSET:['이력 자산 차이','Prior asset differs'],
 BLOCK_MISMATCH:['블록 불일치','Block mismatch'],
 PRIOR_POSITION:['이력의 다른 순번','Other prior position'],
 OTHER_POSITION:['주문·파일의 다른 순번','Other position in batch'],
 CONFLICT:['기록 충돌','Conflicting records'], PRIOR:['처리 이력 있음','Prior ledger entry'],
 REUSED:['주문 간 중복','Shared by orders'], REPEATED:['같은 전송 반복','Repeated evidence'],
 MISSING:['대응 파일 없음','File missing'], POSITION:['이벤트 순번 차이','Different position'],
 NETWORK:['체인 차이','Different chain'], ASSET:['자산 차이','Different asset'],
 RECIPIENT:['수취 주소 차이','Different recipient'], QUANTITY:['금액 차이','Different amount'],
 ISSUANCE:['발행 제외','Issuance'], LOCKUP_OUTFLOW:['지정 락업 출고 제외','Lockup outflow'],
 DEMO:['예시 제외','Saved example'], TESTNET:['테스트넷 제외','Testnet'], REVIEW:['실시간 재확인','Recheck live']
};
const errors:Record<string,[string,string]>={
 HEADER:['첫 행은 양식을 그대로 사용하세요.','Use the exact template header.'],
 ROWS:['CHECK 1~50건, PRIOR 0~500건이 필요합니다.','Use 1–50 CHECK rows and 0–500 PRIOR rows.'],
 COUNT:['JSON 파일 1~50개를 선택하세요.','Select 1–50 JSON files.'],
 FILE:['파일당 16 KiB 이하의 NEXTON 전송 JSON을 모두 다시 선택하세요.','Reselect the whole set of NEXTON transfer JSON files, up to 16 KiB each.'],
 SIZE:['CSV는 240,000바이트까지입니다.','Maximum CSV size is 240,000 bytes.'],
 CONTRACT:['계약 주소와 체인을 확인하세요.','Check the contract and network.'],
 INDEX:['토큰의 로그 순번 또는 native를 확인하세요.','Check the log index or native marker.'],
 SCOPE:['첫 열에는 CHECK 또는 PRIOR를 입력하세요.','Use CHECK or PRIOR in the first column.'],
 NETWORK:['체인 ID와 자산을 확인하세요.','Check chain ID and asset.'],
 QUANTITY:['금액과 소수 자릿수를 확인하세요.','Check amount and decimal precision.'],
 RECIPIENT:['수취 주소를 확인하세요.','Check the recipient.'],
 HASH:['거래 해시를 확인하세요.','Check the transaction hash.'],
 INVALID:['대조할 수 없습니다. 원장과 전송 파일을 다시 확인하세요.','Unable to compare. Recheck the ledger and transfer files.']
};
async function read(file:File,n=0){
 if(!n&&file.size>limits.orders)throw Error('SIZE');
 try{
  if(!file.size||(n&&file.size>limits.bytes))throw Error();
  return new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
 }catch{throw Object.assign(Error(n?'FILE':'FORMAT'),{line:n})}
}

export default function Orders({ko}:{ko:boolean}){
 const t=(k:string,e:string)=>ko?k:e;
 const name=(key:Reason|Notice|PriorCheck|ReuseCheck)=>t(...label[key]);
 const [view,setView]=useState<State|null>(null);
 const [csv,setCsv]=useState('');
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const [reveal,setReveal]=useState(false);
 const [filter,setFilter]=useState<OrderFilter>('ALL');
 const generation=useRef(0);
 const sheet=useRef<HTMLInputElement>(null);
 const evidence=useRef<HTMLInputElement>(null);

 function clear(keepCsv=false){
  if(!keepCsv)setCsv('');
  setView(null);setError('');setLoading(false);setFilter('ALL');setReveal(false);
  if(sheet.current)sheet.current.value='';
  if(evidence.current)evidence.current.value='';
  return ++generation.current;
 }
 function fail(e:unknown){
  // File contents, native error messages and filenames never go into the status.
  const key=e instanceof Error?e.message:'';
  const message=Object.hasOwn(errors,key)?t(...errors[key]):t('UTF-8 인코딩과 CSV 열 형식을 확인하세요.','Check UTF-8 encoding and the CSV columns.');
  const n=e instanceof Error&&'line' in e&&typeof e.line==='number'?e.line:0;
  setError(t('전체 보류 · ','On hold · ')+(n?(key==='FILE'?t('파일 ','File '):t('CSV 행 ','CSV row '))+n+' · ':'')+message);
 }
 async function select(files:File[],kind:'csv'|'json'){
  if(!files.length)return;
  if(kind==='json'&&!csv)return;
  const id=clear(kind==='json');
  setLoading(true);
  try{
   if(kind==='csv'){
    const raw=await read(files[0]);
    if(id!==generation.current)return;
    orders19(raw);
    setCsv(raw);
   }else{
    if(files.length>limits.files)throw Error('COUNT');
    const texts=await Promise.all(files.map((f,i)=>read(f,i+1)));
    if(id!==generation.current)return;
    setView({...reconcile19(csv,texts),names:files.map(f=>f.name),sample:false});
   }
  }catch(e){if(id===generation.current)fail(e)}
  finally{if(id===generation.current)setLoading(false)}
 }
 function demo(){
  clear();
  try{
   const example=demo19();
   setView({...reconcile19(example.raw,example.texts),names:[],sample:true});
  }catch{fail(Error('INVALID'))}
 }
 const s=view?.summary;
 const hazard=view?.items.filter(r=>r.flags.some(f=>risk.includes(f))).length;
 const rows=view?.items.filter(r=>matchesOrderFilter(r,filter))??[];
 const cards=s?[
  [t('주문','Orders'),s.orders],[t('파일','Files'),s.files],
  [t('이력·중복·충돌','Prior, repeated or conflicting'),hazard],[name('REVIEW'),s.counts.REVIEW]
 ]:[];
 const status=loading?t('읽는 중…','Reading…'):error||(
  view?.sample?t('공개 예시입니다. 실사용 지표에서 제외합니다.','Public examples only. Excluded from usage metrics.'):
  view?t('선택한 파일만 대조했습니다. 각 행을 펼쳐 확인하세요.','Compared only the selected files. Expand a row for details.'):
  csv?t('CSV 형식을 확인했습니다. 전송 기록을 한 번에 모두 선택하세요.','CSV format checked. Select all transfer files together.'):
  t('독립된 원장의 CSV를 먼저 선택하세요.','Choose the CSV from your independent ledger first.'));
 return <main className="nx-home nx-batch nx-orders">
  <div className="nx-kicker">Receipts &nbsp; / &nbsp; {t('주문 일괄 대조','Local order comparison')}</div>
  <h1>{t('여러 주문에 같은 전송이 쓰였나요?','Did two orders use the same transfer?')}</h1>
  <p>{t('원주문과 전송 기록을 체인, 거래 해시, 이벤트 순번으로 연결합니다. 이미 처리한 전송과 수취 주소·금액 차이를 확인하세요.','Match orders to records by chain, transaction hash and event position. Check for prior credits, recipient differences and amount discrepancies.')}</p>
  <section className="nx-pick">
   <b>{t('이 탭에서만 대조','Compare in this tab')}</b>
   <div className="nx-small">{t('외부 전송·자동 저장 없음 · 언어를 바꾸면 입력이 지워집니다.','No uploads or automatic storage. Changing language clears your inputs.')}</div>
   <input ref={sheet} hidden id="orders-sheet" type="file" accept=".csv,text/csv" onChange={e=>void select(Array.from(e.currentTarget.files??[]),'csv')}/>
   <input ref={evidence} hidden id="orders-files" type="file" multiple accept=".json,application/json" onChange={e=>void select(Array.from(e.currentTarget.files??[]),'json')}/>
   <div className="nx-steps">
    <div>
     <button className={csv?'':'prime'} id="pick-orders" onClick={()=>sheet.current?.click()}>{t('1. 주문 CSV 선택','1. Choose order CSV')}</button>
     <small>{t('주문 1~50건 · 이력 최대 500건','1–50 orders · up to 500 prior entries')}</small>
    </div>
    <div>
     <button className={csv?'prime':''} disabled={!csv||loading} id="pick-transfers" onClick={()=>evidence.current?.click()}>{t('2. 전송 JSON 선택','2. Choose transfer JSON')}</button>
     <small>{t('1~50개 · JSON 형식 v1 · 각 16 KiB 이하','1–50 files · JSON format v1 · up to 16 KiB each')}</small>
    </div>
   </div>
   <div className="nx-bactions">
    <button id="demo-orders" onClick={demo}>{t('예시 12건 열기','Try 12 sample orders')}</button>
    <a id="order-template" download="NEXTON_Orders.csv" ref={a=>bindPaperFile(a,'\uFEFF'+schema+'\r\n','text/csv')}>{t('CSV 양식 받기','Get CSV template')}</a>
    <button id="clear-orders" disabled={!view&&!loading&&!csv&&!error} onClick={()=>clear()}>{t('비우기','Clear')}</button>
   </div>
  </section>
  <div role="status" id="orders-status" aria-live="polite">{status}</div>
  <details>
   <summary>{t('CSV 작성법과 지원 범위','CSV format and coverage')}</summary>
   <p>{t('양식의 첫 행과 열 순서를 유지하세요. 따옴표·공백이 없는 UTF-8 CSV로 240,000바이트까지 가능합니다. 개인정보와 주문번호는 빼고, 수취 주소와 금액은 독립된 원장에서 가져오세요.','Use the exact header and column order in the template. Save as UTF-8 without spaces or quotes, up to 240,000 bytes. Omit names and order IDs. Source recipient and amount from your independent ledger.')}</p>
   <p>{t('검토할 주문은 CHECK, 이미 처리한 이력은 PRIOR로 표시하세요. 이력을 넣으면 같은 체인·거래·순번의 재사용을 찾습니다. 같은 거래에 다른 순번이 있으면 각각의 수취인과 금액을 따로 확인합니다.','Use CHECK for orders and optionally PRIOR for previous credits. We flag reuse of the same chain, transaction and position. If the same transaction has another position, review each recipient and amount separately.')}</p>
   <p>{t('기본 자산의 contract와 event_index에는 모두 native를 적으세요. 토큰은 정확한 계약 주소와 10진수 로그 순번을 사용합니다. 금액은 표시 단위의 소수로 입력하세요. BSC, Arbitrum, Base, OP와 각 테스트넷에서 NEXTON이 지원하는 자산만 대조합니다.','For native assets enter native in both contract and event_index. For tokens use the exact contract address and decimal log index. Enter amounts in decimal display units. Limited to supported assets on BSC, Arbitrum, Base, OP and their testnets.')}</p>
  </details>
  <p className="nx-limit">{t('파일의 진위와 거래 확정, 실제 입금은 별도 확인하세요. 대조 결과로 지급이나 환불을 승인하지 마세요.','Verify authenticity, finality and actual credit separately. Never approve a payment or refund from these results.')}</p>
  {view&&s&&<section id="orders-results">
   <div className="nx-stats">{cards.map(([a,b],i)=><div key={i}><small>{a}</small><b>{b}</b></div>)}</div>
   {!!(view.blockGroups.length||view.repeatedFiles.length||view.excludedFiles.length)&&<details id="file-review">
    <summary>{t('전체 파일 점검 · 블록 불일치 거래 '+s.fileReview.blockTransactions+'건 · 반복 전송 '+s.fileReview.repeatedEvents+'건 · 제외 파일 '+s.fileReview.excludedFiles+'개','All files · Block mismatches '+s.fileReview.blockTransactions+' transactions · Repeated events '+s.fileReview.repeatedEvents+' · Excluded files '+s.fileReview.excludedFiles)}</summary>
    <p>{t('주문·이력과 연결되지 않은 파일도 포함합니다. 반복된 파일만으로 지급 여부나 횟수를 판단하지 마세요.','Includes files without orders or ledger entries. Repeated files do not establish whether or how often a credit was made.')}</p>
    {!!view.blockGroups.length&&<p className="nx-hint">{t('블록 정보가 다른 거래는 모든 순번을 보류하고 실시간으로 다시 조회하세요. 연결 행은 해당 거래의 모든 순번을 포함합니다.','Hold and recheck every position in transactions with inconsistent block data. Linked lines cover all positions for these transactions.')}</p>}
    <ul>
     {view.blockGroups.map(g=><li key={'b'+g.files[0]} data-block-group={g.files[0]}>
      <b>{t('블록 불일치','Block mismatch')} · {[g.height&&t('번호','Height'),g.hash&&t('해시','Hash'),g.time&&t('시각','Time')].filter(Boolean).join(' · ')}</b>
      <small>{t('파일','Files')} {numbers(g.files)}</small>
      {!!g.checks.length&&<small>CHECK {numbers(g.checks)}</small>}
      {!!g.prior.length&&<small>PRIOR {numbers(g.prior)}</small>}
     </li>)}
     {view.repeatedFiles.map(g=><li key={'r'+g.files[0]} data-repeat-group={g.files[0]}>
      <b>{t('동일 전송을 가리키는 파일','Files with the same event key')} {numbers(g.files)}</b>
      {g.differs&&<small className="delta">{t('보류 · 전송 정보 차이','Hold · Transfer details differ')} · {[g.asset&&t('자산','Asset'),g.recipient&&t('수취인','Recipient'),g.sender&&t('발신인','Sender'),g.quantity&&t('같은 자산의 금액','Amount within one asset')].filter(Boolean).join(' · ')}</small>}
      {!!g.checks.length&&<small>CHECK {numbers(g.checks)}</small>}
      {!!g.prior.length&&<small>PRIOR {numbers(g.prior)}</small>}
     </li>)}
    </ul>
    {!!view.excludedFiles.length&&<p id="excluded-files">{t('일반 고객 전송에서 제외할 파일','Files excluded from customer transfers')} {numbers(view.excludedFiles)}</p>}
   </details>}
   {!!s.priorRows&&<details id="ledger-files">
    <summary>{t('이력과 파일 대조 · 차이 '+s.priorEvidence.differingFiles+'개 파일 · 미대조 '+s.priorEvidence.withoutFile+'건','Ledger vs. files · Files with differences '+s.priorEvidence.differingFiles+' · Events without files '+s.priorEvidence.withoutFile)}</summary>
    <p>{t('이력에 있는 전송 '+s.priorDistinct+'건 중 선택한 파일이 있는 전송은 '+s.priorEvidence.withFile+'건입니다. 주문 필터와 관계없이 모든 이력을 기준으로 봅니다.','Prior events with a file, regardless of order filters · '+s.priorEvidence.withFile+' / '+s.priorDistinct)}</p>
    {!!s.priorEvidence.withoutFile&&<p className="nx-hint">{t('파일이 없는 전송 '+s.priorEvidence.withoutFile+'건은 대조할 수 없습니다.','No comparison is possible for prior events without a file.')}</p>}
    {!!view.uncoveredPrior.length&&<small id="uncovered-prior">{t('선택한 파일에 없는 이력 행','Prior rows without files')} · PRIOR {numbers(view.uncoveredPrior)}</small>}
    {!!view.priorFiles.length&&<>
     <p>{t('파일마다 같은 체인·거래·순번의 이력 행과 대조합니다. 파일 수와 지급 건수는 다를 수 있습니다. 차이 또는 충돌이 있으면 처리를 보류하고 원장을 확인하세요.','Each file is compared to prior rows for the same chain, hash and position. File counts do not establish credits. Hold discrepancies and conflicts for ledger review.')}</p>
     <ul>{view.priorFiles.map(f=><li key={f.file} data-ledger-file={f.file}>
      <b>{t('파일 #','File #')}{f.file} · {f.checks.length?'CHECK '+numbers(f.checks):t('이력에만 연결','Prior only')}</b>
      <small>PRIOR {numbers(f.prior)}</small>
      {!!f.assetRows.length&&<small className="delta" data-diff="asset">{t('자산 차이 · 금액 비교 제외','Asset differs · amount comparison skipped')} · PRIOR {numbers(f.assetRows)}</small>}
      {!!f.recipientRows.length&&<small className="delta" data-diff="recipient">{t('수취인 차이','Recipient differs')} · PRIOR {numbers(f.recipientRows)}</small>}
      {!!f.quantityRows.length&&<small className="delta" data-diff="quantity">{t('금액 차이','Amount differs')} · PRIOR {numbers(f.quantityRows)}</small>}
      {!!f.repeats.length&&<small className="delta">{t('동일 전송을 가리키는 파일','Files with the same event key')} {numbers(f.repeats)}</small>}
      {!!f.conflicts.length&&<small className="delta">{t('충돌하는 파일','Conflicting files')} {numbers(f.conflicts)}</small>}
      {f.excluded&&<small className="delta">{t('일반 고객 전송에서 제외','Exclude from customer transfers')}</small>}
     </li>)}</ul>
    </>}
   </details>}
   <div className="nx-queue">
    <h2>{t('검토할 주문','Orders to review')}</h2>
    <p>{t('CSV 행 번호, 첫 사유와 추가 확인 항목을 표시합니다. 한 행이 여러 필터에 나타날 수 있습니다.','Rows show the CSV line, primary reason and extra checks. Filters can overlap.')}</p>
    {s.noticeCounts.BLOCK_MISMATCH>0&&<p className="nx-hint">{t('블록 정보가 다른 거래는 처리를 보류하세요. 같은 거래의 모든 순번을 실시간으로 다시 확인하세요.','Hold transactions with inconsistent block data. Recheck every position in each affected transaction live.')}</p>}
    {s.noticeCounts.PRIOR_POSITION>0&&<p className="nx-hint">{t('처리 이력에 같은 거래의 다른 순번이 있습니다. 원장에서 각 전송이 어느 주문에 쓰였는지 확인하세요.','Prior credits reference another position in the same transaction. Check which order each transfer was credited to.')}</p>}
    {s.priorRepeatedEvents>0&&<details id="prior-repeats">
     <summary>{t('이력에서 반복된 전송 '+s.priorRepeatedEvents+'건 · 세부 값 불일치 '+s.priorConflictingEvents+'건','Repeated prior events '+s.priorRepeatedEvents+' · conflicting '+s.priorConflictingEvents)}</summary>
     <p>{t('주문 필터와 무관하게 CSV 전체를 확인합니다. 반복 기재만으로 중복 지급을 판단하지 마세요.','Includes the entire CSV regardless of order filters. Repeated rows alone cannot establish a double credit.')}</p>
     <ul>{view.repeatedPrior.map(p=><li key={p.lines[0]}>{p.conflict?t('값 다름','Details differ'):t('값 동일','Same details')} · {p.linked?t('주문 연결','Linked'):t('주문 미연결','No matching order')} · {numbers(p.lines)}</li>)}</ul>
    </details>}
    <div className="nx-filters" role="group" aria-label={t('사유별 필터','Filter by reason')}>
     {(['ALL',...reuseChecks,...priorChecks,...notices,...reasons] as const).map(key=>{
      const count=view.items.filter(v=>matchesOrderFilter(v,key)).length;
      return count>0&&<button key={key} data-filter={key} aria-controls="order-rows" aria-pressed={filter===key} onClick={()=>setFilter(key)}>
       {key==='ALL'?t('전체','All'):name(key)} <b>{count}</b>
      </button>;
     })}
    </div>
   </div>
   <div className="nx-bactions">
    <small id="visible-count" role="status">{t('전체 '+s.orders+'건 중 '+rows.length+'건 표시','Orders shown '+rows.length+' / '+s.orders)}</small>
    {!view.sample&&<label><input id="order-names" type="checkbox" checked={reveal} onChange={e=>setReveal(e.target.checked)}/>{t('기기에서 파일명 보기','Show filenames locally')}</label>}
   </div>
   {reveal&&<ol id="order-filenames">{view.names.map((f,i)=><li key={i}><bdi>{f}</bdi></li>)}</ol>}
   <div id="order-rows">{rows.map(r=><details key={r.line} data-row={r.line} data-priority={r.action}>
    <summary>#{r.line} &nbsp; {networks.find(n=>n.id===r.chain)?.name} · {r.asset} <strong>{name(r.action)}</strong>
     {reuseChecks.some(k=>r.reuseLines[k].length>0)&&<strong className="prior-attention">{reuseChecks.filter(k=>r.reuseLines[k].length).map(name).join(' · ')}</strong>}
     {priorChecks.some(k=>r.priorLines[k].length>0)&&<strong className="prior-attention">{priorChecks.filter(k=>r.priorLines[k].length).map(name).join(' · ')}</strong>}
     {r.notices.length>0&&<strong className="nx-hint">{r.notices.map(name).join(' · ')}</strong>}
    </summary>
    <p className="nx-hint">{r.flags.map(name).join(' · ')}</p>
    {r.files.length>0&&<small>{t('대응 파일','Files')} &nbsp; {numbers(r.files)}</small>}
    {r.other.length>0&&<small>{t('같은 전송을 쓴 다른 행','Other rows using this transfer')} &nbsp; {numbers(r.other)}</small>}
    {reuseChecks.map(k=>r.reuseLines[k].length>0&&<small key={k} data-reuse={k}>{name(k)} · CHECK {numbers(r.reuseLines[k])}</small>)}
    {!!r.other.length&&<p>{reuseChecks.some(k=>r.reuseLines[k].length)?
     t('같은 전송을 가리키는 주문끼리 지시가 다릅니다. 자산이 다르면 금액을 비교하지 않습니다. 원주문을 각각 확인하세요.','Orders disagree on the same event. Amounts are compared only within one asset. Check each original instruction.'):
     t('주문 값이 같아도 같은 전송을 두 번 반영하지 마세요.','Even if orders agree, do not credit the same transfer twice.')}</p>}
    {r.priorExactLines.length>0&&<small>{t('같은 전송의 처리 이력 행','Prior rows for this transfer')} &nbsp; {numbers(r.priorExactLines)}</small>}
    {priorChecks.map(k=>r.priorLines[k].length>0&&<small key={k} data-prior={k}>{name(k)} · CSV {numbers(r.priorLines[k])}</small>)}
    {r.priorLines.PRIOR_ASSET.length>0&&<p>{t('자산이 다른 이력은 금액 비교에서 제외했습니다.','Different assets were excluded from amount comparisons.')}</p>}
    {r.priorRelatedLines.length>0&&<small>{t('같은 거래의 다른 순번을 쓴 이력 행','Prior rows at other positions')} &nbsp; {numbers(r.priorRelatedLines)}</small>}
    {r.siblings.length>0&&<small>{t('같은 거래의 다른 순번을 쓴 주문 행','Order rows at other positions')} &nbsp; {numbers(r.siblings)}</small>}
    {r.related.length>0&&<small>{t('같은 거래에서 순번이 다른 파일','Files at other positions in this transaction')} &nbsp; {numbers(r.related)}</small>}
    {r.notices.some(n=>n==='PRIOR_POSITION'||n==='OTHER_POSITION')&&<p>{t('한 거래에 여러 전송이 있을 수 있습니다. 순번별 수취 주소와 금액을 대조하고 각 주문의 처리 이력을 확인하세요.','One transaction can contain several transfers. Check the recipient, amount and credit history for each position separately.')}</p>}
    <p>{r.notices.includes('BLOCK_MISMATCH')?t('블록 번호·해시·시각 중 일치하지 않는 값이 있습니다. 보류하고 이 거래의 모든 파일을 다시 조회하세요.','Block height, hash or time differs. Hold and recheck all files for this transaction live.'):
     r.action==='REVIEW'?t('일치 후보입니다. 별도로 실시간 재조회하고 지급 원장을 확인하세요.','Candidate only. Recheck live and inspect the original credit ledger.'):
     risk.includes(r.action)?t('처리를 보류하고 관련 행과 과거 원장을 함께 확인하세요.','Hold for review. Check all related rows and prior credits.'):
     t('원주문과 이벤트 순번을 따로 확인하고 원본을 보존하세요.','Keep the originals and check the order and event position independently.')}</p>
    {r.flags.some(f=>excluded.includes(f))&&<p className="nx-hint">{t('일반 고객 전송에서 제외하세요.','Exclude from customer transfers.')}</p>}
   </details>)}</div>
   <p className="nx-limit">{t('대조한 이력 '+s.priorRows+'건 · 서로 다른 전송 '+s.priorDistinct+'건','Prior rows '+s.priorRows+' · Distinct prior events '+s.priorDistinct)}</p>
   {!!view.unpaired.length&&<div id="orders-unpaired">
    {!!view.priorOnly.length&&<p id="prior-only">{t('주문 없이 이력에만 연결된 파일','Files linked only to prior rows')} · {numbers(view.priorOnly)}</p>}
    {!!view.unlinked.length&&<p id="unlinked-files">{t('주문과 이력 모두에 연결되지 않은 파일','Files with neither order nor prior row')} · {numbers(view.unlinked)}</p>}
   </div>}
   <div className="nx-bactions"><a id="save-orders" download="NEXTON_Counts.json" ref={a=>bindPaperFile(a,JSON.stringify({...s,example:view.sample},null,2))}>{t('전체 건수만 저장','Save counts for all orders')}</a></div>
   <small>{t('필터와 무관하게 주문별 첫 사유를 집계합니다. 추가 확인 건수는 별도이며 서로 겹칠 수 있습니다. 파일명·주소·금액·해시는 저장하지 않습니다.','Counts use one primary reason per order across all rows. Additional checks are counted separately and may overlap. The export omits filenames, addresses, amounts and hashes.')}</small>
  </section>}
  <div className="nx-bactions">
   <a href={'/review'+(ko?'?lang=ko':'')}>{t('원주문 개별 대조','Compare a single order')} →</a>
   <a href={'/batch'+(ko?'?lang=ko':'')}>{t('파일 중복 확인','Check duplicate files')} →</a>
  </div>
 </main>
}

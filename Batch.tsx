import {useRef,useState} from 'react';
import {BatchError,exampleBatch,readBatch,type Row} from './src/lib/v2/batch';
import {bindPaperFile} from './src/lib/v2/paper-file';
import {networks} from './src/lib/v2/receipt-check';
type Model=ReturnType<typeof exampleBatch> & {sample:boolean; names:string[]};
export default function Batch({ko}:{ko:boolean}){
 const t=(k:string,e:string)=>ko?k:e;
 const [view,setView]=useState<Model|null>(null);
 const [error,setError]=useState('');
 const [names,setNames]=useState(false);
 const [focus,setFocus]=useState(false);
 const [loading,setLoading]=useState(false);
 const serial=useRef(0);
 const input=useRef<HTMLInputElement>(null);
 const clear=()=>{
  ++serial.current;
  setView(null);setFocus(false);setNames(false);setError('');setLoading(false);
  if(input.current)input.current.value='';
 };
 async function select(files:File[]){
   clear();const key=serial.current;
   setLoading(true);
   try{
    const result=await readBatch(files,()=>serial.current===key);
    if(result&&key===serial.current)setView({...result,sample:false,names:files.map(f=>f.name)});
   }catch(e){
    if(serial.current!==key)return;
    const n=e instanceof BatchError?e.position:0;
    setError(n?t('파일 '+n+'을 읽지 못했습니다. NEXTON v1 전송 기록인지 확인하고 전체 파일을 다시 선택하세요.','File '+n+' failed validation. Check that it is a NEXTON v1 transfer record and select the entire set again.'):t('JSON 파일을 2~50개 선택하세요.','Select 2 to 50 JSON files.'));
   }finally{if(key===serial.current)setLoading(false)}
 }
 const s=view?.summary;
 const cards=s?[[t('선택한 파일','Files'),s.files],[t('반복된 전송 키','Repeated keys'),s.repeatedEventKeys],[t('내용 충돌 파일','Conflicting files'),s.conflictingFiles],[t('집계 제외 파일','Excluded files'),s.excludedFiles]]:[];
 const related=(arr:number[])=>arr.map(x=>'#'+x).join(', ');
 const flagged=(r:Row)=>r.conflict.length+r.multi.length+r.repeat.length>0;
 const rows=view?.rows.filter(r=>!focus||flagged(r));
 return <main className="nx-home nx-batch">
  <div className="nx-kicker">NEXTON &nbsp; / &nbsp; {t('로컬 파일 대조','Local file comparison')}</div>
  <h1>{t('같은 전송이 두 번 들어왔나요?','Was the same transfer submitted twice?')}</h1>
  <p>{t('선택한 파일에서 체인, 거래 해시, 이벤트 순번을 대조합니다. 전송이 반복되면 원주문과 지급 원장을 함께 확인하세요.','Compare network, transaction hash and event position across files. Check repeated events against the original orders and credit ledger.')}</p>
  <section className="nx-pick">
    <b>{t('NEXTON 전송 기록 2~50개','2–50 NEXTON transfer records')}</b>
    <div className="nx-small">{t('v1 JSON · 파일당 최대 16 KiB · 외부 전송과 자동 저장 없음','v1 JSON · 16 KiB per file · No uploads or automatic storage')}</div>
    <input ref={input} hidden multiple type="file" id="batch-file" accept=".json,application/json" onChange={ev=>{const f=Array.from(ev.currentTarget.files??[]);if(f.length)void select(f)}}/>
    <div className="nx-bactions">
     <button id="pick-batch" className="prime" onClick={()=>{clear();input.current?.click()}}>{t('파일 선택','Choose files')}</button>
     <button id="demo-batch" onClick={()=>{clear();setView({...exampleBatch(),sample:true,names:[]})}}>{t('공개 예시 5개로 체험','Try 5 public examples')}</button>
     <button id="clear-batch" disabled={!view&&!loading&&!error} onClick={clear}>{t('비우기','Clear')}</button>
    </div>
  </section>
  <div role="status" aria-live="polite" id="batch-status">{loading?t('검사 중…','Checking…'):error||(
  s?(view?.sample?t('예시입니다. 같은 Base 전송을 두 번 넣었습니다. 모든 예시를 실사용에서 제외합니다.','Example only. The same Base transfer appears twice. All examples are excluded from usage metrics.'):
  s.conflictingFiles?t('내용 충돌이 있습니다. 해당 파일을 개별적으로 다시 조회하세요.','Conflicting records. Recheck each affected file separately.'):
  s.repeatedEventKeys?t('반복된 전송이 있습니다. 이미 반영한 건인지 확인하세요.','Repeated transfers found. Check whether you already credited them.'):
  s.multiEventFiles?t('한 거래에 여러 전송이 있습니다. 순번마다 확인하세요.','Multiple events in a transaction. Inspect each position.'):
  t('선택한 파일에서 중복을 찾지 못했습니다.','No duplicate keys in this selection.')):'')}</div>
  {view&&s&&<section id="batch-results">
    <div className="nx-stats">{cards.map(([a,b],i)=><div key={i}><small>{a}</small><b>{b}</b></div>)}</div>
    <div className="nx-bactions">
     <label><input id="flagged" type="checkbox" checked={focus} onChange={e=>setFocus(e.target.checked)}/>{t('대조가 필요한 파일만','Show related files only')}</label>
     {!view.sample&&<label><input id="names" type="checkbox" checked={names} onChange={e=>setNames(e.target.checked)}/>{t('파일명 표시','Show filenames')}</label>}
    </div>
    {!rows?.length&&<p>{t('관련 파일이 없습니다.','No related files.')}</p>}
    {rows?.map(r=><article key={r.position} className="nx-entry">
     <div><b>#{r.position} &nbsp; {networks.find(n=>n.id===r.chainId)?.name}</b>
      <small>{r.asset} · {r.index==='native'?t('기본 자산','Native'):t('로그 ','Log ')+r.index}</small>
      {names&&<small><bdi>{view.names[r.position-1]}</bdi></small>}
     </div>
     <div>
      {r.conflict.length>0&&<strong>{t('내용 충돌','Conflicting data')} · {related(r.conflict)}</strong>}
      {r.repeat.length>0&&<strong>{t('같은 전송 키','Repeated event key')} · {related(r.repeat)}</strong>}
      {r.multi.length>0&&<span>{t('다른 이벤트 순번','Different event positions')} · {related(r.multi)}</span>}
      {!flagged(r)&&<span>{t('다른 파일과 겹치지 않음','No related files')}</span>}
      <small>{[r.testnet?t('테스트넷','Testnet'):'',r.example?t('공개 예시','Example'):'',r.kind==='ISSUANCE'?t('토큰 발행','Issuance'):r.kind==='LOCKUP_OUTFLOW'?t('지정 락업 출고','Lockup outflow'):'',r.source==='OFFLINE_REPLAY'?t('오프라인 재생','Offline replay'):t('파일 출처 미확인','Unverified file')].filter(Boolean).join(' · ')}</small>
     </div>
    </article>)}
    <div className="nx-bactions"><a id="save-batch" download="nexton-local-counts.json" ref={a=>bindPaperFile(a,JSON.stringify({...s,exampleRun:view.sample},null,2))}>{t('식별자 없는 전체 집계 저장','Save counts for all files')}</a></div>
  </section>}
  <details><summary>{t('무엇을 확인할 수 있나요?','How to read the results')}</summary>
  <p>{t('같은 전송 키가 세 파일에서 발견되면 반복 키 1개입니다. 한 거래의 여러 순번은 다른 전송일 수 있습니다. 블록이 바뀌거나 같은 키에 수량 등 다른 내용이 나타나면 충돌로 표시합니다.','A key in three files counts as one repeated key. Different positions can be separate transfers. A block change for the same transaction or different details for one key flag a conflict.')}</p>
  <p>{t('공개 예시, 재생 기록, 테스트넷, 발행 및 지정 락업 출고는 집계 제외에 포함합니다. 나머지 파일도 출처가 확인되지 않았습니다.','Examples, replays, testnets, issuance and designated lockup outflows are marked excluded. Other records are also unverified.')}</p></details>
  <p className="nx-limit">{t('선택한 파일만 비교했습니다. 체인 상태, 과거 지급, 거래 확정과 실사용 여부는 확인하지 않습니다.','This page checks selected files only. It cannot verify chain state, prior credits, finality or customer activity.')}</p>
  <div className="nx-bactions"><a href={'/review'+(ko?'?lang=ko':'')}>{t('원주문 대조','Compare an order')} →</a><a href={'/recheck'+(ko?'?lang=ko':'')}>{t('영수증 개별 재조회','Recheck a single record')} →</a></div>
 </main>
}
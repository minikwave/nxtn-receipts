import {useRef,useState} from 'react';
import {maxBytes,readTransfer,verifyTransfer} from './src/lib/v2/recheck';
import {networks} from './src/lib/v2/receipt-check';
import {bindPaperFile} from './src/lib/v2/paper-file';
import {OrderForm,reason} from './OrderForm';
import {guide,exclusions,type Field} from './src/lib/v2/review-guide';
import {emptyOrder,verifyOrder} from './src/lib/v2/order-review';
type FileCase={raw:string;pending:ReturnType<typeof readTransfer>};
type Verified=Awaited<ReturnType<typeof verifyTransfer>>;

export default function Recheck({ko,review=false}:{ko:boolean;review?:boolean}){
  const tr=(k:string,e:string)=>ko?k:e;
  const [order,setOrder]=useState(emptyOrder);
  const [item,setItem]=useState<FileCase|null>(null);
  const [fresh,setFresh]=useState<Verified|null>(null);
  const [msg,setMsg]=useState('');
  const [busy,setBusy]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const serial=useRef(0);
  const request=useRef<AbortController|null>(null);
  function invalidate(){serial.current++;request.current?.abort();request.current=null}
  function resetAll(){
    setOrder(emptyOrder());clear();
  }
  function clear(){
    invalidate();setItem(null);setMsg('');setFresh(null);setBusy(false);
    if(file.current)file.current.value='';
  }
  async function open(f:File){
    clear();
    const ticket=serial.current;
    try{
      if(!f.size||f.size>maxBytes)throw Error();
      const raw=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
      if(ticket!==serial.current)return;
      setItem({raw,pending:readTransfer(raw)});
    }catch{
      if(ticket===serial.current)setMsg(tr('지원하는 전송 기록이 아닙니다. NEXTON에서 저장한 16KiB 이하의 전송 JSON을 선택하세요.','Choose an unmodified NEXTON transfer JSON up to 16 KiB. Swap files are unsupported.'));
    }
  }
  async function verify(){
    if(!item||busy||(review&&!state.canCompare))return;
    setFresh(null);setMsg('');setBusy(true);
    invalidate();
    const ticket=serial.current;
    const run=new AbortController();request.current=run;
    try{
      const result=await (review?verifyOrder(item.raw,order,run.signal):verifyTransfer(item.raw,run.signal));
      if(ticket===serial.current)setFresh(result);
    }catch(e){
      if(ticket!==serial.current)return;
      const code=e instanceof Error?e.message:'';
      setMsg(code==='RPC'?tr('두 곳에서 응답을 받지 못했습니다. 잠시 후 다시 확인하세요.','Could not reach both sources. Retry in a moment.'):
        code==='DISAGREEMENT'?tr('두 조회 결과가 다릅니다. 처리를 보류하세요.','Sources disagree. Leave the case open.'):
        tr('파일과 공개 기록이 일치하지 않습니다. 원래 거래와 주문을 다시 확인하세요.','The file could not be corroborated. Review the original transaction and order.'));
    }finally{if(ticket===serial.current){request.current=null;setBusy(false)}}
  }
  const r=item?.pending.record,net=networks.find(n=>n.id===r?.chainId);
  const state=guide(order,r);
  const issue=review?state.issue:null;
  const locked=review&&!!state.input;
  const notes:Record<ReturnType<typeof exclusions>[number],string>={
   TESTNET:tr('테스트넷','Testnet'),PUBLIC:tr('공개 예시','Public example'),
   ISSUANCE:tr('토큰 발행','Issuance'),LOCKUP_OUTFLOW:tr('지정 락업 출고','Lockup outflow')
  };
  const flags=(record:Parameters<typeof exclusions>[0])=>exclusions(record).map(k=>notes[k]);
  const goToInput=()=>{if(state.target)document.getElementById('order-'+state.target)?.focus()};
  const visible=!!r&&(!review||state.canCompare);
  return <main className="nx-home nx-recheck">
   <div className="nx-kicker">Receipts &nbsp; / &nbsp; {tr('두 번째 검토','Second review')}</div>
   {review?<><h1>{tr('원주문과 전송 기록 대조','Compare an order with a transfer')}</h1>
   <p>{tr('두 자료를 기기에서 대조한 뒤 두 조회처에서 전송 사실을 확인합니다.','Compare two records locally, then check the transfer with both network sources.')}</p>
   <OrderForm ko={ko} value={order} loaded={!!r} input={state.input} mismatch={!locked&&r&&state.target?issue as Field:null} change={v=>{invalidate();if(!item&&file.current)file.current.value='';setFresh(null);setBusy(false);setMsg('');setOrder(v)}}/>
   <h2>{tr('2. 전달받은 기록 선택','2. Open the reviewer’s file')}</h2>
   <small>{tr('주문 정보를 먼저 입력하세요. 일치할 때만 파일 내용이 표시됩니다.','Complete the order first. File values stay hidden on a mismatch.')}</small>
   <small>{tr('다른 주문을 확인할 때는 먼저 전체 초기화를 누르세요.','Use Clear all before switching to a different order.')}</small>
   </>:<><h1>{tr('전달받은 기록을 확인하세요','Recheck a transfer record')}</h1>
   <p>{tr('담당자가 저장한 JSON을 열고 해당 거래가 두 조회처에서 일치하는지 다시 확인하세요.','Open the JSON from the first reviewer. Then check the same event against both network sources.')}</p>
   <a className="nx-handoff-inline" href={'/review'+(ko?'?lang=ko':'')}>{tr('원주문과 함께 대조하기','Compare against an independent order')} →</a></>}
   <div className="nx-drop">
     <label className="nx-choice">{tr('전송 JSON 선택','Choose transfer JSON')}<input id="open-file" ref={file} type="file" accept="application/json,.json" disabled={busy||locked} onChange={e=>{const f=e.currentTarget.files?.[0];if(f&&!locked)void open(f)}}/></label>
     {locked&&!item&&<button type="button" className="nx-reset" id="next-input" onClick={goToInput}>{tr('입력할 항목으로 이동','Go to required field')}</button>}
     {(review||item||msg)&&<button className="nx-reset" id="reset-file" onClick={resetAll}>{review?tr('전체 초기화','Clear all'):tr('지우기','Clear')}</button>}
     <small>{tr('파일은 이 기기에서만 읽습니다. 전송 기록 1개, 최대 16KiB.','The file stays on this device. One transfer record, up to 16 KiB.')}</small>
   </div>
   {r&&net&&<section className="nx-case">
     {visible?<><div className="nx-row"><span>{net.name} · {r.mode}</span><b>{r.asset}</b></div>
     <h2>{r.quantity} {r.asset}</h2>
     <strong>{r.kind==='ISSUANCE'?tr('발행 기록 · 입금 제외','Issuance · Exclude from payments'):r.kind==='LOCKUP_OUTFLOW'?tr('락업 출고 · 입금 제외','Lockup outflow · Exclude from payments'):tr('전송 기록','Transfer event')}</strong>
     {r.publicReference&&<p>{tr('공개 예시 거래입니다. 고객 실적으로 집계하지 마세요.','Public example. Exclude from customer metrics.')}</p>}
     <dl>{[[tr('수취 주소','Recipient'),r.recipient],[tr('거래 해시','Transaction'),r.hash],[tr('블록 / 로그','Block / event'),r.block+' / '+r.index],
      [tr('파일 내 출처','File label'),r.sourceMode]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
     </>:<div className="nx-hold" id="file-withheld">
       <b>{tr('대조 보류','Review on hold')}</b>
       <p>{tr('원주문과 별도로 받은 거래 정보를 확인하세요. 파일에 맞춰 주문 내용을 바꾸지 마세요.','Check the original order and separately provided transaction details. Keep the file as independent evidence.')}</p>
     </div>}
     {review&&!fresh&&!busy&&!msg&&<div className="nx-compare-note" id="comparison" role="status" data-code={issue??'LOCAL_ONLY'}>{issue?reason(issue,ko):tr('입력값과 파일이 일치합니다. 아직 실시간 확인 전입니다.','The order fields and file agree. Network verification is pending.')}</div>}
     {issue&&state.target&&<button id="fix-field" type="button" className="nx-reset" onClick={goToInput}>{tr('입력란으로 이동','Review this field')}</button>}
     {visible&&<small>{tr('확인을 눌러야 두 공개 RPC에 거래 해시와 접속 정보가 전달됩니다.','Checking sends the hash and connection metadata to both RPCs.')}<br/>{net.urls.join(' / ')}</small>}
     <button id="verify-file" disabled={busy||!!issue} onClick={verify}>{issue?tr('조회 보류','Lookup on hold'):busy?tr('조회 중…','Checking…'):tr('두 곳에서 다시 확인','Recheck both sources')}</button>
   </section>}
   <div role="status" aria-live="polite" id="recheck-status">
    {msg?<p className="nx-alert">{msg}</p>:fresh&&net?<section className="nx-verified">
     {flags(fresh).length>0&&<div className="nx-exclusion" id="excluded-scope">{flags(fresh).join(' · ')}<br/>{tr('일반 고객 입금과 실사용 집계에서 제외합니다.','Exclude from ordinary deposits and customer usage counts.')}</div>}
     <h2>{review?fresh.mode==='TESTNET'?tr('테스트넷 대조 완료 · 실거래 제외','Testnet check complete · Test only'):fresh.publicReference?tr('공개 예시 대조 완료 · 실적 제외','Public example checked · Practice only'):tr('입력한 조건과 전송 이벤트 일치','Transfer matches the supplied details'):tr('두 조회처의 전송 기록이 일치합니다','Transfer records agree across both sources')}</h2>
     <p>{fresh.observedUTC.slice(0,19).replace('T',' ')} UTC · {fresh.mode} · {fresh.kind}</p>
     {review&&<p>{tr('저장하는 파일에는 공개 전송 기록만 담깁니다. 주문 귀속, 중복 처리, 최종성, 정산은 별도 확인이 필요합니다.','The download contains the network observation only. Check attribution, duplicates, finality and settlement separately.')}</p>}
     <a ref={link=>bindPaperFile(link,JSON.stringify(fresh,null,2))} download={'nexton-LIVE_PAIR-'+fresh.chainId+'-'+fresh.hash.slice(2,12)+'-'+fresh.index+'.json'}>{tr('새 대조 기록 저장','Download fresh record')}</a>
     <a href={'https://'+net.explorer+'/tx/'+fresh.hash} target="_blank" rel="noreferrer">{tr('탐색기 열기','Open explorer')} ↗</a></section>:item&&!busy&&!issue?<p>{tr('파일을 읽었습니다. 아직 체인 기록과 대조하지 않았습니다.','File loaded. Awaiting a fresh network check.')}</p>:null}
   </div>
   {!review&&<p className="nx-limit">{tr('원 주문의 주소와 금액은 별도로 확인하세요. 파일 작성자, 주문 귀속, 최종 확정과 정산 여부는 판정하지 않습니다.','Compare the address and amount with the original order separately. The check cannot establish file authorship, order attribution, finality or settlement.')}</p>}
   <div className="nx-handoff"><a href={'/batch'+(ko?'?lang=ko':'')}>{tr('여러 기록에서 중복 전송 찾기','Check several records for duplicates')} →</a></div>
   <a href={ko?'/?lang=ko':'/'}>← {tr('네트워크 선택','Choose a network')}</a>
  </main>;
}

import {useRef,useState} from 'react';
import {maxBytes,readTransfer,verifyTransfer} from './src/lib/v2/recheck';
import {networks} from './src/lib/v2/receipt-check';
import {bindPaperFile} from './src/lib/v2/paper-file';
type FileCase={raw:string;pending:ReturnType<typeof readTransfer>};
type Verified=Awaited<ReturnType<typeof verifyTransfer>>;

export default function Recheck({ko}:{ko:boolean}){
  const tr=(k:string,e:string)=>ko?k:e;
  const [item,setItem]=useState<FileCase|null>(null);
  const [fresh,setFresh]=useState<Verified|null>(null);
  const [msg,setMsg]=useState('');
  const [busy,setBusy]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const serial=useRef(0);
  function clear(){
    serial.current++;setItem(null);setMsg('');setFresh(null);setBusy(false);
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
    if(!item||busy)return;
    setFresh(null);setMsg('');setBusy(true);
    const ticket=++serial.current;
    try{
      const result=await verifyTransfer(item.raw);
      if(ticket===serial.current)setFresh(result);
    }catch(e){
      if(ticket!==serial.current)return;
      const code=e instanceof Error?e.message:'';
      setMsg(code==='RPC'?tr('두 곳에서 응답을 받지 못했습니다. 잠시 후 다시 확인하세요.','Could not reach both sources. Retry in a moment.'):
        code==='DISAGREEMENT'?tr('두 조회 결과가 다릅니다. 처리를 보류하세요.','Sources disagree. Leave the case open.'):
        tr('파일과 공개 기록이 일치하지 않습니다. 원래 거래와 주문을 다시 확인하세요.','The file could not be corroborated. Review the original transaction and order.'));
    }finally{if(ticket===serial.current)setBusy(false)}
  }
  const r=item?.pending.record,net=networks.find(n=>n.id===r?.chainId);
  return <main className="nx-home nx-recheck">
   <div className="nx-kicker">NEXTON &nbsp; / &nbsp; {tr('두 번째 검토','Second review')}</div>
   <h1>{tr('전달받은 기록을 확인하세요','Recheck a transfer record')}</h1>
   <p>{tr('담당자가 저장한 JSON을 열고 해당 거래가 두 조회처에서 일치하는지 다시 확인하세요.','Open the JSON from the first reviewer. Then check the same event against both network sources.')}</p>
   <div className="nx-drop">
     <label className="nx-choice">{tr('전송 JSON 선택','Choose transfer JSON')}<input id="open-file" ref={file} type="file" accept="application/json,.json" disabled={busy} onChange={e=>{const f=e.currentTarget.files?.[0];if(f)void open(f)}}/></label>
     {(item||msg)&&<button className="nx-reset" id="reset-file" onClick={clear}>{tr('지우기','Clear')}</button>}
     <small>{tr('파일은 이 기기에서만 읽습니다. 전송 기록 1개, 최대 16KiB.','The file stays on this device. One transfer record, up to 16 KiB.')}</small>
   </div>
   {r&&net&&<section className="nx-case">
     <div className="nx-row"><span>{net.name} · {r.mode}</span><b>{r.asset}</b></div>
     <h2>{r.quantity} {r.asset}</h2>
     <strong>{r.kind==='ISSUANCE'?tr('발행 기록 · 입금 제외','Issuance · Exclude from payments'):r.kind==='LOCKUP_OUTFLOW'?tr('락업 출고 · 입금 제외','Lockup outflow · Exclude from payments'):tr('전송 기록','Transfer event')}</strong>
     {r.publicReference&&<p>{tr('공개 예시 거래입니다. 고객 실적으로 집계하지 마세요.','Public example. Exclude from customer metrics.')}</p>}
     <dl>{[[tr('수취 주소','Recipient'),r.recipient],[tr('거래 해시','Transaction'),r.hash],[tr('블록 / 로그','Block / event'),r.block+' / '+r.index],
      [tr('파일 내 출처','File label'),r.sourceMode]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
     <small>{tr('확인을 눌러야 두 공개 RPC에 거래 해시와 접속 정보가 전달됩니다.','Checking sends the hash and connection metadata to both RPCs.')}<br/>{net.urls.join(' / ')}</small>
     <button id="verify-file" disabled={busy} onClick={verify}>{busy?tr('조회 중…','Checking…'):tr('두 곳에서 다시 확인','Recheck both sources')}</button>
   </section>}
   <div role="status" aria-live="polite" id="recheck-status">
    {msg?<p className="nx-alert">{msg}</p>:fresh&&net?<section className="nx-verified">
     <h2>{tr('두 곳의 거래 기록과 일치합니다','Event confirmed by both sources')}</h2>
     <p>{fresh.observedUTC.slice(0,19).replace('T',' ')} UTC · {fresh.mode} · {fresh.kind}</p>
     <a ref={link=>bindPaperFile(link,JSON.stringify(fresh,null,2))} download={'nexton-LIVE_PAIR-'+fresh.chainId+'-'+fresh.hash.slice(2,12)+'-'+fresh.index+'.json'}>{tr('새 대조 기록 저장','Download fresh record')}</a>
     <a href={'https://'+net.explorer+'/tx/'+fresh.hash} target="_blank" rel="noreferrer">{tr('탐색기 열기','Open explorer')} ↗</a></section>:item&&!busy?<p>{tr('파일을 읽었습니다. 아직 체인 기록과 대조하지 않았습니다.','File loaded. Awaiting a fresh network check.')}</p>:null}
   </div>
   <p className="nx-limit">{tr('원 주문의 주소와 금액은 별도로 확인하세요. 파일 작성자, 주문 귀속, 최종 확정과 정산 여부는 판정하지 않습니다.','Compare the address and amount with the original order separately. The check cannot establish file authorship, order attribution, finality or settlement.')}</p>
   <a href={ko?'/?lang=ko':'/'}>← {tr('네트워크 선택','Choose a network')}</a>
  </main>;
}

'use client';

import {useState} from 'react';
import type {FormEvent} from 'react';
import {networks,check,assetContract,arbWPCI} from '@/lib/v2/receipt-check';
import {bindPaperFile} from '@/lib/v2/paper-file';


import SwapReview from './SwapReview';
import ui from './check.module.css';

import {references,landingOrder,replayExample,isPublicReference} from '@/lib/v2/receipt-examples';
const baseExample=references.find(x=>x.chain===84532)!;
const errors:Record<string,[string,string]>={
  EXAMPLE_ONLY:['저장한 예시와 해시 또는 로그 순번이 다릅니다. 예시를 다시 불러오거나 실시간으로 대조하세요.','This hash or event index differs from the saved example. Restore it or use live lookup.'],
  DISAGREEMENT:['두 조회처의 결과가 다릅니다. 입금 처리를 보류하세요.','The two sources disagree. Keep this case open.'],
  HASH:['공개 거래 해시를 입력하세요.','Enter a public transaction hash.'],
  RECIPIENT:['0이 아닌 수취 주소를 확인하세요.','Check the nonzero recipient address.'],
  QUANTITY:['수량과 소수 자릿수를 확인하세요.','Check the positive amount and decimal places.'],
  INDEX:['로그 순번을 0 이상의 정수로 입력하세요.','Enter a nonnegative integer log index.'],
  AMBIGUOUS:['조건이 같은 전송이 여러 개입니다. 탐색기의 로그 순번을 추가하세요.','Multiple transfers match. Add the explorer log index.'],
  FAILED:['실패한 거래입니다.','The transaction reverted.'],
  NO_MATCH:['수취 주소와 수량이 일치하는 전송을 찾지 못했습니다. 자산과 로그 순번도 확인하세요.','No matching transfer. Check the asset, recipient, quantity and log index.'],
  RPC:['두 조회 결과를 확보하지 못했습니다. 네트워크, 거래 상태와 브라우저 연결을 확인하세요.','Two responses required. Check the network, transaction status and browser connection.'],
  UNSUPPORTED:['네이티브 자산은 일반 송금만 대조할 수 있습니다.','Only simple native transfers are supported.'],
};
type Report=Awaited<ReturnType<typeof check>> & {sourceMode:'OFFLINE_REPLAY'|'LIVE_PAIR'};

export default function ReceiptCheck({ko,pay,portable=false,network,standalone=false}:{ko:boolean;pay?:never;portable?:boolean;network?:string;standalone?:boolean}){
  const initial=landingOrder(network);

  const [example,setExample]=useState(initial??baseExample);
  const [swap,setSwap]=useState(false);
  const [chain,setChain]=useState(initial?.chain??56);
  const net=networks.find(n=>n.id===chain)!;
  const [asset,setAsset]=useState(initial?.asset??net.native);
  const [result,setResult]=useState<Report|null>(()=>initial?replayExample(initial):null);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [exampleId,setExampleId]=useState(initial?1:0);
  const demo=exampleId>0 && chain===example.chain && asset===example.asset;
  const tr=(kr:string,en:string)=>ko?kr:en;
  function reset(){setResult(null);setMessage('')}
  function loadExample(order:typeof baseExample,wrong=false){
    reset(); setChain(order.chain);setAsset(order.asset);setExample(order);setExampleId(n=>n+1);
    setChangedAmount(wrong);
    try{setResult(replayExample(wrong?{...order,quantity:'9876543'}:order))}
    catch(e){setMessage((errors[e instanceof Error?e.message:'']??errors.EXAMPLE_ONLY)[ko?0:1])}
  }
  const [changedAmount,setChangedAmount]=useState(false);
  function clearForm(){
    reset();setChangedAmount(false);setExampleId(0);setFormKey(n=>n+1);
  }
  const [formKey,setFormKey]=useState(0);
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const form=new FormData(e.currentTarget);
    const val=(name:string)=>String(form.get(name)??'');
    reset();setBusy(true);
    try{
      const order={chain,asset,hash:val('hash'),quantity:val('quantity'),recipient:val('recipient'),index:val('index')};
      if(demo&&(e.nativeEvent as SubmitEvent).submitter?.id!=='live-check')setResult(replayExample(order));
      else setResult({...await check(order),sourceMode:'LIVE_PAIR'});
    }catch(err){
      const label=err instanceof Error?errors[err.message]:null;
      setMessage(label?.[ko?0:1]??tr('체인과 원문 기록의 일치를 확인할 수 없습니다.','Could not corroborate the transaction and block records.'));
     }finally{
      setBusy(false);
      requestAnimationFrame(()=>document.getElementById('receipt-result')?.scrollIntoView({block:'nearest'}));
    }
  }
  if(swap)return <SwapReview ko={ko} back={()=>{reset();setExampleId(0);setSwap(false)}}/>;
  return <main className={ui.page} lang={ko?'ko':'en'}>
    <div className={ui.shell}>
      <header className={ui.links}><a href={ko?'/?lang=ko':'/'}>← {tr('네트워크 선택','All networks')}</a><b>Receipts / EVM</b></header>
      <p className={ui.eyebrow}>{tr('읽기 전용 · NXTN 보유 불필요','Read only · No NXTN required')}</p>
      <h1>{net.name} · {tr('전송 확인','Transfer check')}</h1>
      <p>{tr('기존 거래와 예상 수취 내역을 비교합니다. 지갑을 연결하거나 새로 송금할 필요가 없습니다.','Compare an existing transaction to the expected recipient and amount. No wallet connection or new transfer needed.')}</p>
      <div className={ui.links}><a className="nx-handoff-inline" href={ko?'/recheck?lang=ko':'/recheck'}>{tr('전송 JSON 다시 확인','Recheck a transfer JSON')} →</a>
        <button id="swap" disabled={busy} onClick={()=>setSwap(true)}>{tr('Arbitrum에서 WPCI 교환 내역 확인하기','Check a WPCI swap on Arbitrum')} →</button></div>
      <form onSubmit={submit} onChange={e=>{if((e.target as HTMLElement).id!=='reference')reset()}} autoComplete="off">
        <fieldset disabled={busy}>
          <div className={ui.examples}>
            <label>{tr('저장된 공개 거래로 먼저 확인하기','Try a saved public transaction')}
              <select id="reference" value={demo?String(references.indexOf(example)):''}
                onChange={e=>{const v=e.target.value;if(!v)clearForm();else loadExample(references[Number(v)])}}>
                <option value="">{tr('내 거래 직접 입력','Enter my own transaction')}</option>
                {references.map((o,i)=><option key={o.hash} value={String(i)}>
                  {o.chain===56?'BSC':networks.find(n=>n.id===o.chain)!.name} · {o.asset}
                  {o.asset==='NXTN'?tr(' · 발행',' · Issuance'):o.asset==='WPCI'?tr(' · 잠금 출고',' · Lockup outflow'):''}
                </option>)}
              </select>
            </label>
            <div className={ui.links}>
              {demo?<><button id="try-mismatch" type="button" onClick={()=>loadExample(example,true)}>{tr('수량 오류 체험','Try a mismatch')}</button>
                <button type="button" id="restore" onClick={()=>loadExample(example)}>{tr('예시 복원','Restore example')}</button></>:
                <button id="base-example" type="button" onClick={()=>loadExample(baseExample)}>{tr('Base 시험 거래 불러오기','Load a Base test example')}</button>}
              <button id="clear" type="button" onClick={clearForm}>{tr('새로 입력','Clear form')}</button>
            </div>
            <div aria-live="polite" id="verdict">
              {busy?<b>{tr('두 조회처의 응답을 기다리는 중…','Checking both sources…')}</b>:message?<b className={ui.warning}>{message}</b>:result?<b>
                {result.sourceMode==='OFFLINE_REPLAY'?tr('저장된 예시','Saved example'):tr('실시간 대조','Live check')} · {result.mode} · {result.kind==='ISSUANCE'?tr('발행 기록','Issuance'):result.kind==='LOCKUP_OUTFLOW'?tr('잠금 출고','Lockup outflow'):tr('일치','Matched')}
              </b>:<small>{tr('공개 예시 재생 시 외부 요청이 없습니다.','Saved checks work without sending a request.')}</small>}
            </div>
          </div>
          {demo&&<small>{tr('공개 예시입니다. 예시 주소로 보내지 마세요.','Public example. Never send assets to a sample address.')}</small>}
          <div className={ui.pair}>
            <label>{tr('네트워크','Network')}
              <select value={chain} onChange={e=>{const next=networks.find(n=>n.id===Number(e.target.value))!;setExampleId(0);setChain(next.id);setAsset(next.id===56?next.native:next.token?.symbol??next.native)}}>
                {[false,true].map(test=><optgroup key={String(test)} label={test?'Testnet':'Mainnet'}>
                  {networks.filter(n=>n.test===test).map(n=><option key={n.id} value={n.id}>{n.name} · {n.id}</option>)}
                </optgroup>)}
              </select>
            </label>
            <label>{tr('자산','Asset')}
              <select value={asset} onChange={e=>{setExampleId(0);setAsset(e.target.value)}}>
                {net.token&&<option>{net.token.symbol}</option>}{net.id===42161&&<option>{arbWPCI.symbol}</option>}<option>{net.native}</option>
              </select>
            </label>
          </div>
          <div key={chain+'-'+asset+'-'+exampleId+'-'+formKey} className={ui.fields}>
            <small>{net.test?tr('테스트넷 · 시험용 자산','TESTNET · Test assets'):tr('메인넷 · 공개 거래','MAINNET · Public transactions')}<br/>{asset===net.native?tr('일반 송금만 지원','Simple transfers only'):assetContract(net,asset)?.address}</small>
            {asset==='NXTN'&&<small id="nxtn-note">{tr('NXTN 보유는 이용 조건이 아닙니다. 구 NXT 계약 승계나 토큰 전환은 지원하지 않습니다.','No NXTN balance is required. This tool does not migrate NXT contracts or convert tokens.')}</small>}
            <label>{tr('공개 거래 해시','Public transaction hash')}<input name="hash" defaultValue={demo?example.hash:''} required spellCheck={false} placeholder="0x…" maxLength={68}/></label>
            <label>{tr('예상 수취 주소','Expected recipient')}<input name="recipient" defaultValue={demo?example.recipient:''} required spellCheck={false} placeholder="0x…" maxLength={44}/></label>
            <div className={ui.pair}>
              <label>{tr('예상 수량','Expected amount')} · {asset}<input name="quantity" defaultValue={demo?(changedAmount?'9876543':example.quantity):''} required inputMode="decimal" maxLength={98} placeholder="0.00"/></label>
              {asset!==net.native&&<label>{tr('로그 순번 (선택)','Log index (optional)')}<input name="index" defaultValue={demo?example.index:''} inputMode="numeric" maxLength={10} placeholder={tr('10진수','Decimal')}/></label>}
            </div>
          </div>
          <small>{tr('거래 해시와 접속 정보가 아래 두 공개 RPC에 전달됩니다. 수취 주소와 수량은 브라우저에서 대조합니다. 개인 키를 입력하지 마세요.','Both public RPCs receive the hash and connection metadata. The expected address and amount stay in this browser. Never enter a private key.')}<br/>{net.urls.join('  /  ')}</small>
          {demo&&<button className={ui.offline} id="saved-check" type="submit">{tr('저장된 예시로 대조','Check offline')}</button>}
          <button id="live-check" type="submit">{busy?tr('대조 중…','Checking…'):tr('두 곳에서 실시간 대조','Check both sources live')}</button>
        </fieldset>
      </form>
      <div role="status" aria-live="polite" id="receipt-result">
        {message&&<p className={ui.alert}>{message}</p>}
        {result&&<section>
          {isPublicReference(result.chainId,result.hash)&&<small>{tr('공개 예시 거래입니다. 고객 실적으로 집계하지 마세요.','Public example. Exclude from customer metrics.')}</small>}
          <p className={ui.eyebrow}>{result.sourceMode==='LIVE_PAIR'?tr('두 곳에서 실시간 확인','Live · Two sources'):tr('저장 내역 재생','Offline replay')} · {result.mode} · {result.kind}</p>
          <small>{result.observedUTC.slice(0,19).replace('T',' ')} UTC · {result.sources.join(' / ')}</small>
          <h2>{result.kind==='LOCKUP_OUTFLOW'?tr('잠금 계약 출고입니다. 고객 입금에서 제외하세요.','Lockup outflow. Exclude from customer payments.'):result.kind==='ISSUANCE'?tr('발행 기록입니다. 입금에서 제외하세요.','Issuance event. Exclude from payments.'):tr('전송 내역이 일치합니다.','Transfer matches.')}</h2>
          <strong>{result.quantity} {result.asset}</strong>
          <p>{net.name} · {tr('블록','Block')} {result.block} · {result.index==='native'?'Native':'Log '+result.index}<br/>{result.timestamp.slice(0,19).replace('T',' ')} UTC</p>
          <small>{tr('수취 주소','Recipient')}<br/>{result.recipient}</small>
          <p>{tr('실제 주문 귀속, 지갑 소유, 최종 확정과 정산은 별도 확인이 필요합니다.','Order attribution, wallet control, finality and settlement remain unverified.')}</p>
          <div className={ui.links}><a href={'https://'+net.explorer+'/tx/'+result.hash} rel="noreferrer" target="_blank">{tr('탐색기 열기','Open explorer')} ↗</a>
          <a ref={link=>bindPaperFile(link,JSON.stringify({...result,publicReference:isPublicReference(result.chainId,result.hash)},null,2))} download={'nexton-'+result.sourceMode+'-'+result.chainId+'-'+result.hash.slice(2,12)+'-'+result.index+'.json'}>{tr('대조 기록 저장','Download record')}</a></div>
          <small>{tr('저장한 JSON은 다른 담당자가 다시 열어 두 곳에서 검증할 수 있습니다.','A second reviewer can open the saved JSON and repeat the check.')} <a href={ko?'/recheck?lang=ko':'/recheck'}>{tr('기록 열기','Open a record')} →</a></small>
        </section>}
      </div>
    </div>
  </main>
}

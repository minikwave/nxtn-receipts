'use client';

import {useState} from 'react';
import type {FormEvent} from 'react';
import {networks} from '@/lib/v2/receipt-check';
import {checkSwap} from '@/lib/v2/wpci-review';
import {bindPaperFile} from '@/lib/v2/paper-file';
import ui from './check.module.css';

const sources=networks.find(n=>n.id===42161)!.urls;
const example={
  hash:'0x46d26cf8114291369c7744a8ca72025972bc89a55199bb578c4c0ca4904fb1ff',
  recipient:'0x4b11a2229ca5801b3d333fd0fdabefe003e567b9',input:'1600',
};
const labels={
  ADDRESS_MISMATCH:['풀에서 보낸 주소가 다릅니다.','Pool recipient differs.'],
  POOL_ONLY:['풀에서 이동한 수량만 확인했습니다. 최종 수취는 미확인입니다.','Pool movement only. End receipt is unverified.'],
  INPUT_MISMATCH:['실제 투입량과 입력한 기준량이 다릅니다.','Actual input differs from the amount entered.'],
  PARTIAL_INPUT:['주문의 일부만 교환했습니다.','Order partially filled.'],
  DIRECT_OBSERVED:['직접 전송과 투입량을 확인했습니다.','Direct transfer and input observed.'],
};
const messages:Record<string,string[]>={
  REFERENCE:['주문 별칭은 영문, 숫자, 점, 밑줄, 붙임표만 지원합니다.','Use letters, numbers, dots, underscores or hyphens for the alias.'],
  HASH:['거래 해시를 확인하세요.','Check the transaction hash.'],
  RECIPIENT:['수취 주소를 확인하세요.','Check the recipient.'],
  QUANTITY:['양수로 입력하세요. WPCI는 소수 8자리, USDC는 6자리까지 지원합니다.','Enter a positive amount. Use up to 8 decimals for WPCI and 6 for USDC.'],
  RPC:['두 조회처의 응답을 모두 확보하지 못했습니다. 잠시 후 다시 확인하세요.','Both sources are required. Retry later.'],
  DIRECTION:['교환 방향을 확인하세요.','Check the swap direction.'],
  POOL:['이 풀의 단일 교환 기록이 필요합니다.','Exactly one swap in this pool is required.'],
  SPECIAL:['발행, 소각 또는 잠금 계약 관련 전송이 포함돼 제외했습니다.','Issuance, burn or lockup movement excluded.'],
};
type Row=Awaited<ReturnType<typeof checkSwap>>;

export default function SwapReview({ko,back}:{ko:boolean;back:()=>void}){
  const tr=(kr:string,en:string)=>ko?kr:en;
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [result,setResult]=useState<Row|null>(null);
  const [demo,setDemo]=useState(0);
  const [src,setSrc]=useState('WPCI');
  const dst=src==='WPCI'?'USDC':'WPCI';
  const order=result?.instruction;
  function reset(){setError('');setResult(null)}
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const form=new FormData(e.currentTarget);
    const val=(name:string)=>String(form.get(name)??'').trim();
    reset();setBusy(true);
    try{
      setResult(await checkSwap({inputAsset:src,hash:val('hash'),recipient:val('recipient'),
        ref:val('ref'),input:val('input'),quote:val('quote')}));
    }catch(e){
      const message=e instanceof Error?messages[e.message]:null;
      setError(message?.[ko?0:1]??tr('거래와 두 전송 기록을 대조하지 못했습니다.','Could not verify the swap and both transfers.'));
    }finally{setBusy(false)}
  }
  return <main lang={ko?'ko':'en'} className={ui.page}>
    <div className={ui.shell}>
      <div className={ui.links}><button onClick={back} disabled={busy}>← {tr('입금 내역 대조','Transfer review')}</button><small>Receipts / EVM</small></div>
      <p className={ui.eyebrow}>ARBITRUM ONE · UNISWAP V3 · 0.30%</p>
      <h1>{tr('WPCI 교환 내역 대조','Review a WPCI swap')}</h1>
      <small>{tr('공개 거래 기록만 읽습니다. PayChain은 별도 서비스입니다.','Public transaction data only. PayChain is a separate service.')}</small>
      <p>{tr('주문에서 실제로 쓴 수량과 풀이 보낸 수량을 확인합니다. 기존 거래만 조회하며 지갑 연결은 필요 없습니다.','Compare the amount used with the transfer from the pool. Read existing records without a wallet.')}</p>
      <form key={demo} autoComplete="off" onSubmit={submit} onChange={reset}>
        <fieldset disabled={busy}>
          <div className={ui.links}>
            <button type="button" id="sample" onClick={()=>{reset();setSrc('WPCI');setDemo(n=>n+1)}}>{tr('부분 체결 예시 불러오기','Load partial fill example')}</button>
            <small>{tr('공개 사례입니다. 예시 주소로 송금하지 마세요.','Public reference. Never send funds to a sample address.')}</small>
          </div>
          <label>{tr('거래 해시','Transaction hash')}<input name="hash" required maxLength={66} defaultValue={demo?example.hash:''} spellCheck={false}/></label>
          <label>{tr('예상 수취 주소','Expected recipient')}<input name="recipient" required maxLength={42} defaultValue={demo?example.recipient:''} spellCheck={false}/></label>
          <div className={ui.pair}>
            <label>{tr('교환 방향','Direction')}<select value={src} onChange={e=>setSrc(e.target.value)}>
              <option value="WPCI">WPCI → USDC</option><option value="USDC">USDC → WPCI</option>
            </select></label>
            <label>{tr('내부 별칭 · 선택','Alias · optional')}<input name="ref" maxLength={48} placeholder="R-001" defaultValue={demo?'PUBLIC-SAMPLE':''}/></label>
          </div>
          <div key={src} className={ui.pair}>
            <label>{tr('비교할 투입량','Input to compare')} ({src})<input name="input" inputMode="decimal" required maxLength={90} defaultValue={demo&&src==='WPCI'?example.input:''}/></label>
            <label>{tr('기대 수취량 · 선택','Quote · optional')} ({dst})<input name="quote" maxLength={90} inputMode="decimal"/></label>
          </div>
          <small>{tr('조회 시 공개 해시와 접속 정보가 아래 두 곳에 전달됩니다. 별칭과 수량은 브라우저에만 남습니다. 개인정보나 비밀키는 입력하지 마세요.','Both sources receive the public hash and connection metadata. Alias and amounts stay local. Never enter private keys or personal details.')}<br/>{sources.join(' / ')}</small>
          <button type="submit">{busy?tr('대조 중…','Checking…'):tr('두 곳에서 대조하기','Compare both sources')}</button>
        </fieldset>
      </form>
      <div role="status" aria-live="polite">
        {error&&<p className={ui.alert}>{error}</p>}
        {result&&<section>
          <p className={ui.eyebrow}>ARBITRUM · {result.local.ref||'WPCI / USDC'}</p>
          <h2>{labels[result.outcome][ko?0:1]}</h2>
          <strong>{result.intoPool.quantity} {src} → {result.fromPool.quantity} {dst}</strong>
          {order?<p>{tr('주문량','Requested')} {order.requested} {src} · {tr('미사용','Unused')} {order.unspent} {src}<br/>
            {tr('주문 최소 수취량','Order minimum')} {order.minimum} {dst}
            {order.limitReached&&tr(' · 지정한 가격 한도 도달',' · Price limit reached')}</p>:
            <p>{tr('복합 경로입니다. 주문 원문과 최종 수취인을 별도로 확인하세요.','Review the original order and end recipient for this route.')}</p>}
          {(result.positionEvents.burn>0||result.positionEvents.mint>0||result.positionEvents.collect>0)&&
            <p>{tr('같은 거래에 유동성 관리 기록이 있습니다. 고객 매출 집계에서 제외하세요.','This transaction includes liquidity management. Exclude from customer revenue.')}</p>}
          {!result.local.inputMatches&&<p>{tr('입력한 기준량과 실제 투입량이 다릅니다.','Entered amount differs from actual input.')}</p>}
          {result.local.quote!==null&&<p>{result.local.comparable?
            tr('풀 출금량에서 입력한 기대 수취량을 뺀 값','Pool output less your quote')+' '+result.local.outputDelta+' '+dst:
            tr('투입량이 같고 직접 수취가 확인될 때만 차액을 계산합니다.','A quote difference requires equal input and direct receipt.')}</p>}
          <small>{tr('풀에서 보낸 주소','Pool recipient')}<br/>{result.fromPool.recipient}<br/>Block {result.block} · Log {result.swapId.split(':').pop()}</small>
          <p>{tr('입력한 별칭과 견적은 검증되지 않았습니다. 고객 귀속과 최종 확정은 별도 확인이 필요하며 정산은 연결되지 않았습니다.','Alias and quote are unverified. Attribution and finality require separate checks. No settlement connection.')}</p>
          <div className={ui.links}><a href={'https://arbiscan.io/tx/'+result.hash} rel="noreferrer" target="_blank">Arbiscan ↗</a>
            <a ref={link=>bindPaperFile(link,JSON.stringify(result,null,2))} download={'nexton-wpci-'+result.hash.slice(2,12)+'.json'}>{tr('대조 기록 저장','Download record')}</a></div>
        </section>}
      </div>
    </div>
  </main>
}

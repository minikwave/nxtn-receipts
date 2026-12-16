import {useEffect,useState} from 'react';
import {landingOrder,references,replayExample,isPublicReference} from './src/lib/v2/receipt-examples';
import {decimal,networks} from './src/lib/v2/receipt-check';
import {bindPaperFile} from './src/lib/v2/paper-file';

export default function Walkthrough({ko,network}:{ko:boolean;network:string}){
 const tr=(k:string,e:string)=>ko?k:e;
 const [step,setStep]=useState(0);
 const [playing,setPlaying]=useState(false);
 const [done,setDone]=useState(false);
 const primary=landingOrder(network)!;
 const test=references.find(o=>o.chain===({base:84532,bnb:97,arbitrum:421614,optimism:11155420} as Record<string,number>)[network])!;
 const special=references.find(o=>o.chain===primary.chain&&o.asset!==primary.asset);
 const active=step===4?(special??test):primary;
 const net=networks.find(n=>n.id===active.chain)!;
 const baseline=replayExample(active);
 const expected=step===2?decimal(BigInt(baseline.units)+1n,baseline.decimals):active.quantity;
 let report;
 try{report=replayExample({...active,quantity:expected})}catch(error){
   if(!(error instanceof Error&&error.message==='NO_MATCH'&&step===2))throw error;
 }
 const text=[
  [tr('어떤 전송을 찾고 있나요?','Which transfer is in question?'),tr('공개 예시에서 네트워크, 수취 주소와 수량을 확인하세요.','Start with a public example. Check the network, recipient and amount.')],
  [tr('같은 거래에서 정확한 내역 찾기','Find the exact event'),baseline.index==='native'?tr('일반 송금은 수취 주소와 원 단위 수량을 대조합니다.','For a simple native transfer, compare the recipient and amount in base units.'):tr('해시만으로 여러 전송을 구별할 수 없습니다. 로그 순번으로 전송을 지정합니다.','One transaction can contain several transfers. The log index selects a specific event.')],
  [tr('최소 단위만큼 차이가 나면','What if the amount is off by one unit?'),tr('예상 수량을 최소 단위만큼 늘렸습니다. 일치하지 않으면 기록을 내보낼 수 없습니다.','We increased the expected amount by one base unit. A mismatch disables export.')],
  [tr('원래 수량으로 다시 확인','Restore the original amount'),tr('일치한 전송의 JSON을 저장해 다른 담당자에게 전달할 수 있습니다.','The transfer matches again. Save the JSON for a second reviewer.')],
  special?[tr('특수 거래를 구분하세요','Keep special events separate'),network==='bnb'?tr('NXTN 발행 기록은 고객 입금에서 제외합니다. NXTN 보유 없이 대조할 수 있습니다.','This example shows NXTN issuance. Exclude it from payments. No NXTN balance is required.'):tr('지정된 WPCI 락업 계약의 출고입니다. 고객 입금에서 제외합니다.','This WPCI transfer came from the known lockup contract. Exclude it from payments.')]:
  [tr('시험 거래를 분리하세요','Keep test records separate'),tr('테스트넷의 USDC를 메인넷 실적으로 집계하지 않습니다.','A testnet USDC transfer must stay out of mainnet totals.')],
  [tr('다른 담당자가 다시 확인합니다','Hand off the record'),tr('저장한 파일을 열어 두 조회처에서 다시 대조하세요. 실제 주문은 별도로 확인합니다.','Open the saved JSON and recheck both sources. Verify the original order separately.')]
 ];
 useEffect(()=>{
   if(!playing)return;
   const timer=setTimeout(()=>{if(step===5){setDone(true);setPlaying(false)}else setStep(s=>s+1)},6000);
   return ()=>clearTimeout(timer);
 },[step,playing]);
 function go(i:number){setPlaying(false);setDone(false);setStep(i)}
 const lang=ko?'?lang=ko':'';
 return <main className="nx-home nx-tour nx-recheck">
   <div className="nx-kicker">{tr('공개 예시 재생','Public example · Offline')} &nbsp;/&nbsp; {step+1} of 6</div>
   <div className="nx-track">{text.map((_,i)=><button aria-label={tr('단계 ','Step ')+(i+1)} aria-current={step===i?'step':undefined} key={i} onClick={()=>go(i)}/>)}</div>
   <div aria-live="polite" className="nx-caption"><h1>{text[step][0]}</h1><p>{text[step][1]}</p></div>
   <section className="nx-case">
    <div className="nx-row"><span>{net.name} · {baseline.mode}</span><b id="tour-verdict">{report?(report.kind==='TRANSFER'?tr('일치','Match'):report.kind):tr('수량 불일치','Mismatch')}</b></div>
    <dl>
      <div><dt>{tr('예상 수량','Expected')}</dt><dd>{expected} {active.asset}</dd></div>
      <div><dt>{tr('관측 수량','Observed')}</dt><dd>{baseline.quantity} {active.asset}</dd></div>
      <div><dt>{tr('수취 주소','Recipient')}</dt><dd>{active.recipient}</dd></div>
      <div><dt>{tr('블록 / 로그','Block / event')}</dt><dd>{baseline.block} / {baseline.index}</dd></div>
    </dl>
    {report&&(step===3||step===5)&&<a ref={a=>bindPaperFile(a,JSON.stringify({...report,publicReference:isPublicReference(report.chainId,report.hash)},null,2))} download={'nexton-example-'+network+'.json'}>{tr('예시 기록 저장','Save example JSON')} ↓</a>}
    {step===5&&<a href={'/recheck'+lang}> &nbsp; {tr('기록 다시 확인','Recheck JSON')} →</a>}
   </section>
   <div className="nx-buttons"><button id="play" onClick={()=>{if(done){go(0);setPlaying(true)}else setPlaying(!playing)}}>{playing?tr('일시 정지','Pause'):done?tr('다시 보기','Replay'):step===0?tr('36초 재생','Play 36 s'):tr('계속 재생','Resume')}</button>
     <button className="nx-reset" id="next" onClick={()=>go((step+1)%6)}>{step===5?tr('처음으로','Restart'):tr('다음','Next')} →</button>
     <a href={'/'+network+lang}>{tr('직접 확인하기','Open checker')} ↗</a></div>
   <small>{tr('저장된 공개 거래입니다. 자산을 보내지 마세요.','Historical examples only. Never send funds to sample addresses.')}</small>
 </main>
}

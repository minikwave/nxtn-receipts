import {useRef,useState} from 'react'
import {readPayoutFiles, samplePayout, countReport, payoutSchema} from './src/lib/v2/payout'
import {recordTemplate} from './src/lib/v2/execution'
import type {Result,Terms} from './src/lib/v2/payout'
import './payout.css'

function download(name:string,data:string){
  const url=URL.createObjectURL(new Blob([data],{type:name.endsWith('.csv')?'text/csv':'application/json'}))
  const a=document.createElement('a')
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),4000)
}
const blank:Terms={orderId:'',gross:'',fee:'',swap:''}
const format=(s:string)=>s.replace(/^-/, '−').replace(/^([−]?)(\d+)/,(_,sign,v)=>sign+v.replace(/\B(?=(\d{3})+(?!\d))/g,','))
export default function Payout({ko}:{ko:boolean}){
  const t=(k:string,e:string)=>ko?k:e
  const [mode,setMode]=useState(0)
  const [terms,setTerms]=useState<Terms>(blank)
  const [result,setResult]=useState<Result|null>(samplePayout(0))
  const [busy,setBusy]=useState(false)
  const [hasRecords,setHasRecords]=useState(false)
  const seq=useRef(0)
  const ledger=useRef<HTMLInputElement>(null),files=useRef<HTMLInputElement>(null),records=useRef<HTMLInputElement>(null)
  function clear(){
    seq.current++
    setBusy(false);setResult(null)
  }
  function choose(index:number){
    clear();setTerms(blank);setMode(index)
    if(index<4)setResult(samplePayout(index))
    if(ledger.current)ledger.current.value=''
    if(files.current)files.current.value=''
    if(records.current)records.current.value=''
    setHasRecords(false)
  }
  async function run(){
    const entry=ledger.current?.files?.[0]
    if(!entry)return
    const current=++seq.current
    setBusy(true);setResult(null)
    const output=await readPayoutFiles(terms,entry,Array.from(files.current?.files??[]),()=>seq.current===current,
      Array.from(records.current?.files??[]))
    if(current===seq.current){setBusy(false);setResult(output)}
  }
  const modes=[t('기본 사례','Initial case'),t('분할 지급','Split payout'),t('중복 기록','Repeated file'),t('기록 불일치','Conflicting files'),t('내 파일 검토','Local files')]
  const reason=result?.reason??''
  const messages:Record<string,string>={
    TRACE_PAYOUT:t('수수료를 반영해도 차이가 남습니다. 빠진 이체 기록이나 추가 공제 내역을 확인하세요.','Check for missing transfers or additional deductions after the agreed fee.'),
    EXCESS_TRANSFER:t('이체 합계가 수수료 차감 후 교환액보다 큽니다. 다른 주문이 섞였는지 확인하세요.','Transfers exceed the net swap amount. Check for another order or additional funds.'),
    REVIEW_TERMS:t('교환 후 금액이 모두 이체됐습니다. 처음 안내한 견적이 보장되는 조건이었는지 확인하세요.','All net swap proceeds are accounted for. Check whether the original quote was binding.'),
    CHECK_LEDGER:t('계산상 차이가 없습니다. 원장과 최신 체인 기록을 별도로 대조하세요.','The amounts balance. Recheck the ledger and current chain records.'),
    REPEATED:t('같은 이체를 한 번만 더했습니다. 다른 주문에도 사용했는지 확인하세요.','Each repeated transfer counts once. Check whether another order used it.'),
    CONFLICT:t('금액이나 블록 정보가 서로 다릅니다. 원본을 다시 확인하세요.','The amounts or block details conflict. Retrieve the original evidence.'),
    ORDER_ID:t('한 주문의 지급 내역만 선택하고 주문 번호를 확인하세요.','Use a single order and check its ID.'),
    PRIOR:t('이미 처리된 주문 또는 관련 이력이 있습니다. 이전 원장을 확인하세요.','Prior ledger activity requires review.'),
    EXCLUDED:t('예시, 테스트넷, 발행 또는 특수 출고 기록은 제외합니다.','Examples, testnets, issuance and special outflows are excluded.'),
    MIXED:t('한 네트워크에서 같은 수취인에게 보낸 USDC만 대조하세요.','Use one network, one recipient and USDC only.'),
    ASSET:t('Base, Arbitrum One, OP Mainnet의 기본 USDC만 지원합니다.','Only native USDC on Base, Arbitrum One and OP Mainnet is supported.'),
    SENDER:t('명세의 발신 주소와 파일의 발신 주소를 확인하세요.','Check the instructed sender against the transfer file.'),
    UNPAIRED:t('지급 명세에 없는 이체가 있습니다. 다른 주문의 파일이 섞였는지 확인하세요.','An unlisted transfer was supplied. Check for unrelated files.'),
    REUSED:t('한 이체를 여러 행에 배정했습니다. 지급 명세를 확인하세요.','A transfer is allocated more than once. Review the instructions.'),
    LEDGER:t('CSV 열 순서와 각 행의 형식을 확인하세요.','Check the CSV header and row format.'),
    AMOUNT:t('금액은 소수점 여섯 자리까지 입력하세요. 수수료 차감 후 금액도 확인하세요.','Use up to six decimal places and check the amounts after the fee.'),
    FILE:t('파일 수, 크기, Receipts v1 형식을 확인하세요.','Check file size, count and Receipts v1 format.'),
    RECORD:t('견적 원본 1개와 체결 원본 1개를 양식 그대로 넣으세요. 파일당 4 KiB 이하입니다.','Add one QUOTE and one FILL record in the template format, up to 4 KiB each.'),
    RECORD_ORDER:t('견적이나 체결 원본이 다른 주문의 기록입니다.','The quote or fill belongs to another order.'),
    RECORD_NETWORK:t('견적이나 체결의 네트워크 또는 출력 자산이 지급 USDC와 다릅니다. 다른 네트워크의 기록은 같은 거래로 잇지 않습니다.','The quote or fill is on another network or output asset than the USDC payout. Records from another network are never joined.'),
    RECORD_UNITS:t('견적과 체결의 자산 계약이나 소수 자릿수가 서로 다릅니다.','The quote and fill disagree on an asset contract or its decimals.'),
    RECORD_INPUT:t('체결에 쓴 입력 수량이 견적보다 큽니다. 다른 주문이 섞였는지 확인하세요.','The fill used more input than the quote. Check for another order.'),
    PARTIAL:t('부분 체결입니다. 남은 수량의 처리 기록과 함께 따로 검토하세요.','This is a partial fill. Review it together with the rest of the order.'),
    EXPIRED:t('견적 유효 시간 밖에서 체결됐습니다. 약정이 그대로 유효했는지 먼저 확인하세요.','The fill falls outside the quote validity window. Check whether the terms still applied.'),
    FEE_MODE:t('수수료가 출력 자산에서 한 번 공제되는 경우만 계산합니다.','Only a fee deducted once from the output asset can be calculated here.'),
    FEE_TWICE:t('체결 금액이 이미 수수료를 뺀 값입니다. 다시 빼면 수수료가 두 번 공제되므로 보류합니다.','The fill amount is already net of the fee. Deducting it again would count the fee twice.'),
    TERMS_MISMATCH:t('직접 입력한 금액이 견적이나 체결 원본과 다릅니다. 입력을 지우거나 원본을 확인하세요.','The typed amounts differ from the quote or fill records. Clear them or check the records.')
  }
  const v=result?.values
  const example=mode!==4
  const labels=[t('약속한 수령액','Agreed payout'),t('이체 합계','Recorded transfers'),t('약속액 − 이체 합계','Agreed minus transferred')]
  const fields:[keyof Terms,string][]=[['orderId',t('주문 번호','Order ID')],['gross',t('수수료 차감 전 견적','Gross quote')],['fee',t('약정 수수료','Agreed fee')],['swap',t('수수료 차감 전 교환 결과','Gross swap output')]]
  return <main className="nx-home pay">
    <div className="nx-kicker">NEXTON V2　 /　 USDC　 ·　{t('오프라인 검토','Offline review')}</div>
    <h1>{t('견적과 지급액, 어디서 차이가 났나요?','Where did the payout change?')}</h1>
    <p>{t('주문 한 건의 교환 결과와 수수료, 실제 이체 기록을 차례로 비교합니다.','Review the swap, fee and transfers for one order.')}</p>
    <div className="pay-tabs">{modes.map((label,i)=><button key={i} aria-pressed={mode===i} onClick={()=>choose(i)}>{label}</button>)}</div>
    {example?<div className="pay-source">{t('가상 사례','Simulated case')}　·　{t('교환 견적 10,000  /  교환 결과 9,988  /  수수료 5 USDC','Quote 10,000  /  Swap 9,988  /  Fee 5 USDC')}
    <div>{[t('이체 1건  ·  9,977','One transfer  ·  9,977'),t('명세에 등록한 두 이체  ·  9,977 + 6','Two instructed transfers  ·  9,977 + 6'),t('같은 이체 기록 두 건  ·  9,977과 9,977','One event filed twice  ·  9,977 and 9,977'),t('같은 이체에 다른 금액  ·  9,977과 9,978','One event with two amounts  ·  9,977 and 9,978')][mode]}</div></div>:
    <form autoComplete="off" onSubmit={e=>{e.preventDefault();void run()}}>
      <details><summary>{t('지급 명세 작성법과 빈 양식','Instructions and blank CSV')}</summary>
        <p>{t('한 주문의 지급 지시를 원장에서 가져오세요. 각 CHECK 행은 별도로 지시한 이체 한 건이며 거래 해시와 로그 순번이 필요합니다. 이전 반영 이력은 PRIOR로 표시하세요. 이체 파일에서 명세를 만들면 독립적으로 대조할 수 없습니다.','Use independent ledger instructions. Each CHECK row must identify one instructed transfer by hash and log index. Include prior credits as PRIOR rows. Do not build the ledger from receipt files.')}</p>
        <code>{payoutSchema}</code>
        <p>{t('기본 USDC · Base, Arbitrum One, OP Mainnet 중 한 네트워크, 한 수취인. CHECK 최대 50행, PRIOR 최대 500행. CSV 한 개와 이체 JSON 1~50개를 선택하세요. 파일당 최대 16 KiB입니다.','Use native USDC on a single supported chain with one recipient. Base, Arbitrum One and OP Mainnet are supported. Up to 50 CHECK and 500 PRIOR rows. Choose one CSV and 1–50 JSON receipts up to 16 KiB each.')}</p>
        <button type="button" onClick={()=>download('NEXTON_Payout_Template.csv',payoutSchema+'\n')}>{t('빈 CSV 저장','Save blank CSV')}</button>
      </details>
      <details><summary>{t('견적과 체결 원본(선택)','Quote and fill records (optional)')}</summary>
        <p>{t('주문 시스템의 견적 기록과 거래소나 풀의 체결 기록을 각각 양식으로 저장해 함께 넣으면, 금액을 직접 입력하지 않고 원본에서 가져옵니다. 주문 번호, 네트워크, 자산 계약과 소수 자릿수, 입력 수량, 발급과 만료와 체결 시각, 수수료 공제 방식, 부분 체결 여부를 확인하고, 맞지 않으면 합계를 보류합니다. 파일의 진위는 확인하지 않습니다.','Save the quote from your order system and the fill from the venue in these templates. Amounts then come from the records instead of typing. The order ID, network, asset contracts and decimals, input amount, issue, expiry and fill times, fee method and partial fills are checked, and totals are withheld on any mismatch. Authenticity is not verified.')}</p>
        <div className="pay-tabs"><button type="button" onClick={()=>download('NEXTON_Quote_Record.json',recordTemplate('QUOTE')+'\n')}>{t('빈 견적 양식 저장','Save blank quote')}</button>
        <button type="button" onClick={()=>download('NEXTON_Fill_Record.json',recordTemplate('FILL')+'\n')}>{t('빈 체결 양식 저장','Save blank fill')}</button></div>
      </details>
      <div className="pay-fields">{fields.map(([name,label])=><label key={name}>{label}{name!=='orderId'&&hasRecords&&<small> {t('원본에서 가져옴','from the records')}</small>}<input required={name==='orderId'||!hasRecords} spellCheck={false} name={name} maxLength={name==='orderId'?48:85}
        inputMode={name==='orderId'?'text':'decimal'} value={terms[name]} onChange={e=>{clear();setTerms({...terms,[name]:e.target.value})}}/></label>)}
        <label>{t('지급 명세 CSV','Payout CSV')}<input type="file" required ref={ledger} accept=".csv" onChange={clear}/></label>
        <label>{t('이체 기록 JSON','Receipt JSON files')}<input type="file" required multiple ref={files} accept=".json" onChange={clear}/></label>
        <label>{t('견적과 체결 원본 JSON(선택, 2개)','Quote and fill JSON (optional, 2 files)')}<input type="file" multiple ref={records} accept=".json"
          onChange={e=>{clear();setHasRecords(!!e.target.files?.length)}}/></label>
      </div>
      <div className="pay-tabs"><button disabled={busy} className="pay-main">{busy?t('파일 확인 중','Reading files'):t('내 기기에서 비교','Compare locally')}</button>
      <button type="button" onClick={()=>choose(4)}>{t('모두 지우기','Clear all')}</button></div>
    </form>}
    <section aria-live="polite" aria-atomic="true" className="pay-output">
      {result&&<><h2>{v?t('주문 검토 결과','Review results'):t('합계를 보류했습니다','Totals withheld')}　<small>{example?t('가상','Simulated'):result.termsInput==='RECORDS'?t('견적과 체결 원본 대조, 출처 미검증','Quote and fill records checked, source unverified'):t('직접 입력, 출처 미검증','Typed terms, source unverified')}</small></h2>
      {v&&<><div className="pay-totals">{[v.promised,v.paid,v.delta].map((val,i)=><div key={i}>{labels[i]}<strong>{format(val)}</strong></div>)}</div>
      <dl>{[[t('견적 − 교환 결과','Quote minus swap'),v.swapDelta],[t('수수료 차감 후 교환액','Swap after fee'),v.net],[t('수수료 차감 후 교환액 − 이체 합계','Net swap minus transfers'),v.residual]].map(([name,val])=><div key={name}><dt>{name}</dt><dd>{format(val)}</dd></div>)}</dl>
      <small>{t('단위는 USDC입니다. 음수는 오른쪽 금액이 더 크다는 뜻입니다.','All values in USDC. Negative differences mean the second amount is larger.')}</small>
      <div className="pay-count">{t('이체','Events')} {result.unique}　·　{t('제외한 중복','Duplicates omitted')} {result.duplicates}　·　{t('제출한 이력','Prior rows')} {result.priorRows}</div></>}
      <p className="pay-note">{messages[reason]??t('명세의 네트워크, 주소, 로그 순번, 수량을 이체 파일과 다시 대조하세요.','Check the network, addresses, event index and amount against the files.')} <small>{reason}</small></p>
      <button onClick={()=>download('NEXTON_Payout_Counts.json',JSON.stringify(countReport(result),null,2))}>{t('금액과 주소를 뺀 집계 저장','Save counts without amounts or addresses')}</button></>}
    </section>
    <p className="pay-foot">{t('현재 탭에서만 계산합니다. 파일의 출처와 최종 입금 여부는 확인하지 않습니다. 지급이나 재지급을 승인하지 않습니다.','Calculations stay in this tab. File provenance and final settlement remain unverified. No payment or reissue is authorized.')}</p>
  </main>
}

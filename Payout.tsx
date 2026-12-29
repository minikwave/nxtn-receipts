import {useRef,useState} from 'react'
import {readPayoutFiles, samplePayout, countReport, payoutSchema} from './src/lib/v2/payout'
import {recordTemplate} from './src/lib/v2/execution'
import {newRegister,writeRegister,mergeRegisters,releaseOrder,claimLimits,registerCapacity} from './src/lib/v2/claims'
import {registerHandoff,writeRegisterHandoff} from './src/lib/v2/register-handoff'
import type {RegisterHandoff} from './src/lib/v2/register-handoff'
import type {Result,Terms,Warning} from './src/lib/v2/payout'
import './payout.css'

function download(name:string,data:string){
  const url=URL.createObjectURL(new Blob([data],{type:name.endsWith('.csv')?'text/csv':'application/json'}))
  const a=document.createElement('a')
  a.href=url;a.download=name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),4000)
}
const blank:Terms={orderId:'',gross:'',fee:'',swap:''}
const registerName='NEXTON_Event_Claims.json'
const handoffName='NEXTON_Register_Handoff.json'
const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
const short=(print:string)=>print.slice(0,8)
const format=(s:string)=>s.replace(/^-/, '−').replace(/^([−]?)(\d+)/,(_,sign,v)=>sign+v.replace(/\B(?=(\d{3})+(?!\d))/g,','))
export default function Payout({ko}:{ko:boolean}){
  const t=(k:string,e:string)=>ko?k:e
  const [mode,setMode]=useState(0)
  const [terms,setTerms]=useState<Terms>(blank)
  const [result,setResult]=useState<Result|null>(samplePayout(0))
  const [busy,setBusy]=useState(false)
  const [hasRecords,setHasRecords]=useState(false)
  const [organization,setOrganization]=useState('')
  const [hasRegister,setHasRegister]=useState(false)
  const [note,setNote]=useState<{released?:number;code?:string;capacity?:ReturnType<typeof registerCapacity>;register?:string;handoff?:RegisterHandoff}|null>(null)
  const [showNames,setShowNames]=useState(false)
  const seq=useRef(0)
  const ledger=useRef<HTMLInputElement>(null),files=useRef<HTMLInputElement>(null),records=useRef<HTMLInputElement>(null)
  const registers=useRef<HTMLInputElement>(null)
  function clear(){
    seq.current++
    setBusy(false);setResult(null);setNote(null)
  }
  function choose(index:number){
    clear();setTerms(blank);setMode(index)
    if(index<4)setResult(samplePayout(index))
    if(ledger.current)ledger.current.value=''
    if(files.current)files.current.value=''
    if(records.current)records.current.value=''
    if(registers.current)registers.current.value=''
    setHasRecords(false);setHasRegister(false);setOrganization('');setShowNames(false)
  }
  async function run(){
    const entry=ledger.current?.files?.[0]
    if(!entry)return
    const current=++seq.current
    setBusy(true);setResult(null);setNote(null)
    const copies=Array.from(registers.current?.files??[])
    const output=await readPayoutFiles(terms,entry,Array.from(files.current?.files??[]),()=>seq.current===current,
      Array.from(records.current?.files??[]),copies.length?{organization,registers:copies}:null)
    if(current===seq.current){setBusy(false);setResult(output)}
  }
  // Cancelling writes RELEASE rows for every claim this order holds. A later review opens a new round.
  async function cancelOrder(){
    const copies=Array.from(registers.current?.files??[])
    const current=++seq.current
    setBusy(false);setResult(null);setNote(null)
    try{
      if(!copies.length||copies.length>claimLimits.files||!copies.every(f=>f.size>0&&f.size<=claimLimits.bytes))throw Error('REGISTER')
      const texts:string[]=[]
      for(const f of copies)texts.push(await f.text())
      if(current!==seq.current)return
      const {next,released}=releaseOrder(mergeRegisters(texts),organization,terms.orderId)
      const saved=writeRegister(next)
      setNote({released,capacity:registerCapacity(next),register:saved,handoff:registerHandoff(texts,saved)})
      if(released)download(registerName,saved)
    }catch(err){if(current===seq.current)setNote({code:err instanceof Error?err.message:'REGISTER'})}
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
    TERMS_MISMATCH:t('직접 입력한 금액이 견적이나 체결 원본과 다릅니다. 입력을 지우거나 원본을 확인하세요.','The typed amounts differ from the quote or fill records. Clear them or check the records.'),
    CLAIMED:t('다른 주문이 같은 이체를 지급 근거로 대장에 올렸습니다. 두 주문 모두 검토로 남깁니다. 이체가 어느 주문의 것인지 주문 원본과 원장으로 확인하세요.','Another order already listed this transfer as its payout. Both orders stay in review. Check which order the transfer belongs to.'),
    CLAIM_CHANGED:t('이 주문이 전에 대장에 올린 이체가 지금 명세에 없습니다. 지급 지시가 바뀌었다면 주문을 취소로 표시한 대장으로 다시 검토하세요.','Transfers this order listed before are missing from the instructions. If the instructions changed, mark the order cancelled and review again.'),
    REGISTER:t(`대장 파일은 이 화면이 저장한 그대로여야 합니다. 1~${claimLimits.files}개, 파일당 ${claimLimits.bytes/1_000_000} MB 이하입니다.`,`Register files must be exactly as saved by this page, 1–${claimLimits.files} copies up to ${claimLimits.bytes/1_000_000} MB each.`),
    REGISTER_MISMATCH:t('서로 다른 대장의 파일입니다. 같은 대장에서 이어 온 사본만 함께 넣으세요.','These copies come from different registers. Merge copies of one register only.'),
    REGISTER_HISTORY:t('인계 대장에 선택한 사본의 이전 기록이 빠졌습니다. 원본 사본을 보존하고 다시 합치세요.','The handoff register omits history from a selected copy. Preserve the originals and merge them again.'),
    REGISTER_FULL:t('CLAIM 기록 또는 재개 회차 한도에 닿았습니다. 기존 대장과 사본을 보존하세요. 허용된 대장의 취소 기록에는 별도 공간이 남아 있습니다.','The claim or resume-round limit has been reached. Preserve the register and all copies. Accepted registers retain separate capacity for cancellations.'),
    ORG:t('조직 ID를 확인하세요. 영문과 숫자로 시작하고 _와 -를 포함해 48자까지입니다.','Check the organization ID: a letter or digit first, then letters, digits, _ or -, up to 48 characters.')
  }
  // Short names for the locations list. The full explanation of the first reason stays in the note above it.
  const brief:Record<string,[string,string]>={
    CONFLICT:['기록 충돌','Conflicting records'],PRIOR:['이전 반영 이력','Prior credit'],REUSED:['한 이체를 여러 행에 배정','One transfer on several rows'],
    REPEATED:['같은 이체 파일 반복','Same transfer filed twice'],MISSING:['대응 파일 없음','File missing'],POSITION:['다른 로그 순번','Other log position'],
    NETWORK:['다른 네트워크','Other network'],ASSET:['자산','Asset'],RECIPIENT:['수취인','Recipient'],QUANTITY:['수량','Amount'],
    SENDER:['발신 주소','Sender'],UNPAIRED:['명세에 없는 이체','Unlisted transfer'],EXCLUDED:['제외 대상 파일','Excluded file'],
    CLAIMED:['다른 주문이 올린 이체','Listed by another order'],LEDGER:['CSV 형식','CSV format'],ORDER_ID:['주문 번호','Order ID'],
    MIXED:['네트워크나 수취인 혼합','Mixed network or recipient'],CONTRACT:['토큰 계약','Token contract'],HASH:['거래 해시','Transaction hash'],
    INDEX:['로그 순번','Log index'],FILE:['이체 파일 형식','Receipt format'],TERMS_MISMATCH:['원본과 다른 입력 금액','Typed amount differs'],
    TESTNET:['테스트넷 기록','Testnet record'],DEMO:['예시 기록','Example record'],ISSUANCE:['발행 기록','Issuance'],LOCKUP_OUTFLOW:['특수 출고','Lockup outflow']}
  const warningText:Record<Warning,string>={
    NO_PRIOR:t('이전 반영 이력(PRIOR 행)이 없습니다. 이미 다른 지급에 반영한 이체인지 이 검토로는 알 수 없습니다.','No PRIOR rows were supplied. This review cannot tell whether a transfer was already credited.'),
    NO_REGISTER:t('이벤트 사용 대장을 넣지 않았습니다. 다른 주문이 같은 이체를 지급 근거로 올렸는지 확인하지 않았습니다.','No event claim register was supplied. Other orders listing the same transfer were not checked.'),
    REGISTER_SCOPE:t('선택한 대장 사본만 대조했습니다. 다른 담당자의 미공유 기록이나 이후 변경은 확인하지 못합니다. 인계 담당자가 최신 사본을 모두 모았는지 별도로 확인하세요.','Only the selected register copies were compared. Unshared records and later changes from other reviewers are not visible. The handoff owner must separately confirm that all latest copies were collected.')}
  const v=result?.values
  const capacityText=(c:ReturnType<typeof registerCapacity>)=>t(
    `CLAIM 사용 ${c.claims}/${claimLimits.claims} (남음 ${claimLimits.claims-c.claims}) · 취소 기록 ${c.releases} (예약 공간 ${c.claims-c.releases}) · 전체 이벤트 ${c.events}/${claimLimits.entries}`,
    `CLAIM budget ${c.claims}/${claimLimits.claims} (${claimLimits.claims-c.claims} remaining) · Releases ${c.releases} (${c.claims-c.releases} reserved) · Stored events ${c.events}/${claimLimits.entries}`)
  const example=mode!==4
  // File names never leave the browser. They show only when the reviewer asks, next to the positions.
  const names=!example&&showNames?Array.from(files.current?.files??[],f=>f.name):[]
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
      <details><summary>{t('이벤트 사용 대장(선택)','Event claim register (optional)')}</summary>
        <p>{t('대장은 어느 주문이 어느 이체를 지급 근거로 올렸는지 기록합니다. 같은 이체를 다른 주문이 올리면 두 주문 모두 검토로 남습니다. 같은 주문을 다시 검토하면 아무것도 더하지 않고, 지급 지시가 바뀌면 주문을 취소로 표시한 뒤 다시 검토합니다. 주문 번호는 조직 ID와 함께 구분하므로 다른 조직의 같은 주문 번호는 다른 주문입니다.','The register records which order listed which transfer as its payout. When another order lists the same transfer, both orders stay in review. Reviewing the same order again adds nothing; if the instructions change, mark the order cancelled and review again. Order IDs are kept apart by organization, so equal IDs from two organizations are two orders.')}</p>
        <p>{t('여러 담당자가 동시에 검토하면 각자 저장한 대장 사본을 모두 함께 선택하세요. 합친 뒤에야 서로의 기록이 보입니다. 대장에는 주문 번호, 조직 ID, 해시, 주소, 금액 대신 대장별 무작위 값으로 만든 지문만 들어갑니다. 원문을 아는 사람은 지문을 대조할 수 있으므로 대장은 팀 안에서만 다루세요.','When several reviewers work at the same time, select every saved copy together. Each copy only sees the others once merged. The register holds fingerprints salted with a random value per register, never order IDs, organization IDs, hashes, addresses or amounts. Anyone who knows a value can still test a fingerprint, so keep the register within the team.')}</p>
        <p>{t('팀에서 기준 대장 보관 위치와 인계 담당자, 사본 수집 시점을 정하세요. 검토 뒤 대장과 인계 노트를 함께 저장하면 선택한 사본 수와 상태 지문, 결과 대장의 지문을 대조할 수 있습니다. 인계 노트는 모든 사본을 모았다는 증명이나 동시 예약이 아닙니다. 새 기록이 오면 다시 합쳐 관련 주문을 검토하세요.','Agree on a canonical register location, a handoff owner and a copy-collection cutoff. Save the register and its handoff note after review to compare selected-copy counts, state digests and the output digest. A handoff note proves neither completeness nor an atomic reservation. Merge new copies and review affected orders again.')}</p>
        <p>{t('CLAIM 기록은 누적 10,000개, 취소 기록을 포함한 전체 이벤트는 20,000개까지입니다. CLAIM마다 취소 공간을 남겨 두며 취소해도 사용한 CLAIM 한도는 복구되지 않습니다. 같은 이체와 주문의 재개는 1,000회까지입니다. 10,000개를 넘는 이벤트 또는 2 MB를 넘는 파일은 구버전 화면에서 열리지 않으므로 모든 검토자가 이 버전을 사용하세요. 기존 이력은 보존됩니다.','The lifetime budget is 10,000 CLAIM records and 20,000 stored events including releases. Every claim reserves its cancellation space; releasing it does not restore the claim budget. One event and order pair can have up to 1,000 claim rounds. Files above 10,000 events or 2 MB require this version for every reviewer. Existing history is preserved.')}</p>
        <div className="pay-tabs"><button type="button" onClick={()=>download(registerName,writeRegister(newRegister(randomId())))}>{t('새 대장 파일 저장','Save a new register')}</button>
        <button type="button" disabled={busy||!hasRegister} onClick={()=>void cancelOrder()}>{t('이 주문을 취소로 표시한 대장 저장','Save the register with this order cancelled')}</button></div>
      </details>
      <div className="pay-fields">{fields.map(([name,label])=><label key={name}>{label}{name!=='orderId'&&hasRecords&&<small> {t('원본에서 가져옴','from the records')}</small>}<input required={name==='orderId'||!hasRecords} spellCheck={false} name={name} maxLength={name==='orderId'?48:85}
        inputMode={name==='orderId'?'text':'decimal'} value={terms[name]} onChange={e=>{clear();setTerms({...terms,[name]:e.target.value})}}/></label>)}
        <label>{t('지급 명세 CSV','Payout CSV')}<input type="file" required ref={ledger} accept=".csv" onChange={clear}/></label>
        <label>{t('이체 기록 JSON','Receipt JSON files')}<input type="file" required multiple ref={files} accept=".json" onChange={clear}/></label>
        <label>{t('견적과 체결 원본 JSON(선택, 2개)','Quote and fill JSON (optional, 2 files)')}<input type="file" multiple ref={records} accept=".json"
          onChange={e=>{clear();setHasRecords(!!e.target.files?.length)}}/></label>
        <label>{t('이벤트 사용 대장 JSON(선택, 사본 여러 개 가능)','Event claim register JSON (optional, several copies)')}<input type="file" multiple ref={registers} accept=".json"
          onChange={e=>{clear();setHasRegister(!!e.target.files?.length)}}/></label>
        <label><span>{t('조직 ID','Organization ID')}<small> {t('대장을 쓸 때 필수','required with a register')}</small></span><input required={hasRegister} spellCheck={false} name="organization" maxLength={48}
          value={organization} onChange={e=>{clear();setOrganization(e.target.value)}}/></label>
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
      {result.where.length>0&&<div className="pay-where">
        <div className="pay-count">{t('근거 위치','Where to look')}<small>{t('CSV 행은 첫 줄 머리글을 1행으로 셉니다. 이체 파일 번호는 선택한 파일의 순서입니다. 이 화면에만 표시하고 집계에는 넣지 않습니다.','CSV rows count the header as row 1. Receipt file numbers follow the order of the selected files. Shown here only, never in the saved counts.')}</small></div>
        <ul>{result.where.map(w=><li key={w.reason}><span className="pay-reason">{brief[w.reason]?t(...brief[w.reason]):w.reason}</span>
          {w.rows.length>0&&<span className="pay-unit">{t('CSV 행','CSV row')} {w.rows.join(', ')}</span>}
          {w.files.length>0&&<span className="pay-unit">{t('이체 파일','Receipt file')} {w.files.map(n=>'#'+n+(names[n-1]?' '+names[n-1]:'')).join(', ')}</span>}
          {w.fields.length>0&&<span className="pay-unit">{t('입력 칸','Typed field')} {w.fields.map(f=>fields.find(([k])=>k===f)?.[1]??f).join(', ')}</span>}
          <small>{w.reason}</small></li>)}</ul>
        {!example&&result.where.some(w=>w.files.length)&&<label className="pay-names"><input type="checkbox" checked={showNames} onChange={e=>setShowNames(e.target.checked)}/>{t('파일 이름도 보기, 이 기기에서만','Show file names, on this device only')}</label>}
      </div>}
      {result.warnings.length>0&&<ul className="pay-warn">{result.warnings.map(w=><li key={w}>{warningText[w]} <small>{w}</small></li>)}</ul>}
      {result.claims&&<div className="pay-claims">
        <p>{capacityText(result.claims.capacity)}</p>
        {result.claims.capacity.claims>=claimLimits.claims*0.9&&<p className="pay-note">{t('CLAIM 한도의 90% 이상을 사용했습니다. 모든 대장 사본과 이력을 보존하고 담당자와 추가 검토 범위를 확인하세요. 취소 공간은 따로 확보되어 있습니다.','At least 90% of the CLAIM budget is used. Preserve every copy and its history and coordinate further reviews with the register owner. Cancellation space remains reserved.')}</p>}
        <div className="pay-count">{t('대장','Register')}　{([[t('명세 이체','Listed'),result.claims.events],[t('새로 기록','Recorded now'),result.claims.recorded],
          [t('다른 주문과 겹침','Held by another order'),result.claims.contested],[t('명세에서 빠진 기존 기록','Listed before, missing now'),result.claims.stale]] as [string,number][])
          .map(([name,n],i)=><span key={name}>{i?'　·　':''}<span className="pay-unit">{name} {n}</span></span>)}</div>
        <small>{t('이 주문 지문','This order')} {short(result.claims.order)}{result.claims.others.length>0&&<>　·　{t('겹친 주문 지문','Other orders')} {result.claims.others.map(short).join(', ')}</>}</small>
        <p>{t('선택한 사본','Selected copies')} {result.claims.handoff.inputs.files}　·　{t('서로 다른 상태','Distinct states')} {result.claims.handoff.inputs.distinctStates}　·　{t('같은 상태의 반복','Repeated states')} {result.claims.handoff.inputs.repeatedStates}</p>
        <small className="pay-digest">{t('결과 대장 지문','Output register digest')} {result.claims.handoff.output.canonicalSha256}</small>
        <div className="pay-tabs"><button onClick={()=>download(registerName,result.claims!.register)}>{result.claims.recorded?t('갱신한 대장 저장','Save the updated register'):result.claims.copies>1?t('합친 대장 저장','Save the merged register'):t('검토 대장 저장','Save this register')}</button>
        <button onClick={()=>download(handoffName,writeRegisterHandoff(result.claims!.handoff))}>{t('인계 노트 저장','Save handoff note')}</button></div>
        {!result.claims.recorded&&result.claims.copies===1&&<small>{t('이 주문의 기록이 이미 대장에 있습니다. 대장은 그대로입니다.','This order is already recorded. The register is unchanged.')}</small>}
      </div>}
      <button onClick={()=>download('NEXTON_Payout_Counts.json',JSON.stringify(countReport(result),null,2))}>{t('금액, 주소, 근거 위치를 뺀 집계 저장','Save counts without amounts, addresses or locations')}</button></>}
      {!result&&note&&<div className="pay-cancel"><p className="pay-note">{note.code?<>{messages[note.code]??messages.REGISTER} <small>{note.code}</small></>:
        note.released?t(`이 주문의 사용 기록 ${note.released}건을 취소로 표시했습니다. 결과 대장을 저장하고 다음 검토에 쓰세요.`,`Marked ${note.released} claim${note.released>1?'s':''} of this order released. Save the resulting register and use it for the next review.`):
        t('이 대장에는 이 조직 ID와 주문 번호로 남은 사용 기록이 없습니다.','This register holds no open claim for this organization and order.')}{note.capacity&&<small> {capacityText(note.capacity)}</small>}</p>
        {note.handoff&&note.register&&<><p>{warningText.REGISTER_SCOPE}</p><small className="pay-digest">{t('결과 대장 지문','Output register digest')} {note.handoff.output.canonicalSha256}</small>
          <div className="pay-tabs"><button onClick={()=>download(registerName,note.register!)}>{t('결과 대장 저장','Save resulting register')}</button>
          <button onClick={()=>download(handoffName,writeRegisterHandoff(note.handoff!))}>{t('인계 노트 저장','Save handoff note')}</button></div></>}
      </div>}
    </section>
    <p className="pay-foot">{t('현재 탭에서만 계산합니다. 파일의 출처와 최종 입금 여부는 확인하지 않습니다. 지급이나 재지급을 승인하지 않습니다.','Calculations stay in this tab. File provenance and final settlement remain unverified. No payment or reissue is authorized.')}</p>
  </main>
}

import {createRoot} from 'react-dom/client';
import ReceiptCheck from './src/app/(marketing)/v2/receipts/ReceiptCheck';
import {networks} from './src/lib/v2/receipt-check';
import Walkthrough from './Walkthrough';
import Batch from './Batch';
import Inspect from './Inspect';
import Quotes from './Quotes';
import Engine from './Engine';
import Orders from './Orders';
import Payout from './Payout';
import Arrivals from './Arrivals';
import Recheck from './Recheck';
import './src/app/nexton-brand.css';
import './public.css';

const params=new URLSearchParams(location.search);
const ko=params.get('lang')==='ko';
const tr=(k:string,e:string)=>ko?k:e;
const choices=[
 ['bnb','BNB Chain','BNB · NXTN','56','97'],
 ['arbitrum','Arbitrum','USDC · WPCI','42161','421614'],
 ['base','Base','USDC','8453','84532'],
 ['optimism','Optimism','USDC','10','11155420']
];
const tour=location.pathname.endsWith('/walkthrough');
const direct=choices.find(v=>v[0]===location.pathname.split('/')[1]);
const network=direct?.[0]??(params.getAll('network').length===1?params.get('network')??'':'');
const active=choices.find(f=>f[0]===network);
const path='/v2/receipts';
const lang=ko?'?lang=ko':'';
const home=location.pathname==='/';
const docs=location.pathname==='/docs';
const recheck=location.pathname==='/recheck';
const review=location.pathname==='/review';
const batch=location.pathname==='/batch';
const payout=location.pathname==='/payout';
const arrivals=location.pathname==='/arrivals';
const orders=location.pathname==='/orders';
const inspect=location.pathname==='/inspect';
const quotes=location.pathname==='/quotes';
const engine=location.pathname==='/engine';
const project=location.pathname==='/project';
const showDemo=active&&!payout&&!arrivals&&!inspect&&!quotes&&!engine&&!tour&&!orders&&!project&&!docs&&!batch&&!review&&!recheck&&!home;
const title=payout?tr('지급 차액 검토','Payout review'):arrivals?tr('지급 도착 점검','Payout arrival check'):inspect?tr('풀 견적과 교환 기록','Pool quotes and swaps'):quotes?tr('교환과 상환 비교','Swap and redemption'):engine?'NXTN Engine':project?tr('프로젝트 소개','Project overview'):
 orders?tr('주문 일괄 대조','Compare orders'):batch?tr('전송 중복 확인','Compare records'):
 review?tr('원주문 대조','Compare an order'):recheck?tr('기록 다시 확인','Recheck a record'):
 docs?tr('기술 안내','Technical guide'):home?'Receipts':active?.[1]??tr('전송 확인','Transfer review');
document.documentElement.lang=ko?'ko':'en';
document.title='NEXTON V2 / NXTN | '+title;
const toNetwork=(n:string)=>'/'+n+lang;
function Header(){
 return <nav className="nx-nav"><a href={'/'+lang} className="wordmark"><img alt="" src="/nexton.png"/><span>NEXTON V2 <em>/ NXTN</em></span></a>
 <div><a href={'/project'+lang} aria-current={project?'page':undefined}>{tr('소개','Project')}</a>{showDemo&&<a href={'/'+network+'/walkthrough'+lang}>{tr('36초 시연','36s demo')}</a>}<a href={'/docs'+lang}>{tr('기술 안내','How it works')}</a>
 <a href={location.pathname+'?lang='+(ko?'en':'ko')+(active&&location.pathname===path?'&network='+active[0]:'')}>{tr('English','한국어')}</a></div></nav>
}
function Project(){
 const token=networks.find(n=>n.id===56)?.token;
 return <main className="nx-home nx-project">
  <div className="nx-kicker">{tr('프로젝트 소개','Project overview')}</div>
  <h1>NEXTON V2 <span>/ NXTN</span></h1>
  <p>{tr('NXTN 엔진은 BSC의 같은 블록에서 세 풀의 교환 견적을 비교하고, 대기가 필요한 표준 상환 기준을 별도로 보여 줍니다. 첫 적용 제품인 NEXTON V2에서는 비용을 가정해 결과를 살펴보고, 전송 후에는 Receipts로 원주문과 공개 기록을 대조할 수 있습니다.','NXTN Engine compares three swap pools at a common BSC block and separately displays a delayed redemption reference. NEXTON V2 is our first application. Explore cost scenarios, then use Receipts to compare an order with a public transfer record.')}</p>
  <div className="nx-bactions"><a href={'/inspect'+lang}>{tr('저장 견적과 교환 기록','Saved quotes and swaps')} →</a><a href={'/quotes'+lang}>{tr('교환과 상환 비교','Swap and redemption')} →</a><a href={'/engine'+lang}>{tr('NXTN 엔진 · 견적 비교','NXTN Engine · Compare quotes')} →</a><a href={'/bnb'+lang}>{tr('BNB 전송 예시 열기','Open a BNB example')} →</a><a href={'/orders'+lang}>{tr('주문 일괄 대조','Compare orders')} →</a></div>
  <section id="token" aria-labelledby="token-heading">
   <h2 id="token-heading">{tr('NXTN을 보유해야 하나요?','Do I need NXTN?')}</h2>
   <p>{tr('NXTN은 BNB Smart Chain에서 대조할 수 있는 토큰입니다. Receipts를 쓰기 위해 NXTN을 사거나 보유하거나 예치할 필요가 없습니다.','NXTN is a token you can check on BNB Smart Chain. You can use Receipts without buying, holding or depositing NXTN.')}</p>
   {token?.symbol==='NXTN'&&<div className="nx-observed-token"><b>BNB Smart Chain · 56 · {token.symbol}</b><small>{tr('조회 대상 계약 주소 · 송금하지 마세요.','Observed contract address · Do not send funds here.')}</small><code>{token.address}</code></div>}
   <p>{tr('저장된 NXTN 예시는 발행 기록입니다. 고객 입금, 유통량, 거래량, 유동성의 근거로 쓸 수 없습니다.','The saved NXTN example shows issuance. It cannot establish customer deposits, circulating supply, trading volume or liquidity.')}</p>
  </section>
  <section id="history">
   <h2>{tr('기존 NEXTON과 구 NXT 계약','Earlier NEXTON and legacy NXT contracts')}</h2>
   <p>{tr('NEXTON은 기존 프로젝트의 명칭입니다. NEXTON V2를 사용해도 구 NXT 계약이 자동 승계되거나 NXT가 NXTN으로 전환되지 않습니다. 계약 승계는 별도 합의와 계약으로 다룹니다.','NEXTON is the earlier project name. Using NEXTON V2 does not automatically transfer legacy NXT contracts or convert NXT into NXTN. Any contract succession is handled by separate agreement.')}</p>
  </section>
  <section id="scope">
   <h2>{tr('PayChain과의 구분','PayChain and public WPCI records')}</h2>
   <p>{tr('NXTN과 NEXTON V2 팀은 PayChain 팀과 독립적으로 운영됩니다. 향후 PayChain 생태계와 읽기 전용 연동을 계획하고 있습니다. 현재 이 도구는 Arbitrum의 공개 WPCI 기록을 읽습니다. 이 분석만으로 PayChain과의 제휴, 유동성 제공, NEXTON V2의 예치 자산을 확인할 수 없습니다.','The NXTN and NEXTON V2 team operates independently of the PayChain team. A read-only integration with the PayChain ecosystem is planned. Receipts currently reads public WPCI records on Arbitrum. These observations do not establish a PayChain partnership, liquidity commitment or deposits in NEXTON V2.')}</p>
  </section>
  <a href={'/docs'+lang}>{tr('Receipts 검증 방법','How Receipts checks transfers')} →</a>
 </main>
}
function Landing(){
 return <main className="nx-home nx-landing">
 <div className="nx-kicker">Receipts &nbsp; / &nbsp; {tr('읽기 전용','Read only')}</div>
 <h1>{tr('원주문과 전송 기록이 일치하나요?','Does the transfer match the order?')}</h1>
 <p>{tr('Receipts는 NEXTON V2의 전송 대조 도구입니다. 네트워크를 선택하고 공개 예시나 거래 해시로 수취 주소와 금액을 확인하세요.','Receipts is the transfer checker in NEXTON V2. Choose a network and check a recipient and amount using a public example or a transaction hash.')}</p>
 <section className="nx-study"><div className="nx-kicker">USDC, USDT　/　{tr('체인 9개','Nine networks')}</div><h2>{tr('보낸 지급이 모두 도착했나요?','Did every payout arrive?')}</h2><p>{tr('지급 목록을 넣으면 거래마다 조회처 두 곳을 읽어 전액이 도착했는지, 모자라면 왜 그런지 보여 줍니다. 목록은 브라우저 밖으로 나가지 않습니다.','Add a payout list. Each transaction is read from two sources to show whether the full amount arrived, and if not, why. The list stays in your browser.')}</p><a href={'/arrivals'+lang}>{tr('지급 도착 점검','Check payouts')} →</a></section>
 <section className="nx-study"><div className="nx-kicker">USDC　/　{tr('오프라인 검토','Offline review')}</div><h2>{tr('견적과 실제 지급액이 다른가요?','Did the recipient get less than quoted?')}</h2><p>{tr('교환 과정에서 달라진 금액과 지급 내역에서 더 확인할 금액을 구분합니다.','Separate the swap difference from any unexplained payout amount.')}</p><a href={'/payout'+lang}>{tr('지급 차액 검토','Review a payout')} →</a></section>
 <section className="nx-study"><div className="nx-kicker">NXTN ENGINE　/　BSC</div><h2>{tr('교환과 상환을 비교하세요','Compare swaps and redemption')}</h2><p>{tr('저장한 표본으로 시작하거나 직접 BSC를 조회해 세 풀의 견적과 Lista 상환 환산값을 확인하세요.','Start with an archived sample or request three pool quotes and a Lista conversion at a recent BSC block.')}</p><a href={'/quotes'+lang}>{tr('NXTN 엔진 열기','Open NXTN Engine')} →</a>　<a href={'/inspect'+lang}>{tr('과거 견적과 교환 기록','Historical quotes and swaps')} →</a></section>
 <div className="nx-access">{tr('NXTN 보유, 지갑 연결, 서명이 필요 없습니다.','No NXTN, wallet connection or signature required.')} <a href={'/project'+lang}>{tr('NXTN 안내','About NXTN')} →</a></div>
 <div className="nx-cards">{choices.map(([n,name,assets,id,test])=><a href={toNetwork(n)} key={n}>
 <div className="nx-row"><b>{name}</b><span aria-hidden>↗</span></div>
 <strong>{assets}</strong><div className="nx-small">Mainnet {id} &nbsp; · &nbsp; Testnet {test}</div></a>)}</div>
 <section className="nx-tools">
  <h2>{tr('저장한 기록을 확인하세요','Review saved records')}</h2>
  <div className="nx-tool-links">
   <a href={'/review'+lang}>{tr('원주문과 전송 기록 대조','Compare a single order')} →</a>
   <a href={'/orders'+lang}>{tr('주문 CSV 일괄 대조','Match an order CSV')} →</a>
   <a href={'/recheck'+lang}>{tr('전달받은 JSON 기록 재검증','Recheck a JSON record')} →</a>
   <a href={'/batch'+lang}>{tr('여러 기록에서 중복 찾기','Check files for duplicates')} →</a>
  </div>
 </section>
 <section className="nx-study">
 <div className="nx-kicker">Arbitrum One &nbsp; / &nbsp; WPCI · USDC</div>
 <h2>{tr('스왑 48건에 발신 주소는 하나였습니다.','One transaction sender across 48 swaps.')}</h2>
 <p>{tr('30일 표본에서 45건은 유동성 변경 이벤트를 포함합니다. 거래 수와 사용자 수를 구별하는 방법을 확인하세요.','45 of the 48 transactions in this 30-day sample also contained liquidity events. Explore how the count changes when you separate them.')}</p>
 <p className="nx-scope">{tr('공개 표본입니다. PayChain과의 제휴 또는 NEXTON V2의 예치 실적을 입증하지 않습니다.','This public sample cannot establish a PayChain partnership or deposits in NEXTON V2.')}</p>
 <a href={'/research/compare'}>{tr('거래별 대조','Compare transactions')}</a> &nbsp; <a href="/research/">{tr('영문 분석 보기','Explore the pool study')} →</a></section>
 <div className="nx-small">{tr('지갑 연결이나 서명은 필요하지 않습니다. 예시 주소로 자산을 보내지 마세요.','No wallet or signature required. Never send funds to a sample address.')}</div>
 </main>
}
function Docs(){
 return <main className="nx-home guide">
 <div className="nx-kicker">Receipts / {tr('검증 방법','Technical guide')}</div>
 <h1>{tr('전송을 확인하는 방법','How the transfer check works')}</h1>
 <p>{tr('저장된 공개 사례는 브라우저 안에서 재생됩니다. 실시간 대조는 사용자가 요청할 때만 시작합니다.','The saved examples run locally. A live lookup starts only when you request one.')}</p>
 <p><a href={'/project'+lang}>{tr('NEXTON V2와 NXTN, 구 NXT 계약 안내','NEXTON V2, NXTN and legacy NXT contracts')} →</a></p>
 <h2>01 &nbsp; {tr('네트워크와 자산','Networks and assets')}</h2>
 <p>{tr('동일한 자산 이름 대신 체인 ID와 계약 주소를 조합합니다. 로그 순번은 블록 안에서의 십진수입니다.','The checker matches a chain ID and contract address. The log index is the decimal event position within the block. Simple native transfers have no token event index.')}</p>
 {networks.map(n=><section key={n.id}><b>{n.name} · {n.id}</b>
 <div>{n.native}{n.token&&' · '+n.token.symbol+' '+n.token.address}</div>
 {n.id===42161&&<div>WPCI · 0xa3924788e7c308a33d0a2dccccaf7bdfadd9d5ed</div>}
 <div className="nx-small">RPC &nbsp; {n.urls.join(' / ')}</div></section>)}
 <h2>02 &nbsp; {tr('두 조회처의 원문 대조','Check two sources')}</h2>
 <p>{tr('거래 해시와 블록 번호를 공개 RPC로 보내고 체인, 영수증, 거래와 해당 블록의 포함 여부를 대조합니다. 두 조회처의 결과가 다르면 일치 판정을 내리지 않습니다.','The browser queries eth_chainId, eth_getTransactionReceipt, eth_getTransactionByHash and eth_getBlockByNumber at both listed endpoints. A successful receipt, matching block and transaction position are required. The normalized results must agree. Both endpoints may share infrastructure.')}</p>
 <h2>03 &nbsp; {tr('수취인, 원 단위와 로그','Compare the recipient, units and event')}</h2>
 <p>{tr('정수 단위로 수량을 확인합니다. 같은 전송이 여러 건이면 로그 순번이 필요합니다. 발행과 지정된 WPCI 락업 계약 출고는 따로 표시합니다.','The selected event must match the expected recipient and exact integer units. Ambiguous transfers require an index. Token issuance and transfers from the known WPCI lockup address are classified separately. Saved examples retain only the referenced event. Check live for any other event.')}</p>
 <h2>04 &nbsp; {tr('기록 저장과 개인정보','Data handling and limits')}</h2>
 <p>{tr('예상 수취 주소와 수량은 RPC로 전송하지 않습니다. RPC 사업자는 공개 해시와 접속 정보를 볼 수 있습니다. 공개 주소가 포함된 JSON은 기기에 저장합니다.','RPC providers may see the transaction hash and connection metadata. The expected amount and address stay in your browser. A JSON export contains public addresses and an event key composed of chain, hash and index. Keep support case details private.')}</p>
 <p>{tr('결과만으로 소유권, 최종 확정, 정산 또는 고객 주문 귀속을 판단할 수 없습니다.','These checks do not establish ownership, finality, settlement or order attribution. Public examples do not measure product adoption.')}</p>
 <h2>05 &nbsp; {tr('담당자 간 재검증','Independent review')}</h2>
 <p>{tr('전송 기록을 저장한 뒤 다른 담당자가 재검증 화면에서 JSON을 열 수 있습니다. 파일 선택만으로는 조회가 시작되지 않습니다.','A second reviewer can open a transfer JSON locally. A separate click repeats the lookup using the configured endpoints. This works for transfer records only.')}</p>
 <p>{tr('체인과 블록, 해시, 기록 시각, 자산, 정수 수량, 수취 주소와 이벤트를 다시 대조합니다. 파일에 적힌 조회 시각과 작성자 정보는 인증하지 않습니다.','Checks cover the network, block, timestamp, transaction, asset, integer amount, both addresses and event. A new observation cannot authenticate the previous reviewer or the time they checked it.')}</p>
 <a href={'/recheck'+lang}>{tr('기록 다시 확인','Recheck a record')} →</a>
 <p>{tr('원주문과 별도 거래 해시를 가지고 있다면 네트워크·자산·주소·수량·해시를 직접 입력하고 토큰은 로그 순번도 대조하세요. 불일치·발행·지정 락업 출고는 이 경로에서 조회를 차단합니다.','Compare an independent recipient, exact amount, network, asset, transaction hash and token log index. A mismatch, issuance or recognized lockup outflow blocks the order check before any network request.')}</p>
 <a href={'/review'+lang}>{tr('원주문 대조','Compare an order')} →</a>
 <h2>06 &nbsp; {tr('중복 파일 대조','Check for repeated events')}</h2>
 <p>{tr('파일 2~50개를 골라 동일 전송과 다른 로그 순번을 구분하세요. 파일 선택 후에도 네트워크 조회를 하지 않습니다.','Choose 2–50 files to distinguish repeated events from different log positions. The comparison makes no RPC calls.')} <a href={'/batch'+lang}>{tr('파일 대조 열기','Compare records')} →</a></p>
 <h2>07 &nbsp; {tr('주문 일괄 대조','Compare orders in a batch')}</h2>
 <p>{tr('독립된 주문 원장과 전송 기록을 이 탭에서만 대조합니다. 최대 50개 주문과 선택한 과거 처리 이력에서 같은 전송을 다시 썼는지 확인하세요.','Compare up to 50 independent orders with transfer records in this tab. Include prior ledger rows to find events already credited.')} <a href={'/orders'+lang}>{tr('주문 일괄 대조 열기','Compare orders')} →</a></p>
 <h2>08 &nbsp; {tr('지급 도착 점검','Payout arrival check')}</h2>
 <p>{tr('보낸 지급의 CSV를 넣으면 체인 9개의 USDC와 USDT 전송을 거래마다 조회처 두 곳에서 읽습니다. 조회처에는 거래 해시만 보냅니다. 두 곳이 같은 블록과 같은 전송을 보여 줄 때만 도착으로 셉니다.','Add a CSV of payouts you sent. USDC and USDT transfers on nine networks are read from two sources for each transaction, and the sources receive the hashes only. A payout counts as arrived only when both name the same block and show the same transfers.')} <a href={'/arrivals'+lang}>{tr('지급 도착 점검 열기','Check payouts')} →</a></p>
 <h2>09 &nbsp; {tr('재현과 검토','Reproduction')}</h2>
 <p><a href="https://github.com/minikwave/nxtn-receipts">GitHub</a> &nbsp; · &nbsp; <a href="/research/compare">Arbitrum · DuneSQL</a></p>
 <a href={'/'+lang}>← NEXTON V2</a></main>
}
function App(){return <><Header/>{tour&&active?<Walkthrough ko={ko} network={network}/>:home?<Landing/>:payout?<Payout ko={ko}/>:arrivals?<Arrivals ko={ko}/>:inspect?<Inspect ko={ko}/>:quotes?<Quotes ko={ko}/>:engine?<Engine ko={ko}/>:project?<Project/>:orders?<Orders ko={ko}/>:batch?<Batch ko={ko}/>:(review||recheck)?<Recheck ko={ko} review={review}/>:docs?<Docs/>:<ReceiptCheck standalone ko={ko} network={active?.[0]} portable/>}
 <footer className="nx-bottom"><a href={'/quotes'+lang}>NXTN Engine</a> &nbsp; · &nbsp; <a href={'/project'+lang}>NEXTON V2 / NXTN</a> &nbsp; · &nbsp; Receipts &nbsp; / &nbsp; <a href="/research/">Arbitrum research</a></footer></>}
createRoot(document.getElementById('root')!).render(<App/>);

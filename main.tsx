import {createRoot} from 'react-dom/client';
import ReceiptCheck from './src/app/(marketing)/v2/receipts/ReceiptCheck';
import {networks} from './src/lib/v2/receipt-check';
import Walkthrough from './Walkthrough';
import Batch from './Batch';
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
const title=batch?'Compare records':review?'Compare an order':recheck?'Recheck a record':docs?'Technical guide':active?.[1]??'Transfer review';
document.documentElement.lang=ko?'ko':'en';
document.title='NEXTON | '+title;
const toNetwork=(n:string)=>'/'+n+lang;
function Header(){
 return <nav className="nx-nav"><a href={'/'+lang} className="wordmark"><img alt="" src="/nexton.png"/>NEXTON</a>
 <div>{active&&!tour&&<a href={'/'+network+'/walkthrough'+lang}>{tr('36초 시연','36s demo')}</a>}<a href={'/docs'+lang}>{tr('기술 안내','How it works')}</a>
 <a href={location.pathname+'?lang='+(ko?'en':'ko')+(active&&location.pathname===path?'&network='+active[0]:'')}>{tr('English','한국어')}</a></div></nav>
}
function Landing(){
 return <main className="nx-home">
 <div className="nx-kicker">NEXTON V2 &nbsp; / &nbsp; {tr('읽기 전용','Read only')}</div>
 <h1>{tr('보낸 금액이 맞게 도착했나요?','Did the right amount arrive?')}</h1>
 <p>{tr('네트워크를 선택해 수취 주소와 금액을 확인하세요. 공개 거래로 먼저 체험할 수 있습니다.','Check a recipient and amount against a public transaction. Start with a saved example or enter your own hash.')}</p>
 <div className="nx-handoff"><a href={'/review'+lang}>{tr('원주문과 전송 기록 대조','Compare an order with a transfer')} →</a></div>
 <div className="nx-handoff"><a href={'/recheck'+lang}>{tr('전달받은 JSON 기록 다시 확인','Recheck a saved JSON record')} →</a></div>
 <div className="nx-handoff"><a href={'/batch'+lang}>{tr('여러 기록에서 중복 전송 찾기','Check several records for duplicates')} →</a></div>
 <div className="nx-cards">{choices.map(([n,name,assets,id,test])=><a href={toNetwork(n)} key={n}>
 <div className="nx-row"><b>{name}</b><span aria-hidden>↗</span></div>
 <strong>{assets}</strong><div className="nx-small">Mainnet {id} &nbsp; · &nbsp; Testnet {test}</div></a>)}</div>
 <section className="nx-study">
 <div className="nx-kicker">Arbitrum One &nbsp; / &nbsp; WPCI · USDC</div>
 <h2>{tr('스왑 48건에 발신 주소는 하나였습니다.','One transaction sender across 48 swaps.')}</h2>
 <p>{tr('30일 표본에서 45건은 유동성 변경 이벤트를 포함합니다. 거래 수와 사용자 수를 구별하는 방법을 확인하세요.','45 of the 48 transactions in this 30-day sample also contained liquidity events. Explore how the count changes when you separate them.')}</p>
 <a href={'/research/compare'}>{tr('거래별 대조','Compare transactions')}</a> &nbsp; <a href="/research/">{tr('영문 분석 보기','Explore the pool study')} →</a></section>
 <div className="nx-small">{tr('지갑 연결이나 서명은 필요하지 않습니다. 예시 주소로 자산을 보내지 마세요.','No wallet or signature required. Never send funds to a sample address.')}</div>
 </main>
}
function Docs(){
 return <main className="nx-home guide">
 <div className="nx-kicker">NEXTON V2 / {tr('검증 방법','Technical guide')}</div>
 <h1>{tr('전송을 확인하는 방법','How the transfer check works')}</h1>
 <p>{tr('저장된 공개 사례는 브라우저 안에서 재생됩니다. 실시간 대조는 사용자가 요청할 때만 시작합니다.','The saved examples run locally. A live lookup starts only when you request one.')}</p>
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
 <h2>07 &nbsp; {tr('재현과 검토','Reproduction')}</h2>
 <p><a href="https://github.com/minikwave/nxtn-receipts">GitHub</a> &nbsp; · &nbsp; <a href="/research/compare">Arbitrum · DuneSQL</a></p>
 <a href={'/'+lang}>← NEXTON</a></main>
}
function App(){return <><Header/>{tour&&active?<Walkthrough ko={ko} network={network}/>:home?<Landing/>:batch?<Batch ko={ko}/>:(review||recheck)?<Recheck ko={ko} review={review}/>:docs?<Docs/>:<ReceiptCheck standalone ko={ko} network={active?.[0]} portable/>}
 <footer className="nx-bottom">NEXTON V2 &nbsp; · &nbsp; {tr('전송 내역 대조 도구','Read-only transfer review')} &nbsp; / &nbsp; <a href="/research/">Arbitrum research</a></footer></>}
createRoot(document.getElementById('root')!).render(<App/>);

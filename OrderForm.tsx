import {networks,assetContract,arbWPCI,type Order} from './src/lib/v2/receipt-check';
import {targets,type Field} from './src/lib/v2/review-guide';
import {emptyOrder,type Issue} from './src/lib/v2/order-review';

export function reason(field:Issue,ko:boolean){
 const names={
  NETWORK:['네트워크','network'],ASSET:['자산','asset'],HASH:['거래 해시','transaction hash'],
  RECIPIENT:['수취 주소','recipient'],QUANTITY:['수량과 소수 자릿수','amount and precision'],INDEX:['로그 순번','event index'],
  INVALID_FILE:['입력 형식','input format'],ISSUANCE:['발행','issuance'],LOCKUP_OUTFLOW:['락업 출고','lockup outflow']
 };
 if(field==='ISSUANCE'||field==='LOCKUP_OUTFLOW')return ko?names[field][0]+' 기록입니다. 일반 전송 주문 대조에서 제외합니다.':'This is a '+(field==='ISSUANCE'?'token issuance':'lockup outflow')+'. It is excluded from ordinary transfer checks.';
 return ko?names[field][0]+' 항목을 원자료와 대조하세요.':'Review the '+names[field][1]+' using the original source.';
}

export function OrderForm({value:o,ko,change,input,mismatch,loaded}:{value:Order;ko:boolean;change:(o:Order)=>void;input:Field|null;mismatch:Field|null;loaded:boolean}){
 const t=(koText:string,en:string)=>ko?koText:en;
 const net=networks.find(n=>n.id===o.chain);
 const assets=net?[net.native,...(net.token?[net.token.symbol]:[]),...(net.id===42161?[arbWPCI.symbol]:[])]:[];
 const token=net?assetContract(net,o.asset):null;
 const precision=token?.decimals??18;
 const tips:Record<Field,string>={
  NETWORK:t('원주문에 적힌 네트워크를 선택하세요.','Select the network on the order.'),
  ASSET:t('자산을 선택하고 토큰 계약을 확인하세요.','Select an asset. For tokens, check the contract.'),
  RECIPIENT:t('수취 주소는 0x 뒤에 40자리입니다.','Enter a recipient address with 40 hex digits after 0x.'),
  QUANTITY:t('0보다 큰 수량을 소수점 아래 '+precision+'자리 이내로 입력하세요. 쉼표나 지수는 쓸 수 없습니다.','Use a positive amount with up to '+precision+' decimal places. Omit commas and exponents.'),
  INDEX:t('거래 로그의 블록 내 순번을 십진수로 입력하세요. 0도 가능합니다.','Use the event’s decimal log index within the block. Zero is valid.'),
  HASH:t('별도로 받은 거래 해시를 입력하세요. 0x 뒤에 64자리입니다.','Enter the separately supplied transaction hash with 64 hex digits after 0x.')
 };
 const marked=(id:string)=>mismatch&&targets[mismatch]===id?{'aria-invalid':true,'aria-describedby':'input-tip'}:{};
 const field=(k:'recipient'|'hash'|'quantity'|'index',label:string,placeholder:string)=>(
   <label>{label}
   <input {...marked(k)} id={'order-'+k} autoComplete="off" spellCheck={false} autoCapitalize="off" inputMode={k==='quantity'?'decimal':k==='index'?'numeric':'text'}
    value={o[k]} placeholder={placeholder} onChange={e=>change({...o,[k]:e.target.value})}/></label>);
 return <section className="nx-case nx-order">
  <h2>{t('1. 원자료 입력','1. Enter the original details')}</h2>
  <p>{t('원주문의 수취 주소·금액과 별도로 받은 거래 해시를 사용하세요. 주문번호와 이름은 입력하지 마세요.','Use the original order and a separately supplied transaction hash. Omit personal details and order IDs.')}</p>
  <div className="nx-pair">
   <label>{t('네트워크','Network')}<select {...marked('chain')} id="order-chain" value={o.chain} onChange={e=>change({...emptyOrder(),chain:Number(e.target.value)})}>
    <option value={0}>{t('선택하세요','Choose network')}</option>{networks.map(n=><option key={n.id} value={n.id}>{n.name} · {n.id}</option>)}</select></label>
   <label>{t('자산','Asset')}<select {...marked('asset')} id="order-asset" disabled={!net} value={o.asset} onChange={e=>change({...o,asset:e.target.value,quantity:'',index:''})}>
    <option value="">{t('선택하세요','Choose asset')}</option>{assets.map(s=><option key={s}>{s}</option>)}</select></label>
  </div>
  {net&&o.asset&&<small>{net.test?'TESTNET':'MAINNET'} · {token?token.address:t('기본 자산','Native asset')} · {token?.decimals??18} {t('자리','decimals')}</small>}
  {field('recipient',t('수취 주소','Recipient'),'0x…')}
  <div className="nx-pair">
  {field('quantity',t('주문 수량','Expected amount'),'0.00')}
  {token&&field('index',t('로그 순번 · 10진수','Log index · decimal'),'0')}
  </div>
  {field('hash',t('거래 해시','Transaction hash'),'0x…')}
  <div id="input-tip" role="status" data-field={input??mismatch??'READY'}>
   {input?tips[input]:mismatch?reason(mismatch,ko):loaded?t('원자료 입력 형식을 확인했습니다. 아래 대조 결과를 확인하세요.','Format checked. Review the comparison below.'):t('입력 형식 확인 완료. 아래에서 파일을 선택하세요.','Format checked. Choose a file below.')}
  </div>
 </section>;
}
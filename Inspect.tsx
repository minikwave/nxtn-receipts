import {useRef,useState} from 'react';
import {fmt} from './src/lib/v2/engine';
import {uni,trades,validate,step,getTier,assess,packet,reopen,type Input} from './src/lib/v2/inspection';
import './inspect.css';

type TierView=Extract<Input,{kind:'tiers'}>;
const start:TierView={kind:'tiers',reverse:false,block:uni.rows[0].height,amount:uni.rows[0].amount,floor:''};
const first:Input={kind:'receipt',tx:trades[1].tx};
function kst(value:number){
 return new Date(value*1000+9*3600000).toISOString().slice(11,19)
}
const shown=(n:string)=>fmt(BigInt(n)).replace(/(\.\d{6})\d+$/,'$1');
const digits=(s:string)=>BigInt(s).toLocaleString('en-US');
type Translate=(k:string,e:string)=>string;

function QuotesView({s,t,set}:{s:TierView,t:Translate,set:(s:Input)=>void}){
 const row=getTier(s),rows=(s.reverse?uni.reverse:uni.rows),sizes=rows.filter(x=>x.height===s.block);
 const input=s.reverse?'USDT':'WBNB',output=s.reverse?'WBNB':'USDT';
 const calc=(()=>{try{return assess(row,s.floor)}catch{return null}})();
 const m=assess(row,'');
 const route=(isA:boolean)=>{
  const high=m.lead===(isA?'A':'B'),f=isA?'0.05%':'0.30%',pass=isA?calc?.aPass:calc?.bPass;
  return <article className={high?'i-winner':''}>
   <div className="i-push"><b>{f} {t('풀','pool')}</b>{high&&<span className="i-label">{t('수령 견적이 더 큼','Higher quote')}</span>}</div>
   <strong>{shown(isA?row.aWei:row.bWei)} <small>{output}</small></strong>
   {pass!=null&&<div className={pass?'i-ok':'i-low'}>{pass?t('기준 충족','Meets minimum'):t('기준 미달','Below minimum')}</div>}
  </article>
 };
 return <>
 <section className="i-panel">
  <div className="i-push"><h2>Uniswap V3</h2><span>USDT · Binance-Peg · BSC</span></div>
  <div className="i-options">
   <label>{t('저장 시점 · 한국 시간','Recorded time · KST')}<select value={s.block} onChange={e=>set({...s,block:Number(e.target.value)})}>
   {uni.reverse.map(x=><option key={x.height} value={x.height}>{kst(Date.parse(x.utc)/1000)}　#{x.height}</option>)}</select></label>
   <label>{t('교환 방향','Direction')}<select value={s.reverse?'r':'f'} onChange={e=>{const reverse=e.target.value==='r';set({...s,reverse,amount:reverse?'100':'0.01',floor:''})}}>
   <option value="f">WBNB → USDT</option><option value="r">USDT → WBNB</option></select></label>
  </div>
  <div className="i-push"><b>{t('입력 수량','Input amount')} · {input}</b>{s.reverse&&<span>{t('역방향은 한 수량만 저장했습니다.','One size recorded in this direction.')}</span>}</div>
  <div className="i-sizes">{sizes.map(x=><button aria-pressed={s.amount===x.amount} key={x.amount} onClick={()=>set({...s,amount:x.amount,floor:''})}>{x.amount}</button>)}</div>
  <div aria-live="polite">
   <div className="i-grid">{route(true)}{route(false)}</div>
   <p className="i-spread">{t('예상 수령량 차이','Quoted difference')}　<b>{shown(String(m.delta))} {output}</b> <span>({String(m.gapBps100/100n)}.{String(m.gapBps100%100n).padStart(2,'0')} bp)</span></p>
  </div>
  <div className="i-threshold"><label>{t('내 최소 수령량','My minimum output')} · {output}
   <input value={s.floor} inputMode="decimal" maxLength={30} placeholder={t('선택 입력','Optional')} autoComplete="off" aria-invalid={!calc} onChange={e=>set({...s,floor:e.target.value})}/></label>
   <button onClick={()=>set({...s,floor:s.floor?'':fmt((m.a+m.b)/2n)})}>{s.floor?t('지우기','Clear'):t('중간값 적용','Use midpoint')}</button>
  </div>
  {!calc&&<div role="alert" className="i-low">{t('0보다 큰 숫자를 입력하세요. 정수는 7자리, 소수는 18자리까지 가능합니다.','Use a positive number with up to 7 whole and 18 fractional digits.')}</div>}
  <p>{t('풀 수수료와 수량별 가격 영향을 반영한 저장 견적입니다. 가스비는 제외했습니다. 표시값은 소수점 6자리까지 자르고 기준 충족 여부는 전체 자릿수로 계산합니다.','Saved quotes include pool fees and price impact. Gas is excluded. Values are truncated to six decimals for display. The minimum uses full precision.')}</p>
 </section>
 <section className="i-panel">
  <h2>{t('수량별 비교','Compare input sizes')}</h2>
  <p>{t('두 견적의 차이를 더 큰 견적으로 나눴습니다. 1bp는 0.01%입니다.','The gap is relative to the larger quote. One bp is 0.01%.')}</p>
  <div className="i-ladder">
   {sizes.map(x=>{const item=assess(x,'');const color=item.lead==='A'?'a':'b';const v=Number(item.gapBps100)/100;
    return <button key={x.amount} aria-pressed={x.amount===s.amount} onClick={()=>set({...s,amount:x.amount,floor:''})}>
    <b>{x.amount} {input}</b><span className="i-track"><i className={color} style={{width:Math.min(100,v/20)+'%'}}/></span>
    <span>{item.lead==='A'?'0.05%':item.lead==='B'?'0.30%':'='}　{v.toFixed(2)} bp</span></button>})}
  </div>
  <p>{t('색은 수령량이 큰 풀을, 막대 길이는 견적 차이를 나타냅니다. 눈금은 0~2,000bp입니다.','Color marks the pool with higher output. Bars show the gap on a 0–2,000 bp scale.')}</p>
  <details><summary>{t('원본 수치와 풀 주소','Full values and pool addresses')}</summary>
   <p>{t('블록','Block')} #{row.height}<code>{row.hash}</code></p>
   <p>0.05% · {fmt(m.a)} {output}<code>{uni.poolA}</code></p>
   <p>0.30% · {fmt(m.b)} {output}<code>{uni.poolB}</code></p>
   <p>{t('출처','Sources')} · PublicNode / Nodeflare</p>
  </details>
 </section>
 </>
}
function ReceiptView({s,t,set}:{s:Extract<Input,{kind:'receipt'}>,t:Translate,set:(s:Input)=>void}){
 const r=validate(trades.find(x=>x.tx===s.tx)!);
 let price=BigInt(r.initial),total=0n;
 for(const event of r.entries){
  const result=step(price,BigInt(r.liquidity),BigInt(event.input));price=result.next;total+=result.out
 }
 const sequential=String(BigInt(r.output)-total);
 return <>
 <section className="i-panel">
  <div className="i-push"><h2>PancakeSwap V3 · 0.05%</h2><span>slisBNB → WBNB</span></div>
  <div className="i-sizes">{trades.map((v,i)=><button key={v.tx} aria-pressed={v.tx===r.tx} onClick={()=>set({kind:'receipt',tx:v.tx})}>{t('거래','Tx')} {i+1} · {v.entries.length}{t('회 교환',v.entries.length===1?' swap':' swaps')}</button>)}</div>
  <div className="i-push"><b>#{r.height}</b><span>{kst(r.time)} KST</span></div>
  <div className="i-grid i-raw">
   <article><b>{t('풀로 들어간 수량','Pool input')} · slisBNB</b><strong>{fmt(BigInt(r.input))}</strong></article>
   <article className="i-winner"><b>{t('풀에서 나간 수량','Pool output')} · WBNB</b><strong>{fmt(BigInt(r.output))}</strong></article>
  </div>
  <p>{t('중계 경로가 있는 공개 거래입니다. 풀 지급량으로 최종 수취액을 알 수 없습니다. 거래 전체의 가스비는 한 번만 표시합니다.','This public transaction uses intermediaries. Pool output cannot establish the final recipient’s proceeds. Gas is shown once for the entire transaction.')}</p>
  <b>{t('전체 가스비','Total gas cost')}　{fmt(BigInt(r.txGasWei))} BNB</b>
 </section>
 <section className="i-panel">
  <h2>{t('직전 블록에서 세 가지 방식으로 재계산','Three reconstructions from the parent block')}</h2>
  <p>{t('실제 풀 지급량에서 각 계산값을 뺀 차이입니다. 1wei는 10⁻¹⁸ WBNB입니다.','Each difference is observed pool output minus the estimate. One wei equals 10⁻¹⁸ WBNB.')}</p>
  <div className="i-model"><span>{t('매번 초기 가격으로 계산','Reset for each swap')}</span><b>{digits(r.vsIndependent)} wei</b></div>
  <div className="i-model"><span>{t('수량을 합쳐 한 번에 계산','Quote total input once')}</span><b>{digits(r.vsJoint)} wei</b></div>
  <div className="i-model i-ok"><span>{t('교환마다 가격과 반올림 반영','Update price and round per swap')}</span><b>{digits(sequential)} wei</b></div>
  <p>{t('직전 블록의 가격과 유동성에서 출발했습니다. 두 거래 모두 가격 구간과 유동성이 유지되어 교환 순서대로 재현할 수 있었습니다. 이 계산은 사후 검산이며 주문 전 견적이나 미래 결과를 보장하지 않습니다.','The price tick and liquidity stayed constant in both samples. The sequential calculation uses parent-block state. This retrospective check cannot establish a prior user quote or predict a future result.')}</p>
  <details><summary>{t('교환별 입력과 지급량','Inputs and outputs by event')}</summary>
   {r.entries.map(x=><div key={x.index} className="i-event">
    <b>#{x.index} · {x.nextAction==='WBNB_WITHDRAWAL_LOG'?t('WBNB 해제 기록','WBNB withdrawal log'):t('다른 풀로 이동','Transfer to another pool')}</b>
    <code>{fmt(BigInt(x.input))} slisBNB → {fmt(BigInt(x.output))} WBNB</code>
    <small>{t('독립 계산과의 차이','Difference from separate quote')} {digits(x.vsIndependent)} wei</small></div>)}
  </details>
  <details><summary>{t('거래 해시와 검산 근거','Transaction and replay details')}</summary>
   <p>#{r.parent} → #{r.height} · PublicNode / Nodeflare<code>{r.tx}</code></p>
   <p>{t('풀','Pool')}<code>{r.pool}</code></p>
   <p>Tick {r.tick} · {t('유동성','Liquidity')}<code>{r.liquidity}</code></p>
   <p>{t('독립 견적 합계','Sum of separate quotes')}　{fmt(BigInt(r.independent))} WBNB<br/>{t('통합 견적','Combined quote')}　{fmt(BigInt(r.joint))} WBNB</p>
  </details>
 </section>
 </>
}
export default function Inspect({ko,standalone=false}:{ko:boolean,standalone?:boolean}){
 const t:Translate=(k,e)=>ko?k:e;
 const [sel,choose]=useState<Input>(start),[notice,status]=useState<'ok'|'bad'|'busy'|''>('');
 const id=useRef(0);
 function change(s:Input){id.current++;status('');choose(s)}
 const data=(()=>{try{return packet(sel)}catch{return null}})();
 function download(){
  if(!data)return;
  const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='NXTN-'+(sel.kind==='tiers'?sel.block+'-'+sel.amount:sel.tx.slice(0,12))+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
 }
 async function read(f:File){
  const n=++id.current;status('busy');
  try{if(f.size>=24000)throw Error('SIZE');const v=reopen(await f.text());if(n===id.current){choose(v);status('ok')}}
  catch{if(n===id.current)status('bad')}
 }
 return <main className="nx-home i26">
  <div className="nx-kicker">NXTN ENGINE　/　BSC　·　2026.12.16</div>
  <h1>{t('풀 견적과 교환 기록','Pool quotes and swaps')}</h1>
  <p>{t('두 풀의 견적을 비교하거나, 이미 끝난 거래가 풀에 남긴 기록을 검산하세요. 지갑이나 네트워크 연결 없이 작동합니다.','Compare two historical pool quotes or check the math behind recorded swaps. No wallet or RPC connection is used.')}</p>
  <div className="i-menu"><button aria-pressed={sel.kind==='tiers'} onClick={()=>change(start)}>{t('수량별 견적','Pool quotes')}</button>
   <button aria-pressed={sel.kind==='receipt'} onClick={()=>change(first)}>{t('교환 기록 검산','Swap replay')}</button></div>
  {sel.kind==='tiers'?<QuotesView s={sel} t={t} set={change}/>:<ReceiptView s={sel} t={t} set={change}/>}
  <section className="i-panel">
   <h2>{t('검토 결과 보관','Save this review')}</h2>
   <p>{t('이 화면에서 저장한 원본 JSON만 다시 열 수 있습니다. 파일은 기기에서 대조합니다.','Reopen an unedited JSON exported here. Files are checked on your device.')}</p>
   <div className="i-sizes"><button className="i-save" disabled={!data||notice==='busy'} onClick={download}>{t('JSON 저장','Save JSON')}</button>
   <label className="i-load">{t('다시 열기','Reopen file')}<input type="file" accept=".json,application/json" onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void read(f)}}/></label></div>
   <div role="status" className={notice==='bad'?'i-low':'i-ok'}>{notice==='ok'?t('저장 표본과 계산값이 일치합니다.','Matches the saved data and calculation.'):notice==='bad'?t('파일을 확인할 수 없어 기존 화면을 유지했습니다.','Could not verify the file. The previous selection is unchanged.'):notice==='busy'?t('대조 중','Checking file'):''}</div>
   <p>{t('모든 자료는 BSC 과거 관측값입니다. NEXTON 고객 주문, 거래량, 수익 및 예치액으로 집계하지 않습니다.','These historical examples do not establish NEXTON orders, volume, earnings or deposits.')}</p>
  </section>
  {!standalone&&<a href={'/quotes'+(ko?'?lang=ko':'')}>{t('slisBNB 최근 블록 조회','Recent slisBNB quotes')} →</a>}
 </main>
}

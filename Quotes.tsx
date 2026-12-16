import {useRef,useState,useEffect} from 'react';
import {lots,lookup,adjusted,toReview,fresh,paths,sources,manager,type Lot,type Snapshot} from './src/lib/v2/quote-live';
import {archived} from './src/lib/v2/quote-archive';
import {fmt} from './src/lib/v2/engine';
import './quotes.css';
const zero=['0','0','0'];
const shown=(v:bigint)=>v>=1000000000000n?String(v/10n**18n)+'.'+String(v%10n**18n).padStart(18,'0').slice(0,6):fmt(v);
export default function Quotes({ko,archiveOnly=false}:{ko:boolean,archiveOnly?:boolean}){
 const t=(k:string,e:string)=>ko?k:e;
 const [size,setSize]=useState<Lot>('1'),[mode,setMode]=useState<'archive'|'rpc'>('archive');
 const [got,setGot]=useState<Snapshot>(),[err,setErr]=useState(''),[step,setStep]=useState(0);
 const [gas,setGas]=useState(zero),[stress,setStress]=useState(0),[clock,tick]=useState(Date.now);
 const current=useRef<AbortController|undefined>(undefined);
 const sample=archived.find(q=>q.size===size)!;
 const isLive=mode==='rpc';
 const stale=!!(isLive&&got&&!fresh(got,clock));
 const s=isLive?(stale?undefined:got):sample;
 const stages=['',t('BSC의 두 블록 높이를 조회합니다','Checking both BSC heads'),t('블록과 기준 환산값을 확인합니다','Checking the block and conversion'),t('세 풀에서 같은 수량을 대조합니다','Comparing the same input in three pools'),t('블록 해시를 다시 확인합니다','Rechecking the block hash')];
 useEffect(()=>()=>current.current?.abort(),[]);
 useEffect(()=>{
  if(!isLive||!got)return;
  const update=()=>tick(Date.now()),id=setInterval(update,1000);
  document.addEventListener('visibilitychange',update);
  return()=>{clearInterval(id);document.removeEventListener('visibilitychange',update)}
 },[got,isLive]);
 function clear(){
  current.current?.abort();current.current=undefined;setStep(0);setErr('');setGot(undefined);
 }
 function select(n:Lot){clear();setSize(n);setGas(zero);setStress(0)}
 function back(){select(size);setMode('archive')}
 async function load(){
  if(archiveOnly||current.current)return;
  clear();setMode('rpc');setGas(zero);setStress(0);
  const ctrl=new AbortController();current.current=ctrl;
  try{
   const item=await lookup(size,{signal:ctrl.signal,progress:k=>{if(ctrl===current.current)setStep(k)}});
   if(ctrl===current.current){tick(Date.now());setGot(item)}
  }catch(e){
   if(ctrl===current.current)setErr(e instanceof Error?e.message:'error')
  }finally{if(ctrl===current.current){current.current=undefined;setStep(0)}}
 }
 let result:ReturnType<typeof adjusted>|undefined;
 try{if(s)result=adjusted(s,gas,stress)}catch{/* do not reuse prior values */}
 const valid=result?.rows.filter(x=>x.after!==null).length??0;
 function download(){
  if(!s||!result)return;
  if(isLive&&!fresh(s)){tick(Date.now());return}
  const file=new Blob([JSON.stringify(toReview(s,gas,stress,mode),null,2)],{type:'application/json'});
  const url=URL.createObjectURL(file),a=document.createElement('a');a.href=url;
  a.download='NXTN-'+mode+'-'+s.height+'-'+s.size+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
 }
 return <main className="nx-home q25">
  <div className="q-label"><b>NXTN ENGINE</b>　/　BNB SMART CHAIN</div>
  <h1>{t('교환할 수량에 따라 달라지는 견적','Compare quotes by size')}</h1>
  <p>{t('slisBNB를 WBNB로 바꾸는 세 풀을 같은 블록에서 비교합니다. 표준 상환은 기다려야 하므로 별도로 표시합니다.','Compare three pools for slisBNB to WBNB at one block. Standard redemption has a waiting period and is shown separately.')}</p>
  <section className="q-controls">
   <div className="q-between"><label htmlFor="q-size">{t('교환할 수량','Input amount')}</label>
   <button className="q-reset" onClick={()=>{select('1');setMode('archive')}}>{t('초기화','Reset')}</button></div>
   <div className="q-line">
    <select id="q-size" value={size} onChange={e=>select(e.target.value as Lot)}>{lots.map(n=><option key={n} value={n}>{n} slisBNB</option>)}</select>
    <div className="q-fast">{(['1','1.25','5','25'] as const).map(n=><button key={n} aria-pressed={size===n} onClick={()=>select(n)}>{n}</button>)}</div>
   </div>
   {!archiveOnly&&<><div className="q-consent">{t('직접 조회를 누르면 PublicNode와 Nodeflare가 접속 IP와 선택한 수량을 포함한 공개 조회 요청을 받습니다. 지갑은 연결하지 않습니다.','On request, PublicNode and Nodeflare receive your IP and public queries including your size. No wallet connection.')}</div>
   <div className="q-line">
    {step?<button className="q-primary" onClick={clear}>{t('조회 중지','Cancel lookup')}</button>:<button className="q-primary" onClick={load}>{t('최근 블록 직접 조회','Check a recent block')}</button>}
    {isLive&&<button onClick={back}>{t('저장 표본 보기','Show archive')}</button>}
   </div></>}
  </section>
  <div aria-live="polite">
  {step>0&&<div className="q-status">{step} / 4　{stages[step]}…</div>}
  {err&&<div className="q-hold" role="alert">{['lag','stale','block','mismatch','format','pool','quote','chain','unit','rate'].includes(err)?t('블록이나 견적이 검증 조건에 맞지 않아 결과를 보류합니다.','Block or quote checks failed. Results withheld.'):t('두 조회처의 응답을 모두 확인하지 못했습니다. 잠시 후 다시 조회하거나 저장 표본을 선택하세요.','Both sources are required. Retry later or choose the archive.')} <small>{/^[a-z]{2,10}$/.test(err)?err:''}</small></div>}
  {stale&&<div className="q-hold" role="status">{t('블록 시각이 2분 이상 지났거나 기기 시각과 맞지 않습니다. 새로 조회하세요.','Block age exceeds two minutes or device time disagrees. Request a new quote.')}</div>}
  {isLive&&!step&&!s&&!err&&!stale&&<div className="q-status">{t('선택한 수량으로 다시 조회하세요.','Request the selected amount again.')}</div>}</div>
  {s&&<>
   <div className="q-info"><span>{isLive?t('직접 조회 · 미확정','RPC · unfinalized'):t('저장 표본','Archived sample')}</span>
    <span>#{s.height}　·　{new Date((s.time+(ko?32400:0))*1000).toISOString().slice(0,19).replace('T',' ')} {ko?'KST':'UTC'}</span></div>
   {result?<section className="q-result">
    <div className="q-between"><h2>{t('즉시 교환 견적','Swap quotes')}</h2><b>{valid} / 3 {t('비교 가능','comparable')}</b></div>
    <div className="q-summary">{result.diff===null?t('비교할 수 있는 풀이 부족합니다.','Too few comparable pools.'):result.diff===0n?t('가장 큰 두 수령량이 같습니다.','The two highest amounts are equal.'): <>{t('상위 두 견적의 차이','Gap between top two')} <strong>{shown(result.diff)} WBNB</strong></>}</div>
    {result.rows.map(({path,after,held,quoted})=><div key={path.id} className={'q-pool '+(result.best===path.id?'q-lead':'')}>
     <div><span className={'q-dot '+path.id}></span><b>{path.venue}</b> <span className="q-fee">{(path.fee/10000).toFixed(2)}%</span></div>
     <div className="q-value">{after===null?<strong className="q-warn">{t('비교 보류','Withheld')}</strong>:<><strong>{shown(after)}</strong> WBNB</>}</div>
     {after!==null&&result.best===path.id&&<small>{t('이 조건에서 예상 수량이 가장 큼','Highest output under these assumptions')}</small>}
     {after!==null&&after!==quoted&&<small>{t('조정 전','Original')} {shown(quoted!)} WBNB</small>}
     {held&&<small className="q-warn">{held==='limit'?t('가격 하한에 도달해 전량 교환을 확인할 수 없습니다.','Price limit reached. Full input consumption is unclear.'):t('가정한 비용을 빼면 남는 금액이 없습니다.','Costs meet or exceed output.')}</small>}
    </div>)}
    <p>{t('풀 수수료와 수량에 따른 가격 영향은 반영됐습니다. 가스비와 추가 가격 변동은 아래에서 가정할 수 있습니다. 실제 체결액이나 이익을 뜻하지 않습니다.','Pool fees and price impact are included. Optional costs below are assumptions. No execution or realized profit is shown.')}</p>
   </section>:<div className="q-hold" role="alert">{t('가스비는 0 이상의 숫자로 소수점 아래 18자리까지 입력하세요.','Enter non-negative gas amounts with up to 18 decimals.')}</div>}
   <section className="q-redeem">
    <div className="q-between"><h2>{t('Lista 표준 상환','Lista standard redemption')}</h2><b>{t('안내상 7~15일','Guide · 7–15 days')}</b></div>
    <div>{t('같은 블록의 환산 기준','Same-block conversion')}　<strong>{shown(BigInt(s.rate))} BNB</strong></div>
    <p>{t('상환 계약의 환산값입니다. 대기 중 변동, 수수료, 출금 가능 시점과 실수령액은 미확인입니다. WBNB 교환 순위에서 제외합니다.','The contract returns a reference rate. Timing, fees and final proceeds remain uncertain. Excluded from WBNB rankings.')}</p>
    {!archiveOnly&&<a href="https://docs.bsc.lista.org/user-guide/liquid-staking-slisbnb/redeem-bnb-from-slisbnb" target="_blank" rel="noreferrer">{t('Lista 상환 안내','Lista redemption guide')} ↗</a>}
   </section>
   <details className="q-detail"><summary>{t('가스비와 추가 가격 하락 가정','Model gas and additional price decline')}</summary>
    <p>{t('0은 비용 제외입니다. BNB와 WBNB는 1대1로 계산하고 래핑 비용은 제외합니다. 수량을 바꾸거나 새로 조회하면 가정이 초기화됩니다.','Zero excludes gas. BNB and WBNB use parity with no wrapping charge. Size changes and new lookups reset assumptions.')}</p>
    <div className="q-inputs">{paths.map((path,i)=><label key={path.id}>{path.venue.split(' ')[0]} {(path.fee/10000).toFixed(2)}% · BNB<input inputMode="decimal" value={gas[i]} maxLength={26} onChange={e=>{const next=[...gas];next[i]=e.target.value;setGas(next)}}/></label>)}</div>
    <label>{t('모든 교환 경로에 추가 하락 적용','Additional decline for every swap')}　{(stress/100).toFixed(2)}%<input type="range" value={stress} min="0" max="500" onChange={e=>setStress(Number(e.target.value))}/></label>
    <button onClick={()=>{setGas(zero);setStress(0)}}>{t('비용 가정 지우기','Clear costs')}</button>
   </details>
   <details className="q-detail"><summary>{t('계산 근거와 원본 수치','Evidence and exact values')}</summary>
    <p>{t('수량은 소수 6자리에서 끊어 표시하며 계산은 18자리 단위입니다. 두 곳의 헤더와 풀 응답을 대조했습니다. 원본 JSON은 주문이나 전송 영수증으로 사용할 수 없습니다.','Display truncates to six decimals. Computation uses integer atoms. Block headers and quote results are cross-checked. This export does not prove a transfer.')}</p>
    <code>{sources.join(' · ')}<br/>{s.hash}</code>
    {paths.map(path=><p key={path.id}>{path.venue} {(path.fee/10000).toFixed(2)}% · {s.values[path.id]===null?'—':fmt(BigInt(s.values[path.id]!))+' WBNB'}<br/><code>{path.pool}</code></p>)}
    <p>Lista · {fmt(BigInt(s.rate))} BNB<br/><code>{manager}</code></p>
   </details>
   <div className="q-line"><button onClick={download} disabled={!result}>{t('비교 JSON 저장','Save quote JSON')}</button>
   {!archiveOnly&&<a href={'/inspect'+(ko?'?lang=ko':'')}>{t('풀별 견적과 교환 기록','Compare pools and swaps')} →</a>}
   {!archiveOnly&&<a href={'/engine'+(ko?'?lang=ko':'')}>{t('과거 두 풀 비교','Two-pool archive')} →</a>}</div>
  </>}
  </main>
}

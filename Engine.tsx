import {useRef,useState} from 'react';
import {samples} from './src/lib/v2/engine-samples';
import {compare,fmt,exportReplay,reopen,type Costs} from './src/lib/v2/engine';
import './engine.css';
const initial:Costs={gasA:'0',gasB:'0',stress:0};
const short=(n:bigint)=>{
 const a=n<0n?-n:n;
 if(a>0n&&a<10n**12n)return fmt(n);
 return (n<0n?'−':'')+(a/10n**18n).toString()+'.'+(a%10n**18n).toString().padStart(18,'0').slice(0,6)
};
export default function Engine({ko,standalone=false}:{ko:boolean,standalone?:boolean}){
 const t=(k:string,e:string)=>ko?k:e;
 const seq=useRef(0);
 const [i,setI]=useState(0),[c,setC]=useState(initial),[notice,setNotice]=useState(''),[bad,setBad]=useState(false);
 const p=samples[i],stamp=p.a.utc.slice(0,19).replace('T',' '),heights=[...new Set(samples.map(r=>r.a.height))];
 const sizes=samples.filter(r=>r.a.height===p.a.height);
 let vals;
 if(!bad){try{vals=compare(p,c)}catch{/* Exclude stale computation until inputs pass. */}}
 const v=vals;
 function change(index:number,costs:Costs=initial){
  seq.current++;setBad(false);setNotice('');setI(index);setC(costs)
 }
 // Edits supersede in-flight reads and start a fresh local calculation.
 function edit(costs:Costs){change(i,costs)}
 async function read(f:File){
  const rev=++seq.current;setBad(true);setNotice(t('기록을 확인하고 있습니다.','Checking the record.'));
  try{
   if(f.size>16384)throw Error();
   const {index,costs}=reopen(await f.text(),samples);
   if(rev!==seq.current)return;
   change(index,costs);setNotice(t('저장한 입력과 계산 결과가 이 버전의 표본과 일치합니다.','Inputs and results match a snapshot in this version.'))
  }catch{if(rev===seq.current)setNotice(t('기록이 일치하지 않습니다. 다른 파일을 열거나 현재 표본의 비용을 다시 입력하세요.','Record mismatch. Open another file or edit costs to recalculate this sample.'))}
 }
 function save(){
  if(!v)return;
  const file=new Blob([JSON.stringify(exportReplay(p,c),null,2)],{type:'application/json'});
  const u=URL.createObjectURL(file),e=document.createElement('a');e.href=u;e.download='NXTN-'+p.id+'.json';e.click();setTimeout(()=>URL.revokeObjectURL(u),1000)
 }
 const hasCost=!!v&&(v.gasA>0n||v.gasB>0n||c.stress!==0);
 const full=!!v&&v.delta!==0n&&short(v.netA)===short(v.netB);
 return <main className="nx-home en24">
  <div className="en-meta"><span>NXTN ENGINE　/　BSC 56</span><span>{t('저장된 블록 · 읽기 전용','Archived blocks · Read only')}</span></div>
  <h1>{t('두 풀의 교환 견적 비교','Compare two pool quotes')}</h1>
  <p>{t('같은 시점에 같은 수량의 slisBNB를 WBNB로 교환하는 두 경로입니다. 과거 조회 결과를 이 기기에서 다시 계산합니다.','Compare identical slisBNB inputs for WBNB at the same historical block. All calculations run on this device.')}</p>
  {!standalone&&<a href={'/quotes'+(ko?'?lang=ko':'')}>{t('최근 블록과 표준 상환 비교','Compare recent quotes and redemption')} →</a>}
  <div className="en-form">
    <label>{t('BSC 블록','BSC block')}<select value={p.a.height} onChange={e=>{const n=Number(e.target.value);const idx=samples.findIndex(z=>z.a.height===n&&z.a.amount===p.a.amount);change(idx>=0?idx:samples.findIndex(z=>z.a.height===n))}}>
      {heights.map(n=><option key={n} value={n}>#{n}</option>)}</select></label>
    <label>{t('교환 수량','Input amount')}<select value={p.id} onChange={e=>change(samples.findIndex(q=>q.id===e.target.value))}>
      {sizes.map(r=><option key={r.id} value={r.id}>{fmt(BigInt(r.a.amount))} slisBNB</option>)}</select></label>
  </div>
  <div className="en-stamp">{stamp} UTC　·　{t('조회처','RPC sources')} {p.a.providers.length}　·　{t('총 비교 표본','Saved pairs')} {samples.length}</div>
  {notice&&<div role="status" className="en-status">{notice}</div>}
  {v?<section aria-live="polite" className={full?"en-answer en-precise":"en-answer"}>
   <div className="en-top"><strong>{hasCost?t('가정한 비용을 반영한 차이','Difference under assumptions'):t('가스비 반영 전 견적 차이','Quoted difference before gas')}</strong>
    <b>{v.delta===0n?t('차이 없음','Equal'):v.delta>0n?t('B가 더 큼','B is higher'):t('A가 더 큼','A is higher')}</b></div>
   <div className="en-num">{short(v.delta<0n?-v.delta:v.delta)} <small>WBNB</small></div>
   {full&&<p>{t('소수 6자리까지 같아 두 풀의 비용 반영 수량을 끝자리까지 표시합니다.','The first six decimal places match. Both net amounts are shown at full precision.')}</p>}
   <div className="en-cards">{[p.a,p.b].map((r,j)=>{
    const n=j?v.netB:v.netA,win=n>(j?v.netA:v.netB);
    return <div className={win?'en-win':''} key={r.pool}>
     <div className="en-pool"><b>{j?'B':'A'}</b>{r.venue} · {(r.fee/10000).toFixed(2)}%</div>
     <strong>{full?fmt(n):short(n)}</strong> WBNB
     <div className="en-bar"><span style={{width:String(Number(100000n*n/(v.netB>v.netA?v.netB:v.netA))/1000)+'%'}}/></div>
     <small>{t('원 견적','Original')} {short(j?v.qb:v.qa)}</small></div>
   })}</div>
   <p>{t('두 풀의 수수료와 현재 가격 충격은 견적에 포함됩니다. 차이는 체결 수익이나 왕복 차익이 아닙니다.','Pool fees and price impact are already reflected. The difference is between two alternatives, with no completed trade or round trip.')}</p>
  </section>:<div className="en-error" role="alert">{t('비교 보류 · 파일 또는 가스비를 확인하세요. 잔여 수량이 양수여야 합니다.','Comparison paused. Check the file and gas assumptions. Outputs must be positive.')}</div>}
  <section className="en-adjust">
   <div className="en-top"><h2>{t('비용이 더 든다면','What if costs rise?')}</h2><button className="en-ghost" onClick={()=>change(0)}>{t('초기화','Reset')}</button></div>
   <p>{t('기본값 0은 가스비를 제외한다는 뜻입니다. BNB와 WBNB를 1대1로 가정하며 래핑 비용은 포함하지 않습니다.','Zero excludes gas. Assumes BNB and WBNB at parity, with wrapping costs excluded.')}</p>
   <div className="en-form">{(['gasA','gasB'] as const).map((s,j)=><label key={s}>{j?'B':'A'} · {t('가스비 가정','Assumed gas')} (BNB)<input type="text" inputMode="decimal" maxLength={26} value={c[s]} onChange={e=>edit({...c,[s]:e.target.value})}/></label>)}</div>
   <label className="en-slider">{t('B 견적의 추가 하락 가정','Additional decline in B')} <b>{(c.stress/100).toFixed(2)}%</b><input type="range" min="0" max="500" step="1" value={c.stress} onChange={e=>edit({...c,stress:Number(e.target.value)})}/></label>
   <div className="en-actions">{[0,10,35,100].map(n=><button key={n} aria-pressed={n===c.stress} onClick={()=>edit({...c,stress:n})}>{(n/100).toFixed(2)}%</button>)}</div>
  </section>
  {v&&<details className="en-source"><summary>{t('원본 수치와 계산 근거','Full precision and sources')}</summary>
   <p>{t('기본 표시는 소수 6자리입니다. 계산은 소수 18자리 정수 단위로 수행합니다.','The default display truncates to six decimals. Calculations use 18-decimal integer units.')}</p>
   <dl>{([['A',v.qa,v.gasA,0n,v.netA],['B',v.qb,v.gasB,v.lossB,v.netB]] as const).map(([k,q,g,l,n])=><div key={k}><dt>{k} · WBNB</dt><dd>{fmt(q)} − {fmt(g)} − {fmt(l)} = {fmt(n)}</dd></div>)}
   <dt>B − A · WBNB</dt><dd>{fmt(v.delta)}</dd>
   <dt>{t('조회처','RPC sources')}</dt><dd>{p.a.providers.join(' · ')}</dd>
   <dt>{t('블록 해시','Block hash')}</dt><dd>{p.a.block}</dd>
   <dt>slisBNB → WBNB</dt><dd>{p.a.assetIn} → {p.a.assetOut}</dd><dt>Pool A / B</dt><dd>{p.a.pool}<br/>{p.b.pool}</dd>
   <dt>{t('자료 목록의 SHA-256','Source manifest SHA-256')}</dt><dd>{p.a.rawSha}</dd></dl>
  </details>}
  <div className="en-actions"><button disabled={!v} onClick={save}>{t('비교 JSON 저장','Save comparison')}</button>
    <label className="en-load">{t('저장한 JSON 열기','Open saved JSON')}<input type="file" accept=".json,application/json" onChange={e=>{const f=e.currentTarget.files?.[0];e.currentTarget.value='';if(f)void read(f)}}/></label>
    {!standalone&&<a href={'/orders'+(ko?'?lang=ko':'')}>{t('전송 후 주문 대조','Review transfers')} →</a>}</div>
  <p className="en-note">{t('지갑이나 서명 없이 사용합니다. 이 버전에서 제공하는 표본과 일치하는 파일만 다시 엽니다. 현재 시장 가격과 거래 가능 여부는 확인하지 않습니다.','No wallet or signature required. Reopens only matching snapshots in this build. Current market prices and execution availability are unknown.')}</p>
 </main>
}

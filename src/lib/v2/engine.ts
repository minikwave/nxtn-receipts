// NXTN 1.0. Replays fixed-block, exact-input quotations. All token arithmetic is in integer atoms.
export const model='nxtn.bsc.replay/1';
export const tokenIn='0xb0b84d294e0c75a6abe60171b70edeb2efd14a1b';
export const tokenOut='0xbb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c';
export type Row={
  source:string, venue:string, pool:string, fee:number, quoter:string, chain:number,
  height:number, block:string, utc:string, assetIn:string, assetOut:string, amount:string,
  result:string, rawSha:string, providers:string[], feeIncluded:boolean, impactIncluded:boolean
};
export type Pair={id:string,a:Row,b:Row};
export type Costs={gasA:string,gasB:string,stress:number};
const raw=/^[1-9]\d{0,77}$/;
const address=/^0x[0-9a-f]{40}$/;
const block=/^0x[0-9a-f]{64}$/;
function requireValid(test:unknown,why:string):asserts test{if(!test) throw Error(why)}
function uint(s:string){
 requireValid(typeof s==='string'&&raw.test(s)&&BigInt(s)<2n**256n,'amount');return BigInt(s)
}
export function atoms(s:string){
 requireValid(typeof s==='string'&&/^(?:0|[1-9]\d{0,6})(?:\.\d{1,18})?$/.test(s),'cost');
 const [w,d='']=s.split('.');return BigInt(w)*10n**18n+BigInt(d.padEnd(18,'0'));
}
export function fmt(n:bigint){
 const neg=n<0n;if(neg)n=-n;
 const s=n.toString().padStart(19,'0'),dec=s.slice(-18).replace(/0+$/,'');
 return (neg?'-':'')+s.slice(0,-18)+(dec?'.'+dec:'')
}
function check(r:Row){
 requireValid(r.chain===56,'chain');requireValid(r.assetIn===tokenIn&&r.assetOut===tokenOut,'unit');
 requireValid(block.test(r.block)&&!/^0x0+$/.test(r.block)&&Number.isSafeInteger(r.height)&&r.height>0,'block');
 requireValid(typeof r.utc==='string'&&Number.isFinite(Date.parse(r.utc))&&r.utc.endsWith('Z'),'time');
 requireValid(address.test(r.pool)&&address.test(r.quoter)&&!/^0x0+$/.test(r.pool)&&!/^0x0+$/.test(r.quoter),'pool');
 requireValid(typeof r.source==='string'&&r.source.length>0&&typeof r.venue==='string'&&r.venue.length>0&&
  /^[a-f0-9]{64}$/.test(r.rawSha)&&Array.isArray(r.providers)&&new Set(r.providers).size>=2,'source');
 requireValid(Number.isSafeInteger(r.fee)&&r.fee>0&&r.fee<1000000&&r.feeIncluded===true&&r.impactIncluded===true,'fee');
 uint(r.amount);uint(r.result);
}
export function compare(p:Pair,c:Costs){
 const {a,b}=p;check(a);check(b);
 requireValid(a.pool!==b.pool,'same');requireValid(a.amount===b.amount,'size');
 requireValid(a.height===b.height&&a.block===b.block&&a.utc===b.utc,'anchor');
 requireValid(Number.isSafeInteger(c.stress)&&c.stress>=0&&c.stress<=500,'stress');
 const qa=uint(a.result),qb=uint(b.result),gasA=atoms(c.gasA),gasB=atoms(c.gasB);
 const lossB=(qb*BigInt(c.stress)+9999n)/10000n;
 const netA=qa-gasA,netB=qb-lossB-gasB;
 requireValid(netA>0n&&netB>0n,'net');
 return {qa,qb,gasA,gasB,lossB,netA,netB,grossDelta:qb-qa,delta:netB-netA}
}
export function exportReplay(p:Pair,c:Costs){
 const v=compare(p,c);
 return {model,snapshot:p.id,quotePair:p,assumptions:{gasA:c.gasA,gasB:c.gasB,stress:c.stress},
  amountsWei:Object.fromEntries(Object.entries(v).map(([k,n])=>[k,String(n)])),
  purpose:'historical_quote_replay_only',executed:false,settled:false,externalUse:null,tvl:null};
}
// Replay only records distributed in this build. Never render claims from an arbitrary file.
function equal(a:unknown,b:unknown):boolean{
 if(a===b)return true;
 if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const x=a as Record<string,unknown>, y=b as Record<string,unknown>;
 return Object.keys(x).length===Object.keys(y).length&&Object.keys(x).every(k=>Object.hasOwn(y,k)&&equal(x[k],y[k]));
}
// A comparison file has integer literals only, with 18-place quantities stored as strings.
// Preserve key order while ignoring formatting and string escape style. After structural
// comparison, this catches duplicate properties and numbers rounded during parsing.
function replayTokens(text:string){
 return text.replace(/"(?:[^"\\]|\\.)*"/g,'""').replace(/[ \t\n\r]/g,'')
}
export function reopen(s:string,catalog:Pair[]){
 requireValid(typeof s==='string'&&s.length<=16384&&new TextEncoder().encode(s).length<=16384,'file');
 const f=JSON.parse(s), i=catalog.findIndex(p=>p.id===f?.snapshot);
 requireValid(i>=0&&f?.model===model,'snapshot');
 const c=f.assumptions as Costs;
 requireValid(equal(exportReplay(catalog[i],c),f),'tamper');
 requireValid(replayTokens(s)===replayTokens(JSON.stringify(f)),'ambiguous');
 return {index:i,costs:c}
}

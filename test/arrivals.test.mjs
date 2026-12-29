import assert from 'node:assert/strict'
import test from 'node:test'
import {rails,railOf,addressOn,tronToHex,hexToTron} from '../src/lib/v2/rails.ts'
import {checkPayouts,columns,countsOnly,fetchCall,keyOf,limits,look,needsAttention,parsePayouts,readTronscan,reportCsv,settle,summarize} from '../src/lib/v2/arrivals.ts'
import {sampleList} from '../src/lib/v2/arrivals-sample.ts'

const TRANSFER='0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'
const hash=n=>'0x'+n.toString(16).padStart(64,'0'),who=n=>'0x'+n.toString(16).padStart(40,'0')
const word=a=>'0x'+a.slice(2).padStart(64,'0')
const usdcOnBase=railOf('base').tokens[0].address
const T0=Date.parse('2026-01-02T00:00:00Z')
const log=([to,units,{from=who(1),token=usdcOnBase,topics=3}={}])=>({address:token,data:word('0x'+BigInt(units).toString(16)),
  topics:[TRANSFER,word(from),word(to),...(topics===4?[hash(9)]:[])]})
/** What an entry point records for the operations of smart accounts: how each ended, and why, when it says so. */
const ENTRY='0x4337084d9e255ff0702461cf8895ce9e3b5ff108'
const pad=x=>BigInt(x).toString(16).padStart(64,'0'),hex=s=>Buffer.from(s).toString('hex')
const ended=(n,{ok=false,why,at=ENTRY}={})=>[
  ...(why===undefined?[]:[{address:at,topics:['0x1c4fada7374c0a9ee8841fc38afe82932dc0f8e69012e927f061a8bae611a201',hash(n),word(who(1))],data:'0x'+pad(1)+pad(64)+pad(why.length/2)+why}]),
  {address:at,topics:['0x49628fd1471006c1482da88028e9ce4dbb080b815c9b0344d39e5a8e6ec1419f',hash(n),word(who(1)),word(who(2))],data:'0x'+pad(1)+pad(ok?1:0)+pad(9)+pad(9)}]
const sentence='08c379a0'+pad(32)+pad(38)+hex('ERC20: transfer amount exceeds balance').padEnd(128,'0')
/** The call of a wallet that asks the token for these transfers. */
const asks=(...wanted)=>'0x765e827f'+wanted.map(([to,units,{token=usdcOnBase,from}={}])=>pad(token)+pad(0)+(from?'23b872dd'+pad(from):'a9059cbb')+pad(to)+pad(units)).join('00'.repeat(28))
/** A node that knows these transactions. Every block is one minute after the one before. */
function chain(txs){
  return (method,[param])=>{
    if(method==='eth_getTransactionReceipt'){
      const tx=txs[param]
      return tx?{transactionHash:param,status:tx.failed?'0x0':'0x1',blockNumber:'0x'+(tx.block??1).toString(16),blockHash:hash(1000+(tx.block??1)),logs:[...(tx.moves??[]).map(log),...(tx.logs??[])]}:null
    }
    if(method==='eth_getTransactionByHash')return txs[param]?{hash:param,input:txs[param].input??'0x'}:null
    return {hash:hash(1000+Number(param)),timestamp:'0x'+(T0/1000+Number(param)*60).toString(16)}
  }
}
/** Both sources of Base show the same, every other network knows nothing, unless told otherwise. */
const calls=(txs,over={})=>async(source,method,params)=>{
  if(over[source.url])return over[source.url](method,params)
  if(railOf('base').sources.some(s=>s.url===source.url))return chain(txs)(method,params)
  return source.reads?{}:null
}
const list=(...rows)=>[columns.join(','),...rows].join('\n')
const base=(id,tx,to,sent,quoted='',at='')=>`${id},base,USDC,${hash(tx)},${to},${sent},${quoted},${at}`
async function check(text,txs,{over,now=T0+30*86_400_000}={}){
  const {rows,unread}=parsePayouts(text)
  assert.deepEqual(unread,[])
  return checkPayouts(rows,{call:calls(txs,over),now:()=>now})
}
const brief=r=>[r.row.n,r.verdict,r.arrived,r.detail]

test('addresses are read in the form each network writes them, with the checksum checked',()=>{
  // The hex form is what TronGrid returns for the contract that Tron's own site names in base58.
  assert.equal(tronToHex('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'),'0xa614f803b6fd780986a42c78ec9c7f77e6ded13c')
  assert.equal(hexToTron('0xa614f803b6fd780986a42c78ec9c7f77e6ded13c'),'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')
  assert.equal(tronToHex('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6u'),null)
  assert.equal(addressOn(railOf('tron'),'0xa614f803b6fd780986a42c78ec9c7f77e6ded13c'),null)
  assert.equal(addressOn(railOf('xdc'),'xdcD48B721a70cf80d54454a515c8b0caf1a12f5927'),'0xd48b721a70cf80d54454a515c8b0caf1a12f5927')
  assert.equal(addressOn(railOf('base'),'xdcd48b721a70cf80d54454a515c8b0caf1a12f5927'),null)
  assert.equal(addressOn(railOf('base'),'0x'+'0'.repeat(40)),null)
})
test('every network has two or more sources, all of different operators, and its own contracts',()=>{
  const owner=url=>new URL(url).host.split('.').slice(-2).join('.')
  for(const r of rails){
    assert.ok(r.sources.length>=2&&new Set(r.sources.map(s=>owner(s.url))).size===r.sources.length,r.name)
    const all=[...r.tokens,...r.lookalikes].map(t=>t.address)
    assert.equal(new Set(all).size,all.length,r.name)
    assert.ok(all.every(a=>/^0x[0-9a-f]{40}$/.test(a)),r.name)
  }
  assert.equal(new Set(rails.flatMap(r=>[String(r.id),...r.names])).size,rails.flatMap(r=>[r.id,...r.names]).length)
  assert.equal(railOf(' OP Mainnet ').id,10)
  assert.equal(railOf('56').name,'BNB Smart Chain')
})

test('the list may come from a spreadsheet: other columns, any order, quotes, semicolons, thousands',()=>{
  const text='\uFEFFSent;Memo;tx_hash;ASSET;chain;recipient\r\n"5,500.50";"a ""b""; c";'+hash(1)+';usdc;Base;'+who(5).toUpperCase().replace('0X','0x')+'\r\n\r\n1.0000000;x;'+hash(2).slice(2)+';USD₮;8453;\r\n'
  const {rows,unread}=parsePayouts(text)
  assert.deepEqual(unread,[])
  assert.deepEqual(rows.map(r=>[r.n,r.token.symbol,r.sent,r.recipient,r.hash]),[[2,'USDC',5_500_500_000n,who(5),hash(1)],[4,'USDT',1_000_000n,null,hash(2)]])
})
test('a row that cannot be read is named with its reason and does not stop the others',()=>{
  const {rows,unread}=parsePayouts(list(
    base('ok',1,who(5),'1'),'a,solana,USDC,'+hash(1)+',,1,,','b,xdc,USDT,'+hash(1)+',,1,,','c,base,USDC,0x12,,1,,','d,base,USDC,'+hash(1)+',0x5,1,,',
    base('e',1,who(5),'0'),base('f',1,who(5),'1.0000001'),base('g',1,who(5),'1','1e3'),base('h',1,who(5),'1','1','2026-01-02 00:00'),base('i',1,who(5),'1','1','2026-01-02 09:00+0900')))
  assert.deepEqual(unread.map(u=>[u.n,u.id,u.why]),[[3,'a','CHAIN'],[4,'b','ASSET'],[5,'c','HASH'],[6,'d','RECIPIENT'],[7,'e','SENT'],[8,'f','SENT'],[9,'g','QUOTED'],[10,'h','TIME']])
  assert.deepEqual(rows.map(r=>[r.id,r.quotedAt]),[['ok',null],['i',T0]])
})
test('a list that is not a payout list is refused as a whole',()=>{
  const refused=(text,code)=>assert.throws(()=>parsePayouts(text),{message:code})
  refused('chain,asset,sent\nbase,USDC,1','HEADER')
  refused('chain,asset,tx_hash,sent,sent\n','HEADER')
  refused(columns.join(','),'ROWS')
  refused('','HEADER')
  refused(list('"open'),'CSV')
  refused('x'.repeat(limits.bytes+1),'SIZE')
  refused(list(...Array.from({length:limits.rows+1},(_,i)=>base('r'+i,1,who(5),'1'))),'ROWS')
  assert.equal(parsePayouts(list(...Array.from({length:limits.rows},(_,i)=>base('r'+i,1,who(5),'1')))).rows.length,limits.rows)
})

test('quote times reject calendar rollover and preserve valid leap days and zones',()=>{
  const invalid=['2026-02-31T00:00:00Z','2026-02-29T00:00:00Z','2100-02-29T00:00:00Z',
    '2026-04-31T12:00:00+09:00','2026-01-02T24:00:00Z','2026-01-02T12:60:00Z','2026-01-02T12:00:60Z']
  const good=['2024-02-29 09:00+0900','2000-02-29T00:00:00.123456789Z','2026-01-02T00:00-05:00']
  const {rows,unread}=parsePayouts(list(...[...invalid,...good].map((at,i)=>base('time'+i,1,who(5),'1','1',at))))
  assert.deepEqual(unread.map(r=>r.why),invalid.map(()=>'TIME'))
  assert.deepEqual(rows.map(r=>r.quotedAt),good.map(at=>Date.parse(at.replace(' ','T'))))
})

test('unreadable block times do not fabricate a wait time or prevent a payout export',async()=>{
  const txs={[hash(1)]:{moves:[[who(5),1_000_000n]]}}
  for(const timestamp of ['0x20000000000000','not-a-time','1735776000',-1]){
    const over=Object.fromEntries(railOf('base').sources.map(source=>[source.url,(method,params)=>
      method==='eth_getBlockByNumber'?{hash:hash(1001),timestamp}:chain(txs)(method,params)]))
    const results=await check(list(base('time',1,who(5),'1','1','2026-01-02T00:00:00Z')),txs,{over})
    assert.equal(results[0].verdict,'ARRIVED')
    assert.equal(results[0].at,null)
    assert.equal(results[0].minutes,null)
    assert.equal(summarize(results,[]).minutes,null)
    assert.doesNotThrow(()=>reportCsv(results,[]))
  }
})

test('the second source can supply a valid time after the first returns an invalid one',async()=>{
  const txs={[hash(1)]:{moves:[[who(5),1_000_000n]]}}
  const over={[railOf('base').sources[0].url]:(method,params)=>
    method==='eth_getBlockByNumber'?{hash:hash(1001),timestamp:'0x20000000000000'}:chain(txs)(method,params)}
  const [result]=await check(list(base('time',1,who(5),'1','1','2026-01-02T00:00:00Z')),txs,{over})
  assert.equal(result.verdict,'ARRIVED')
  assert.equal(result.at,T0+60_000)
  assert.equal(result.minutes,1)
})

test('Tronscan timestamps outside the Date range stay unknown without dropping the transfer observation',()=>{
  const receipt={hash:hash(1).slice(2),contractRet:'SUCCESS',block:1,trc20TransferInfo:[]}
  for(const timestamp of [9_000_000_000_000_000,-1]){
    const seen=readTronscan({...receipt,timestamp},hash(1))
    assert.equal(seen.at,null)
    assert.equal(seen.ok,true)
  }
  for(const timestamp of [1.5,'1735776000000'])assert.throws(()=>readTronscan({...receipt,timestamp},hash(1)),{message:'RECEIPT'})
  assert.equal(readTronscan({...receipt,timestamp:T0},hash(1)).at,T0)
})

test('each payout gets the verdict that the transaction shows',async()=>{
  const other=railOf('base').tokens[1].address,bridged=railOf('base').lookalikes[0].address
  const results=await check(list(
    base('full',1,who(5),'10'),base('fee',2,who(5),'10'),base('short',3,who(5),'10'),base('over',4,who(5),'10'),base('usdt',5,who(5),'10'),
    base('bridged',6,who(5),'10'),base('unknown token',7,who(5),'10'),base('elsewhere',8,who(5),'10'),base('nothing there',9,who(5),'10'),
    base('no transfer',10,who(5),'10'),base('failed',11,who(5),'10'),base('missing',12,who(5),'10'),base('nft',13,who(5),'10')),{
    [hash(1)]:{moves:[[who(5),10_000_000]]},
    [hash(2)]:{moves:[[who(9),500_000],[who(5),9_500_000]]},
    [hash(3)]:{moves:[[who(5),9_500_000],[who(9),500_000,{from:who(2)}],[who(8),400_000]]},
    [hash(4)]:{moves:[[who(5),11_000_000]]},
    [hash(5)]:{moves:[[who(7),10_000_000],[who(5),9_990_000,{token:other}]]},
    [hash(6)]:{moves:[[who(5),10_000_000,{token:bridged}]]},
    [hash(7)]:{moves:[[who(5),10_000_000,{token:who(77)}]]},
    [hash(8)]:{moves:[[who(6),10_000_000],[who(7),3]]},
    [hash(9)]:{moves:[[who(6),9_000_000]]},
    [hash(10)]:{moves:[]},
    [hash(11)]:{failed:true},
    [hash(13)]:{moves:[[who(5),10_000_000,{topics:4}]]}})
  assert.deepEqual(results.map(brief),[
    [2,'ARRIVED',10_000_000n,{}],[3,'SHORT',9_500_000n,{feeTo:who(9)}],[4,'SHORT',9_500_000n,{}],[5,'OVER',11_000_000n,{}],
    [6,'OTHER_TOKEN',0n,{other:{label:'USDT',amount:'9.99'}}],[7,'OTHER_TOKEN',0n,{other:{label:'USDbC',amount:'10'}}],
    [8,'OTHER_TOKEN',0n,{other:{label:who(77),amount:null}}],[9,'OTHER_RECIPIENT',0n,{went:who(6)}],[10,'OTHER_RECIPIENT',0n,{}],
    [11,'NO_TRANSFER',0n,{}],[12,'FAILED',0n,{}],[13,'NOT_FOUND',null,{}],[14,'NO_TRANSFER',0n,{}]])
})
test('a payout that failed inside a transaction that went through is named as such, with the reason the wallet left',async()=>{
  const short='5a154675'+pad(0)+pad(64)+pad(100)+sentence
  const txs={
    // The balance did not cover the payout and the wallet's own fee, so neither moved.
    [hash(1)]:{logs:ended(1,{why:short}),input:asks([who(5),10_000_000],[who(9),11_000])},
    // One operation of two failed, and the other one paid someone else the same amount.
    [hash(2)]:{moves:[[who(6),10_000_000,{from:who(3)}]],logs:[...ended(2,{why:'e450d38c'+pad(1)+pad(2)+pad(3)}),...ended(3,{ok:true})],input:asks([who(5),10_000_000],[who(6),10_000_000])},
    // Failed for another reason, for none that it left, or for one of two that is not the balance.
    [hash(3)]:{logs:ended(1,{why:'08c379a0'+pad(32)+pad(6)+hex('paused').padEnd(64,'0')}),input:asks([who(5),10_000_000])},
    [hash(4)]:{logs:ended(1),input:asks([who(5),10_000_000,{from:who(1)}])},
    [hash(5)]:{logs:[...ended(1,{why:'f4d678b8'}),...ended(2)],input:asks([who(5),9_500_000],[who(5),10_000_000])},
    // A Safe records its failure in its own way. The call is enough.
    [hash(6)]:{input:asks([who(5),9_990_000])},
    // The same words from a contract that is no entry point say nothing.
    [hash(7)]:{logs:ended(1,{why:'f4d678b8',at:who(44)}),input:asks([who(5),10_000_000])}}
  const results=await check(list(...[1,2,3,4,5,6,7].map(n=>base('p'+n,n,who(5),'10')),base('paid in the same one',2,who(6),'10'),base('the fee',1,who(9),'0.011')),txs)
  assert.deepEqual(results.map(r=>[r.row.id,r.verdict,r.arrived,r.detail]),[
    ['p1','FAILED_INSIDE',0n,{tried:10_000_000n,poor:true}],['p2','FAILED_INSIDE',0n,{tried:10_000_000n,poor:true}],['p3','FAILED_INSIDE',0n,{tried:10_000_000n}],
    ['p4','FAILED_INSIDE',0n,{tried:10_000_000n}],['p5','FAILED_INSIDE',0n,{tried:10_000_000n}],['p6','FAILED_INSIDE',0n,{tried:9_990_000n}],['p7','FAILED_INSIDE',0n,{tried:10_000_000n}],
    ['paid in the same one','ARRIVED',10_000_000n,{}],['the fee','FAILED_INSIDE',0n,{tried:11_000n,poor:true}]])
  const lines=reportCsv(results,[]).split('\r\n')
  // The successful outer transaction keeps its block time. The failed payout has no arrival.
  assert.equal(results[0].at,Date.parse('2026-01-02T00:01:00.000Z'))
  assert.match(lines[1],/,FAILED_INSIDE,10,0,-10,,,,,"tried 10, balance too low",,/)
  assert.match(lines[6],/,tried 9\.99,,/)
  assert.deepEqual([summarize(results,[]).verdicts.FAILED_INSIDE,summarize(results,[]).money[0].short],[8,'70.011'])
})
test('a call that names the recipient without paying it, or pays in another token, is no attempt',async()=>{
  const row=list(base('a',1,who(5),'10')),odd=asks([who(5),10_000_000])
  const verdict=async(input,over)=>{const [r]=await check(row,{[hash(1)]:{input}},over?{over}:{});return r.verdict}
  assert.equal(await verdict(odd),'FAILED_INSIDE')
  for(const input of ['0x',asks([who(6),10_000_000]),asks([who(5),0]),asks([who(5),10_000_000,{token:who(77)}]),'0x'+pad(usdcOnBase)+pad(who(5))+pad(10_000_000),odd.replace('0x765e827f','0x7'),odd.slice(0,-2)])
    assert.equal(await verdict(input),'NO_TRANSFER',input)
  // The call explains and does not decide, so one source is enough for it, and none leaves the plain result.
  const without=(method,params)=>{if(method==='eth_getTransactionByHash')throw Error('down');return chain({[hash(1)]:{}})(method,params)}
  const another=(method,params)=>method==='eth_getTransactionByHash'?{hash:hash(2),input:odd}:chain({[hash(1)]:{}})(method,params)
  assert.equal(await verdict(odd,{[one]:without}),'FAILED_INSIDE')
  assert.equal(await verdict(odd,{[one]:without,[two]:another}),'NO_TRANSFER')
})
test('the call is asked for only when something did not arrive',async()=>{
  const asked=[],txs={[hash(1)]:{moves:[[who(5),10_000_000]],input:asks([who(5),10_000_000])},[hash(2)]:{failed:true},[hash(3)]:{moves:[[who(6),1]]}}
  const {rows}=parsePayouts(list(base('a',1,who(5),'10'),base('b',2,who(5),'10'),base('c',3,who(5),'10'),base('d',4,who(5),'10')))
  await checkPayouts(rows,{call:async(source,method,params)=>{if(method==='eth_getTransactionByHash')asked.push(params[0]);return calls(txs)(source,method,params)}})
  assert.deepEqual(asked,[hash(3)])
})

test('one transfer pays one row: exact matches first, then what is left',async()=>{
  const txs={
    // One transaction pays three people, the third in two parts.
    [hash(1)]:{moves:[[who(5),10_000_000],[who(6),20_000_000],[who(7),12_000_000],[who(7),18_000_000]]},
    // The same person is paid twice in one transaction.
    [hash(2)]:{moves:[[who(5),4_000_000],[who(5),6_000_000]]},
    [hash(3)]:{moves:[[who(5),7_000_000]]},
    [hash(4)]:{moves:[[who(5),1_000_000],[who(6),2_000_000]]},
    [hash(5)]:{moves:[[who(5),1_000_000]]},
    // Money that goes back to its sender paid nobody.
    [hash(6)]:{moves:[[who(5),1_000_000,{from:who(5)}]]}}
  const results=await check(list(
    base('a',1,who(7),'30'),base('b',1,who(5),'10'),base('c',1,who(6),'20'),base('b again',1,who(5),'10'),
    base('d',2,who(5),'5'),base('e',2,who(5),'6'),
    base('no recipient',3,'','7'),base('same without one',3,'','7'),base('named',3,who(5),'7'),
    base('which one',4,'','3'),base('only one',5,'','2'),base('to itself',6,who(5),'1')),txs)
  assert.deepEqual(results.map(r=>[r.row.id,r.verdict,r.parts,r.detail]),[
    ['a','ARRIVED',2,{}],['b','ARRIVED',1,{}],['c','ARRIVED',1,{}],['b again','SAME_TRANSFER',0,{sameAs:[3]}],
    ['d','SHORT',1,{}],['e','ARRIVED',1,{}],
    ['no recipient','SAME_TRANSFER',0,{sameAs:[10]}],['same without one','SAME_TRANSFER',0,{sameAs:[10]}],['named','ARRIVED',1,{}],
    ['which one','UNCLEAR',0,{source:'SEVERAL'}],['only one','SHORT',1,{}],['to itself','NO_TRANSFER',0,{self:true}]])
  assert.deepEqual(results.map(r=>r.notices.includes('NO_RECIPIENT')),[false,false,false,false,false,false,false,false,false,false,true,false])
})
test('shared split transfers stay unattributed in either row or transfer order',async()=>{
  const rows=[base('a',1,who(5),'10'),base('b',1,who(5),'20'),base('independent',1,who(6),'5')]
  const moves=[[who(5),6_000_000],[who(5),4_000_000],[who(5),12_000_000],[who(5),8_000_000],[who(6),5_000_000]]
  for(const order of [rows,[...rows].reverse()])for(const events of [moves,[...moves].reverse()]){
    const results=await check(list(...order),{[hash(1)]:{moves:events}})
    assert.deepEqual(results.map(r=>[r.row.id,r.verdict,r.arrived,r.parts,r.detail.source]).sort(),[
      ['a','UNCLEAR',null,0,'ALLOCATION'],['b','UNCLEAR',null,0,'ALLOCATION'],['independent','ARRIVED',5_000_000n,1,undefined]])
    assert.deepEqual(summarize(results,[]).money,[{symbol:'USDC',sent:'35',arrived:'5',short:'0',unknown:'30'}])
    const report=reportCsv(results,[])
    assert.equal(report.split('ALLOCATION').length-1,2)
    assert.equal(summarize(results,[]).needsReview,2)
  }
})
test('an unambiguous split still sums and exact matches leave only their own transfers used',async()=>{
  const split=[[who(5),6_000_000],[who(5),4_000_000],[who(5),12_000_000],[who(5),8_000_000]]
  const [single]=await check(list(base('one',1,who(5),'30')),{[hash(1)]:{moves:split}})
  assert.deepEqual([single.verdict,single.arrived,single.parts],['ARRIVED',30_000_000n,4])
  const exact=await check(list(base('exact',1,who(5),'10'),base('split',1,who(5),'20')),
    {[hash(1)]:{moves:[[who(5),12_000_000],[who(5),10_000_000],[who(5),8_000_000]]}})
  assert.deepEqual(exact.map(r=>[r.verdict,r.arrived,r.parts]),[['ARRIVED',10_000_000n,1],['ARRIVED',20_000_000n,2]])
  const separate=await check(list(base('a',1,who(5),'10'),base('b',1,who(6),'20')),
    {[hash(1)]:{moves:[[who(5),6_000_000],[who(6),12_000_000],[who(5),4_000_000],[who(6),8_000_000]]}})
  assert.deepEqual(separate.map(r=>[r.verdict,r.arrived,r.parts]),[['ARRIVED',10_000_000n,2],['ARRIVED',20_000_000n,2]])
})
test('an unnamed row cannot consume transfers still shared with another unresolved row',async()=>{
  const named=base('named',1,who(5),'10'),unnamed=base('unnamed',1,'','20')
  for(const rows of [[named,unnamed],[unnamed,named]]){
    const results=await check(list(...rows),{[hash(1)]:{moves:[[who(5),6_000_000],[who(5),4_000_000]]}})
    assert.ok(results.every(r=>r.verdict==='UNCLEAR'&&r.arrived===null&&r.detail.source==='ALLOCATION'))
  }
})
test('notices: below the quote, sent twice within a day, recorded just now, before the quote',async()=>{
  const day=24*60
  const results=await check(list(
    base('quote',1,who(5),'9','10','2026-01-02T00:00:30Z'),base('twice',2,who(6),'3'),base('twice again',3,who(6),'3'),base('two days later',4,who(6),'3'),
    base('other amount',5,who(6),'4'),base('early',6,who(8),'1','1','2026-01-10T00:00:00+09:00'),base('an hour ago',7,who(9),'1')),{
    [hash(1)]:{block:1,moves:[[who(5),9_000_000]]},[hash(7)]:{block:2*day+1,moves:[[who(9),1_000_000]]},[hash(2)]:{block:2,moves:[[who(6),3_000_000]]},[hash(3)]:{block:2+day,moves:[[who(6),3_000_000]]},
    [hash(4)]:{block:3+2*day,moves:[[who(6),3_000_000]]},[hash(5)]:{block:2,moves:[[who(6),4_000_000]]},[hash(6)]:{block:5,moves:[[who(8),1_000_000]]}},{now:T0+(3+2*day+59)*60_000})
  assert.deepEqual(results.map(r=>[r.row.id,r.notices,r.repeats]),[['quote',['BELOW_QUOTE'],[]],['twice',['REPEAT'],[4]],['twice again',['REPEAT'],[3]],
    ['two days later',['RECENT'],[]],['other amount',[],[]],['early',['BEFORE_QUOTE'],[]],['an hour ago',[],[]]])
  assert.equal(results[0].minutes,.5)
  assert.deepEqual(summarize(results,[]).minutes,{rows:1,middle:.5,slowest:.5})
})

test('review counts include missing recipients and recent observations once per row',async()=>{
  const results=await check(list(base('missing recipient',1,'','1'),base('recent',2,who(6),'1'),
    base('both notices',3,'','1'),base('clear',4,who(8),'1')),{
    [hash(1)]:{block:1,moves:[[who(5),1_000_000]]},[hash(2)]:{block:119,moves:[[who(6),1_000_000]]},
    [hash(3)]:{block:119,moves:[[who(7),1_000_000]]},[hash(4)]:{block:1,moves:[[who(8),1_000_000]]}
  },{now:T0+120*60_000})
  assert.ok(results.every(r=>r.verdict==='ARRIVED'))
  assert.deepEqual(results.map(needsAttention),[true,true,true,false])
  const summary=summarize(results,[{n:6,id:'unread',why:'TIME'}])
  assert.equal(summary.rows,5)
  assert.equal(summary.needsReview,4)
  assert.equal(summary.notices.NO_RECIPIENT,2)
  assert.equal(summary.notices.RECENT,2)
  assert.equal(countsOnly(summary).needsReview,4)
  assert.equal(summarize([results[3]],[]).needsReview,0)
})
test('median waits use both middle values for an even count and omit unknown or negative waits',async()=>{
  const results=await check(list(...[1,3,9].map((minutes,i)=>base('wait'+i,i+1,who(i+5),'1','1','2026-01-02T00:00:00Z'))),
    Object.fromEntries([1,3,9].map((minutes,i)=>[hash(i+1),{block:minutes,moves:[[who(i+5),1_000_000]]}])))
  assert.deepEqual(summarize(results.slice(0,2),[]).minutes,{rows:2,middle:2,slowest:3})
  assert.deepEqual(summarize(results,[]).minutes,{rows:3,middle:3,slowest:9})
  const mixed=[...results.slice(0,2),{...results[0],minutes:null},{...results[0],minutes:-1}]
  assert.deepEqual(countsOnly(summarize(mixed,[])).minutes,{rows:2,middle:2,slowest:3})
  assert.equal(summarize(mixed.slice(2),[]).minutes,null)
})

const [one,two,three,four]=railOf('base').sources.map(s=>s.url)
const down=()=>{throw Error('down')},unknown=()=>null
test('a payout counts only when two sources show the same transfer',async()=>{
  const paid={[hash(1)]:{moves:[[who(5),10_000_000]]}},row=list(base('a',1,who(5),'10'))
  const state=async over=>{const [r]=await check(row,paid,{over});return [r.verdict,r.detail.source??r.by.map(h=>railOf('base').sources.findIndex(s=>new URL(s.url).host===h)).join('')]}
  assert.deepEqual(await state({}),['ARRIVED','01'])
  // Another source is asked when one is silent, answers with something else, or does not know the transaction.
  assert.deepEqual(await state({[two]:down}),['ARRIVED','02'])
  assert.deepEqual(await state({[one]:unknown}),['ARRIVED','12'])
  assert.deepEqual(await state({[one]:down,[two]:()=>({transactionHash:hash(2)})}),['ARRIVED','23'])
  // Both answer with the receipt of another transaction.
  const mixed=method=>chain({[hash(2)]:paid[hash(1)]})(method,[hash(2)])
  assert.deepEqual(await state({[one]:mixed,[two]:mixed}),['ARRIVED','23'])
  assert.deepEqual(await state({[two]:unknown,[three]:unknown,[four]:unknown}),['UNCLEAR','ONE_SOURCE'])
  assert.deepEqual(await state({[two]:unknown,[three]:down,[four]:down}),['UNCLEAR','ONE_SOURCE'])
  assert.deepEqual(await state({[two]:down,[three]:down,[four]:down}),['UNCLEAR','NO_ANSWER'])
  assert.deepEqual(await state({[one]:unknown,[two]:down,[three]:down,[four]:down}),['UNCLEAR','NO_ANSWER'])
  assert.equal((await state({[one]:unknown,[two]:down,[three]:unknown}))[0],'NOT_FOUND')
  for(const tx of [{moves:[[who(5),9_000_000]]},{moves:[[who(6),10_000_000]]},{moves:[]},{block:2,moves:[[who(5),10_000_000]]},{failed:true,moves:[[who(5),10_000_000]]},
    {moves:[[who(5),10_000_000],[who(5),10_000_000]]}])
    assert.deepEqual(await state({[two]:chain({[hash(1)]:tx})}),['UNCLEAR','DIFFER'],JSON.stringify(tx))
  // A block of the same number with another hash is another block.
  const forked=(method,params)=>({...chain(paid)(method,params),blockHash:hash(5),hash:hash(5)})
  assert.deepEqual(await state({[two]:forked}),['UNCLEAR','DIFFER'])
})
test('the order in which a source lists transfers does not matter',async()=>{
  const moves=[[who(5),10_000_000],[who(6),20_000_000]]
  const [r]=await check(list(base('a',1,who(5),'10')),{[hash(1)]:{moves}},{over:{[two]:chain({[hash(1)]:{moves:[...moves].reverse()}})}})
  assert.equal(r.verdict,'ARRIVED')
})
test('a token that only one source shows is left out of the reason',async()=>{
  const stray=[who(5),1,{token:who(77)}]
  const results=await check(list(base('a',1,who(5),'10')),{[hash(1)]:{moves:[stray]}},{over:{[two]:chain({[hash(1)]:{moves:[]}})}})
  assert.deepEqual(results.map(brief),[[2,'NO_TRANSFER',0n,{}]])
})
test('the time comes from the block that both sources named, or stays open',async()=>{
  const base_=railOf('base'),txs={[hash(1)]:{block:7,moves:[]}}
  const at=async over=>(await look(base_,hash(1),calls(txs,over))).seen.at
  const receiptsOnly=(method,params)=>{if(method==='eth_getBlockByNumber')throw Error('down');return chain(txs)(method,params)}
  assert.equal(await at({}),T0+7*60_000)
  assert.equal(await at({[one]:receiptsOnly}),T0+7*60_000)
  assert.equal(await at({[one]:receiptsOnly,[two]:receiptsOnly}),null)
  const wrong=(method,params)=>method==='eth_getBlockByNumber'?{hash:hash(3),timestamp:'0x1'}:chain(txs)(method,params)
  assert.equal(await at({[one]:wrong,[two]:wrong}),null)
})
test('a hash on the wrong network is looked for on the others',async()=>{
  const op=railOf('op').sources[0].url
  const [r]=await check(list(base('a',1,who(5),'10')),{},{over:{[op]:chain({[hash(1)]:{moves:[]}}),[railOf('polygon').sources[0].url]:()=>{throw Error('down')}}})
  assert.deepEqual(brief(r),[2,'NOT_FOUND',null,{foundOn:['OP Mainnet']}])
  const asked=[],{rows}=parsePayouts(list(base('a',1,who(5),'10')))
  await checkPayouts(rows,{call:async source=>{asked.push(source.url);return source.reads?{}:null}})
  assert.deepEqual(asked.slice(0,2),[one,two])
  assert.deepEqual(asked.slice(2),rails.filter(r=>r.id!==8453).map(r=>r.sources[0].url))
})

const scan=(over={},moves=[{}])=>({hash:hash(1).slice(2),contractRet:'SUCCESS',block:1,timestamp:T0+60_000,
  trc20TransferInfo:moves.map(m=>({contract_address:'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',from_address:hexToTron(who(1)),to_address:hexToTron(who(5)),amount_str:'10000000',...m})),...over})
test('Tron is read from a node and from Tronscan, which has its own form',async()=>{
  const tron=railOf('tron'),usdt=tron.tokens[0].address
  const text=list('a,tron,USDT,'+hash(1).slice(2)+','+hexToTron(who(5))+',10,,')
  const run=async(answer,tx={moves:[[who(5),10_000_000,{token:usdt}]]})=>(await checkPayouts(parsePayouts(text).rows,{now:()=>T0*2,
    call:async(source,method,params)=>source.reads?answer:source.url===tron.sources[0].url?chain({[hash(1)]:tx})(method,params):null})).map(r=>[r.verdict,r.at,r.detail.source])
  assert.deepEqual(await run(scan()),[['ARRIVED',T0+60_000,undefined]])
  assert.deepEqual(await run(scan({},[{amount_str:'1'}])),[['UNCLEAR',null,'DIFFER']])
  assert.deepEqual(await run(scan({block:2})),[['UNCLEAR',null,'DIFFER']])
  assert.deepEqual(await run({}),[['UNCLEAR',null,'ONE_SOURCE']])
  // Tronscan lists what a failed transaction tried to move. Nothing of it moved.
  assert.deepEqual(await run(scan({contractRet:'OUT_OF_ENERGY'}),{failed:true}),[['FAILED',T0+60_000,undefined]])
  for(const bad of [null,scan({hash:hash(2).slice(2)}),scan({timestamp:'now'}),scan({},[{amount_str:'1.5'}]),scan({},[{to_address:'T1'}])])assert.throws(()=>readTronscan(bad,hash(1)),{message:'RECEIPT'})
})

test('a source is asked three times, at its own pace, and with the hash alone',async()=>{
  const sent=[],waits=[];let time=0
  const answers=[{ok:false},{ok:true,body:{error:{code:1}}},{ok:true,body:{result:'0x1'}}]
  const tools={clock:()=>time,wait:async ms=>{waits.push(ms);time+=ms},get:async(url,init)=>{sent.push([url,init]);const a=answers.shift()??{ok:false};return {ok:a.ok,json:async()=>a.body}}}
  const call=fetchCall(undefined,tools)
  assert.equal(await call({url:'https://node.example'},'eth_getTransactionReceipt',[hash(1)]),'0x1')
  assert.deepEqual(waits,[800,1600])
  assert.deepEqual(JSON.parse(sent[0][1].body),{jsonrpc:'2.0',id:1,method:'eth_getTransactionReceipt',params:[hash(1)]})
  assert.deepEqual([sent[0][1].credentials,sent[0][1].referrerPolicy,sent[0][1].redirect],['omit','no-referrer','error'])
  await assert.rejects(call({url:'https://node.example'},'eth_blockNumber',[]))
  assert.equal(sent.length,6)
  // Two questions at once to a paced source leave half a second between them.
  answers.push({ok:true,body:{}},{ok:true,body:{}});waits.length=0
  const slow={url:'https://scan.example/tx',reads:'tronscan',pace:500}
  await Promise.all([call(slow,'transaction-info',[hash(1)]),call(slow,'transaction-info',[hash(2)])])
  assert.deepEqual(waits,[500])
  assert.equal(sent.at(-1)[0],'https://scan.example/tx?hash='+hash(2).slice(2))
  assert.equal(sent.at(-1)[1].body,undefined)
  // A result of null is an answer.
  answers.push({ok:true,body:{result:null}})
  assert.equal(await call({url:'https://node.example'},'eth_getTransactionReceipt',[hash(3)]),null)
})
test('stopping ends the check without a result',async()=>{
  const stop=new AbortController(),asked=[]
  const {rows}=parsePayouts(list(...Array.from({length:20},(_,i)=>base('r'+i,i+1,who(5),'1'))))
  await assert.rejects(checkPayouts(rows,{signal:stop.signal,atOnce:1,progress:done=>{if(done===2)stop.abort()},call:async(source,method,params)=>{asked.push(params[0]);return calls({})(source,method,params)}}),{message:'CANCELLED'})
  assert.ok(new Set(asked).size<=3)
  await assert.rejects(fetchCall(stop.signal,{get:async()=>assert.fail('asked after the stop')})({url:'https://node.example'},'x',[]),{message:'CANCELLED'})
})
test('a transaction is read once, however many rows name it',async()=>{
  const asked=[],{rows}=parsePayouts(list(base('a',1,who(5),'1'),base('b',1,who(6),'2'),base('c',2,who(6),'2')))
  const progress=[]
  await checkPayouts(rows,{progress:(done,all)=>progress.push([done,all]),call:async(source,method,params)=>{if(method==='eth_getTransactionReceipt')asked.push(source.url+params[0]);return calls({[hash(1)]:{moves:[]},[hash(2)]:{moves:[]}})(source,method,params)}})
  assert.equal(asked.length,4)
  assert.deepEqual(progress,[[1,2],[2,2]])
})

test('the report names every row, and the counts name none',async()=>{
  const text=list(base('=HYPERLINK("x")',1,who(5),'10','12'),base('"a,b"',2,who(5),'10'),'lost,solana,USDC,x,,1,,')
  const {rows,unread}=parsePayouts(text.replace('=HYPERLINK("x")','"=HYPERLINK(""x"")"'))
  const results=await checkPayouts(rows,{call:calls({[hash(1)]:{moves:[[who(5),9_000_000],[who(9),1_000_000]]}}),now:()=>T0*2})
  const lines=reportCsv(results,unread).trimEnd().split('\r\n')
  assert.equal(lines.length,4)
  assert.equal(lines[1],`2,"'=HYPERLINK(""x"")",base,USDC,${hash(1)},SHORT,10,9,-1,12,-3,2026-01-02T00:01:00.000Z,,to ${who(9)},BELOW_QUOTE,${new URL(one).host} ${new URL(two).host}`)
  assert.equal(lines[2],`3,"a,b",base,USDC,${hash(2)},NOT_FOUND,10,,,,,,,,,`)
  assert.equal(lines[3],'4,lost,,,,NOT_READ,,,,,,,,CHAIN,,')
  const summary=summarize(results,unread)
  assert.deepEqual(summary.money,[{symbol:'USDC',sent:'20',arrived:'9',short:'1',unknown:'10'}])
  assert.deepEqual([summary.rows,summary.unread,summary.verdicts.SHORT,summary.verdicts.NOT_FOUND,summary.networks],[3,1,1,1,{base:2}])
  const counts=JSON.stringify(countsOnly(summary))
  for(const secret of [who(5),who(9),hash(1),'HYPERLINK','money','"9"'])assert.ok(!counts.includes(secret),secret)
  assert.equal(countsOnly(summary).mayPay,false)
})
test('amounts of tokens with different decimals add up',()=>{
  const {rows}=parsePayouts(list(base('a',1,who(5),'1.5'),`b,bsc,USDC,${hash(2)},${who(5)},0.000000000000000001,,`))
  const seen=(row,units)=>[keyOf(row),{state:'READ',by:[],seen:{ok:true,block:'1',blockHash:null,at:null,moves:[{token:row.token.address,from:who(1),to:who(5),units}]}}]
  const results=settle(rows,new Map([seen(rows[0],1_500_000n),seen(rows[1],1n)]),new Map(),T0)
  assert.equal(summarize(results,[]).money[0].arrived,'1.500000000000000001')
  assert.deepEqual(results.map(r=>r.minutes),[null,null])
})
test('the sample list can be read in full',()=>{
  const {rows,unread}=parsePayouts(sampleList)
  assert.deepEqual([rows.length,unread.length],[10,0])
})

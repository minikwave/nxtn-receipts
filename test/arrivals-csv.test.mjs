import test from 'node:test'
import assert from 'node:assert/strict'
import {checkPayouts,keyOf,parsePayouts,reportCsv,settle,summarize} from '../src/lib/v2/arrivals.ts'

const hash='0x'+'a'.repeat(64),from='0x'+'1'.repeat(40),to='0x'+'2'.repeat(40)
const prefix='base,USDC,'+hash+','
const header='chain,asset,tx_hash,sent'
const at=Date.parse('2026-12-01T00:00:00Z')

test('extra separators cannot turn 1,234.50 into a one-unit payout',()=>{
  const {rows,unread}=parsePayouts([header,prefix+'1,234.50',prefix+'"1,234.50"',prefix+'9'].join('\r\n'))
  assert.deepEqual(rows.map(r=>[r.n,r.sent]),[[3,1_234_500_000n],[4,9_000_000n]])
  assert.deepEqual(unread,[{n:2,id:'',why:'COLUMNS'}])
  assert.equal(summarize([],unread).unread,1)
  assert.equal(reportCsv([],unread).split('\r\n')[1],'2,,,,,NOT_READ,,,,,,,,COLUMNS,,')
})

test('a missing cell cannot shift the quote into the sent amount or invent a payout id',()=>{
  const {rows,unread}=parsePayouts([header+',quoted,id',prefix+'420,777',prefix+'23,,777'].join('\n'))
  assert.deepEqual(unread,[{n:2,id:'',why:'COLUMNS'}])
  assert.deepEqual(rows.map(r=>[r.n,r.id,r.sent,r.quoted]),[[3,'777',23_000_000n,null]])
})

test('declared extra columns, quoted commas, escaped quotes, and non-comma delimiters remain usable',()=>{
  for(const sep of [',',';','\t']){
    const {rows,unread}=parsePayouts([['memo','sent','chain','asset','tx_hash'],['"a, ""b"""',sep===','?'"1,234"':'1,234','base','USDC',hash]]
      .map(cells=>cells.join(sep)).join('\n'))
    assert.deepEqual(unread,[])
    assert.equal(rows[0].sent,1_234_000_000n)
  }
})

function timestamps({ok=true,units=null,recipient=to,duplicate=false,blockTime=at}={}){
  const line=prefix+'1,'+to+',2026-11-30T23:59:00Z'
  const {rows}=parsePayouts([header+',recipient,quoted_at',line,...(duplicate?[line]:[])].join('\n'))
  const moves=units===null?[]:[{from,to:recipient,units,token:rows[0].token.address}]
  const observed={state:'READ',by:['first','second'],seen:{ok,at:blockTime,block:'1',blockHash:null,moves}}
  const results=settle(rows,new Map([[keyOf(rows[0]),observed]]),new Map(),at+86_400_000)
  const lines=reportCsv(results,[]).trimEnd().split('\r\n')
  return results.map((r,i)=>[r.verdict,r.at,...lines[i+1].split(',').slice(11,13)])
}
test('a known transaction time is not a payout arrival on a failed, missing or misdirected transfer',()=>{
  assert.deepEqual(timestamps({ok:false}),[['FAILED',at,'','']])
  assert.deepEqual(timestamps(),[['NO_TRANSFER',at,'','']])
  assert.deepEqual(timestamps({units:1_000_000n,recipient:'0x'+'3'.repeat(40)}),[['OTHER_RECIPIENT',at,'','']])
})
test('a repeated row does not inherit the arrival timestamp of the row assigned the transfer',()=>{
  assert.deepEqual(timestamps({units:1_000_000n,duplicate:true}),[
    ['ARRIVED',at,new Date(at).toISOString(),'1.0'],['SAME_TRANSFER',at,'','']])
})
test('full, short and excess transfers keep actual observation times, missing times stay blank',()=>{
  for(const [units,verdict] of [[1_000_000n,'ARRIVED'],[900_000n,'SHORT'],[1_100_000n,'OVER']]){
    assert.deepEqual(timestamps({units}),[[verdict,at,new Date(at).toISOString(),'1.0']])
    assert.deepEqual(timestamps({units,blockTime:null}),[[verdict,null,'','']])
  }
})

test('an unread row never triggers a lookup or contributes to the token amounts',async()=>{
  const {rows,unread}=parsePayouts([header,prefix+'1,234.50'].join('\n'))
  let lookups=0
  const results=await checkPayouts(rows,{call:async()=>{lookups++;return null}})
  const summary=summarize(results,unread)
  assert.deepEqual([lookups,summary.rows,summary.unread,summary.money],[0,1,1,[]])
})

import {payoutSources,serve} from '../server.mjs'
import {rails} from '../src/lib/v2/rails.ts'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import test from 'node:test'

test('the arrival check may talk to the listed sources and to nothing else',async t=>{
  assert.deepEqual(payoutSources,rails.flatMap(r=>r.sources.map(s=>s.url)))
  const server=serve().listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const target='http://127.0.0.1:'+server.address().port+'/arrivals'
  const response=await fetch(target+'?lang=ko')
  assert.equal(response.status,200)
  const rule=response.headers.get('content-security-policy').match(/connect-src ([^;]*);/)[1]
  assert.deepEqual(rule.split(' '),payoutSources)
  assert.equal(response.headers.get('referrer-policy'),'no-referrer')
  assert.equal((await fetch(target,{method:'POST'})).status,405)
  assert.equal((await fetch(target+'/?lang=ko&other=value',{redirect:'manual'})).headers.get('location'),'/arrivals?lang=ko')
})

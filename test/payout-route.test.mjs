import {serve} from '../server.mjs'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import test from 'node:test'

test('payout page is local only and accepts no writes',async t=>{
  const server=serve().listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const target='http://127.0.0.1:'+server.address().port+'/payout'
  const response=await fetch(target+'?lang=ko')
  assert.equal(response.status,200)
  assert.match(response.headers.get('content-security-policy'),/connect-src 'none';/)
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.equal((await fetch(target,{method:'POST'})).status,405)
  assert.equal((await fetch(target+'/?lang=ko&other=value',{redirect:'manual'})).headers.get('location'),'/payout?lang=ko')
  assert.equal((await fetch(target,{method:'HEAD'})).status,200)
})

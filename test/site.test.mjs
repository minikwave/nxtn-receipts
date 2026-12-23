import {MOUNT,siteRelease} from '../site.mjs';
import {release,serve} from '../server.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {request} from 'node:http';
import {test} from 'node:test';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';

const file=name=>readFileSync(new URL('../quote-to-payout/'+name,import.meta.url));
async function open(t){
 const app=serve();await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>app.close());
 return 'http://127.0.0.1:'+app.address().port;
}
/** fetch unpacks a body before a test can see how it was sent. */
const raw=(url,encoding)=>new Promise((resolve,reject)=>request(url,{headers:{'accept-encoding':encoding}},res=>{
 const parts=[];res.on('data',d=>parts.push(d)).on('end',()=>resolve({headers:res.headers,status:res.statusCode,body:Buffer.concat(parts)}));
}).on('error',reject).end());

test('the hackathon page is served with its own headers',async t=>{
 const url=await open(t);
 const page=await fetch(url+MOUNT);
 assert.equal(page.status,200);
 assert.match(await page.text(),/<title>Quote to Payout<\/title>/);
 assert.equal(page.headers.get('cross-origin-opener-policy'),'same-origin');
 assert.equal(page.headers.get('cross-origin-embedder-policy'),'require-corp');
 assert.equal(page.headers.get('cache-control'),'no-cache');
 assert.equal(page.headers.get('x-site-release'),siteRelease);
 const csp=page.headers.get('content-security-policy');
 for(const rule of ["default-src 'none'","form-action 'none'","frame-ancestors 'none'",'https://relayer.testnet.zama.org','https://bsc-testnet-rpc.publicnode.com'])assert.ok(csp.includes(rule),rule);
 assert.doesNotMatch(csp,/mainnet|bsc-dataseed|\*;|https:;/);
 assert.equal((await fetch(url+MOUNT.slice(0,-1),{redirect:'manual'})).headers.get('location'),MOUNT);
 assert.equal((await fetch(url+MOUNT,{method:'POST'})).status,405);
 for(const path of ['source.map','../server.mjs','%2e%2e/server.mjs','assets/','assets'])assert.equal((await raw(url+MOUNT+path,'identity')).status,404,path);
 assert.equal((await fetch(url+MOUNT+'cover.png')).headers.get('cross-origin-resource-policy'),'cross-origin');
});

test('every file the hackathon page names is there, packed and unpacked the same',async t=>{
 const url=await open(t);
 const html=file('index.html').toString();
 const names=[...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map(m=>m[1]);
 assert.ok(names.length>=2);
 for(const name of names){
  const [br,gzip,plain]=[await raw(url+MOUNT+name,'gzip, br'),await raw(url+MOUNT+name,'gzip'),await raw(url+MOUNT+name,'identity')];
  assert.equal(br.headers['content-encoding'],'br');assert.equal(gzip.headers['content-encoding'],'gzip');assert.equal(plain.headers['content-encoding'],undefined);
  assert.match(plain.headers['cache-control'],/immutable/);
  for(const body of [brotliDecompressSync(br.body),gunzipSync(gzip.body),plain.body])assert.ok(body.equals(file(name)),name);
 }
});

test('the build names the public commit it was made from',()=>{
 const source=JSON.parse(file('source.json'));
 assert.equal(source.repository,'https://github.com/minikwave/quote-to-payout');
 assert.match(source.commit,/^[0-9a-f]{40}$/);
});

test('Receipts keeps its own rules and its own release',async t=>{
 const url=await open(t);
 for(const path of ['/','/payout','/quotes']){
  const r=await fetch(url+path);
  assert.equal(r.headers.get('x-nexton-release'),release);
  assert.equal(r.headers.get('cross-origin-embedder-policy'),null);
  assert.doesNotMatch(r.headers.get('content-security-policy'),/zama|amazonaws|wasm/);
 }
});

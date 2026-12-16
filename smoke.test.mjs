import {serve,release} from './server.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';

test('public product includes only the documented read-only routes',async t=>{
 const app=serve();await new Promise(r=>app.listen(0,'127.0.0.1',r));
 t.after(()=>app.close());
 const u='http://127.0.0.1:'+app.address().port;
 assert.equal((await (await fetch(u+'/health')).json()).release,release);
 for(const path of ['/','/bnb','/arbitrum','/base','/optimism','/v2/receipts?network=base','/docs','/review','/recheck','/base/walkthrough','/arbitrum/walkthrough','/bnb/walkthrough','/optimism/walkthrough','/research/compare','/research/compare.js','/research/03_Check.sql','/research/Control.csv','/research/','/web.js','/web.css','/research.js','/research/Reference.csv','/research/01_Context.sql','/research/02_Daily.sql','/nexton.png']){
   const res=await fetch(u+path);
   assert.equal(res.status,200,path);
   assert.equal(res.headers.get('x-nexton-release'),release);
   assert.equal(res.headers.get('cache-control'),'no-store');
   if(res.headers.get('content-type').includes('html'))assert.match(res.headers.get('content-security-policy'),/form-action 'none'/);
   assert.ok((await res.arrayBuffer()).byteLength>40);
 }
 assert.equal((await fetch(u+'/',{method:'POST'})).status,405);
 for(const path of ['/server.mjs','/api','/package.json','/railway.toml'])assert.equal((await fetch(u+path)).status,404);
});

test('local comparison blocks connections and the directory image is a 400px PNG',async t=>{
 const app=serve();await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>app.close());
 const root='http://127.0.0.1:'+app.address().port;
 const v=await fetch(root+'/batch?lang=ko');assert.equal(v.status,200);
 assert.match(v.headers.get('content-security-policy'),/connect-src 'none';/);
 assert.equal((await fetch(root+'/batch/?lang=ko',{redirect:'manual'})).headers.get('location'),'/batch?lang=ko');
 assert.equal((await fetch(root+'/batch',{method:'POST'})).status,405);
 const p=await fetch(root+'/nexton-400.png');assert.equal(p.headers.get('content-type'),'image/png');
 const buf=Buffer.from(await p.arrayBuffer());assert.equal(buf.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
 assert.equal(buf.readUInt32BE(16),400);assert.equal(buf.readUInt32BE(20),400);
 assert.equal((await (await fetch(root+'/health')).json()).version,'2.4');
});

test('Arbitrum One live pages use the public Alchemy path and offline pages remain offline',async t=>{
 const app=serve();await new Promise(r=>app.listen(0,'127.0.0.1',r));t.after(()=>app.close());
 const base='http://127.0.0.1:'+app.address().port;
 for(const path of ['/arbitrum','/review','/recheck','/batch','/arbitrum/walkthrough','/research/compare']){
  const r=await fetch(base+path);
  const rule=r.headers.get('content-security-policy').match(/connect-src ([^;]*);/)[1];
  if(['/arbitrum','/review','/recheck'].includes(path)){
   const sources=rule.split(' ');
   assert.deepEqual(sources.filter(h=>h.includes('alchemy.com')),['https://arb-mainnet.g.alchemy.com/public']);
   assert.ok(sources.includes('https://arb1.arbitrum.io'));
   assert.ok(!sources.includes('https://arbitrum.drpc.org'));
   assert.ok(sources.includes('https://optimism.drpc.org'));
  }else assert.equal(rule,"'none'");
 }
});

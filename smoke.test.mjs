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

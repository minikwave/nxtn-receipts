import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {site} from './site.mjs';

const types = {png:'image/png',html:'text/html',js:'text/javascript',css:'text/css',csv:'text/csv',sql:'text/plain'};
const routes = new Map();
function add(path,file){
  const body=readFileSync(new URL(file,import.meta.url));
  const ext=file.split('.').pop();
  const mime=types[ext]+(ext==='png'?'':'; charset=utf-8');
  routes.set(path,{body,mime});
}
for(const page of ['/','/v2','/v2/receipts','/bnb','/arbitrum','/base','/optimism','/docs','/project','/review','/batch','/payout','/arrivals','/orders','/engine','/quotes','/inspect','/recheck','/base/walkthrough','/arbitrum/walkthrough','/bnb/walkthrough','/optimism/walkthrough']) add(page,'index.html');
for(const f of ['nexton.png','nexton-400.png','web.js','web.css','research.js']) add('/'+f,f);
add('/research/','research.html');
add('/research/compare','compare.html');
add('/research/compare.js','compare.js');
for(const f of ['01_Context.sql','02_Daily.sql','ByContext.csv','Daily.csv','Reference.csv','03_Check.sql','Control.csv']) add('/research/'+f,f);
const hash=createHash('sha256');
for(const [name,{body}] of routes)hash.update(name).update(body);
export const release=hash.digest('hex').slice(0,16);
const founderPath='/founder/ebfbd1bd3591f2671d30811a89cc';
const founderFilm=readFileSync(new URL('founder.html',import.meta.url));
const founderPlayer=readFileSync(new URL('player.js',import.meta.url));
const viewerRelease=createHash('sha256').update(founderFilm).update(founderPlayer).digest('hex').slice(0,16);
const origins = ['bsc-dataseed.bnbchain.org','bsc-dataseed1.bnbchain.org',
'bsc-testnet-dataseed.bnbchain.org','bsc-testnet-rpc.publicnode.com',
'arb1.arbitrum.io','arb-mainnet.g.alchemy.com/public','sepolia-rollup.arbitrum.io','arbitrum-sepolia-rpc.publicnode.com',
'mainnet.base.org','base-rpc.publicnode.com','sepolia.base.org','base-sepolia-rpc.publicnode.com',
'mainnet.optimism.io','optimism.drpc.org','sepolia.optimism.io','optimism-sepolia.drpc.org'].map(h=>'https://'+h).join(' ');
// The sources of each network on /arrivals, as src/lib/v2/rails.ts lists them. A test keeps both lists equal.
export const payoutSources=[
'https://eth.drpc.org','https://eth-mainnet.g.alchemy.com/public','https://cloudflare-eth.com','https://mainnet.gateway.tenderly.co',
'https://bsc-dataseed.bnbchain.org','https://bnb-mainnet.g.alchemy.com/public','https://bsc-dataseed1.defibit.io',
'https://polygon.drpc.org','https://rpc-mainnet.matic.quiknode.pro','https://polygon.gateway.tenderly.co',
'https://api.avax.network/ext/bc/C/rpc','https://avalanche.drpc.org','https://avalanche-mainnet.gateway.tenderly.co',
'https://rpc.ankr.com/xdc','https://xdc.drpc.org','https://rpc.xdc.network',
'https://arb1.arbitrum.io/rpc','https://arb-mainnet.g.alchemy.com/public','https://arbitrum.drpc.org',
'https://base.drpc.org','https://base-mainnet.g.alchemy.com/public','https://mainnet.base.org','https://base.gateway.tenderly.co',
'https://mainnet.optimism.io','https://optimism.drpc.org','https://optimism.gateway.tenderly.co',
'https://api.trongrid.io/jsonrpc','https://apilist.tronscanapi.com/api/transaction-info'];
export function serve(){
 return createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Nexton-Release',release);
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{Allow:'GET, HEAD'});return res.end()}
  const path=req.url.split('?')[0];
  if(site(req,res,path))return;
  if(path==='/health'){
    res.writeHead(200,{'Content-Type':'application/json'});
    return res.end(JSON.stringify({product:'NEXTON',displayName:'NEXTON V2 / NXTN',tool:'Receipts',mode:'read-only',version:'2.10',payout:'offline-review',arrivals:'opt-in-read-only',inspect:'offline-replay',quotes:'opt-in-read-only',engine:'offline-replay',release}));
  }
  if(['/bnb/','/base/','/arbitrum/','/optimism/','/docs/','/project/','/review/','/batch/','/payout/','/arrivals/','/orders/','/engine/','/quotes/','/inspect/','/recheck/','/research/compare/'].includes(path)){
    const query=new URLSearchParams(req.url.slice(req.url.indexOf('?')+1));
    res.writeHead(308,{location:path.slice(0,-1)+(query.get('lang')==='ko'?'?lang=ko':'')});return res.end()
  }
  if(path==='/research'){
    res.writeHead(308,{location:'/research/'});return res.end()
  }
  if(path===founderPath || path===founderPath+'/player.js'){
    const html=path===founderPath;
    const body=html?founderFilm:founderPlayer;
    res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
    res.setHeader('X-Robots-Tag','noindex, nofollow, noarchive, nosnippet');
    res.setHeader('X-Viewer-Release',viewerRelease);
    if(html)res.setHeader('Content-Security-Policy',
      "default-src 'none'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube.com; style-src 'unsafe-inline'; img-src 'self' https://i.ytimg.com data:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'");
    res.writeHead(200,{'Content-Type':(html?'text/html':'text/javascript')+'; charset=utf-8','Content-Length':body.length});
    return res.end(req.method==='HEAD'?undefined:body);
  }
  const f=routes.get(path);
  if(!f){res.writeHead(404,{'Content-Type':'text/plain'});return res.end('Not found')}
  if(f.mime.startsWith('text/html'))res.setHeader('Content-Security-Policy',
    "default-src 'none'; script-src 'self'; connect-src "+((path==='/quotes')?"https://bsc-rpc.publicnode.com https://rpc.nodeflare.app/bnb/public/":path==='/arrivals'?payoutSources.join(' '):(path==='/payout'||path==='/batch'||path==='/orders'||path==='/project'||path==='/engine'||path==='/inspect'||path.startsWith('/research/')||path.endsWith('/walkthrough'))?"'none'":origins)+
    "; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'");
  res.writeHead(200,{'Content-Type':f.mime,'Content-Length':f.body.length});
  return res.end(req.method==='HEAD'?undefined:f.body);
 });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)serve().listen(Number(process.env.PORT||9091),'0.0.0.0');

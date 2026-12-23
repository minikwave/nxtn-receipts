/**
 * The page of Quote to Payout, the entry for the BNB Privacy Hackathon, served from this service under its own path.
 *
 * Its source is https://github.com/minikwave/quote-to-payout. The folder quote-to-payout/ here is a build of it, made
 * and copied with `node sync-site.mjs`, and source.json in it names the commit. Nothing of Receipts is shared with it:
 * it has its own headers, because it talks to a test network and to the encryption service, and Receipts does not.
 */
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {brotliCompressSync,constants,gzipSync} from 'node:zlib';

export const MOUNT='/quote-to-payout/';
const types={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png',woff2:'font/woff2',json:'application/json'};
/** Everything the page loads or talks to. The bucket holds the public encryption key and may change its name. */
const connect=['https://bsc-testnet-rpc.publicnode.com','https://ethereum-sepolia-rpc.publicnode.com','https://relayer.testnet.zama.org','https://*.s3.eu-west-1.amazonaws.com'].join(' ');
const policy="default-src 'none'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' blob: data: "+connect+"; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'";

const folder=new URL('quote-to-payout/',import.meta.url);
const files=new Map();
for(const name of readdirSync(folder,{recursive:true})){
  const path=String(name).replaceAll('\\','/');
  const type=types[path.split('.').pop()];
  if(!type||!path.includes('.'))continue;
  const body=readFileSync(new URL(path,folder));
  const text=/^text|svg|json/.test(type);
  files.set(path,{type,body,
    br:text?brotliCompressSync(body,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}):undefined,
    gzip:text?gzipSync(body):undefined});
}
const hash=createHash('sha256');
for(const [path,{body}] of [...files].sort(([a],[b])=>a<b?-1:1))hash.update(path).update(body);
export const siteRelease=hash.digest('hex').slice(0,16);

/** Answers a request under MOUNT and says whether it did. */
export function site(req,res,path){
  if(path===MOUNT.slice(0,-1)){res.writeHead(308,{location:MOUNT});res.end();return true}
  if(!path.startsWith(MOUNT))return false;
  const file=path.slice(MOUNT.length)||'index.html';
  const f=files.get(file);
  if(!f){res.writeHead(404,{'Content-Type':'text/plain'});res.end('Not found');return true}
  // A browser gives the encryption all its cores only to a page that is isolated from others.
  res.setHeader('Cross-Origin-Opener-Policy','same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy','require-corp');
  // A picture may be shown by the sites a link is shared on.
  res.setHeader('Cross-Origin-Resource-Policy',f.type==='image/png'?'cross-origin':'same-origin');
  res.setHeader('Content-Security-Policy',policy);
  res.setHeader('X-Site-Release',siteRelease);
  // Built files carry a hash in their name, so they never change.
  res.setHeader('Cache-Control',file.startsWith('assets/')?'public, max-age=31536000, immutable':'no-cache');
  const accepted=String(req.headers['accept-encoding']??'');
  const encoding=f.br&&/\bbr\b/.test(accepted)?'br':f.gzip&&/\bgzip\b/.test(accepted)?'gzip':undefined;
  const body=encoding?f[encoding]:f.body;
  if(f.br)res.setHeader('Vary','Accept-Encoding');
  if(encoding)res.setHeader('Content-Encoding',encoding);
  res.writeHead(200,{'Content-Type':f.type,'Content-Length':body.length});
  res.end(req.method==='HEAD'?undefined:body);
  return true;
}

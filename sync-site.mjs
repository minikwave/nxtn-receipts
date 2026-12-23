/**
 * Builds the page of Quote to Payout from a checkout of its repository and puts the result here.
 *
 *   node sync-site.mjs ../quote-to-payout
 *
 * It refuses a checkout with changes that are not committed, so source.json always names what is served.
 */
import {execFileSync} from 'node:child_process';
import {cpSync,rmSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const from=resolve(process.argv[2]??'../quote-to-payout');
const to=fileURLToPath(new URL('quote-to-payout',import.meta.url));
const run=(command,args,cwd,env)=>execFileSync(command,args,{cwd,encoding:'utf8',env:{...process.env,...env},stdio:['ignore','pipe','inherit']}).trim();
if(run('git',['status','--porcelain'],from))throw new Error(from+' has changes that are not committed');
const commit=run('git',['rev-parse','HEAD'],from);
if(!run('git',['branch','-r','--contains',commit],from))throw new Error(commit+' is not pushed');
run('npm',['ci','--no-audit','--no-fund'],from+'/web');
run('npm',['run','build'],from+'/web',{SITE_URL:'https://nexton-receipts-staging.up.railway.app/quote-to-payout'});
rmSync(to,{recursive:true,force:true});
cpSync(from+'/web/dist',to,{recursive:true});
writeFileSync(to+'/source.json',JSON.stringify({repository:'https://github.com/minikwave/quote-to-payout',commit})+'\n');
console.log('quote-to-payout/ is now a build of '+commit);

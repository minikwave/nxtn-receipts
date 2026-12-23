/**
 * The check of /arrivals on the command line, for lists too long or too private for a browser tab.
 *
 *   npm run arrivals -- payouts.csv report.csv
 *
 * Of the list, only the transaction hashes leave the machine. The report names addresses and amounts: do not commit it.
 */
import {readFileSync,writeFileSync} from 'node:fs';
import {checkPayouts,fetchCall,parsePayouts,reportCsv,summarize} from './src/lib/v2/arrivals.ts';

const [list,report]=process.argv.slice(2);
try{
  if(!list||!report)throw Error('usage: npm run arrivals -- <payouts.csv> <report.csv>');
  const {rows,unread}=parsePayouts(readFileSync(list,'utf8'));
  const results=await checkPayouts(rows,{call:fetchCall(),progress:(done,all)=>{if(process.stderr.isTTY)process.stderr.write('\r'+done+' / '+all)}});
  writeFileSync(report,'\uFEFF'+reportCsv(results,unread),{mode:0o600});
  process.stdout.write(JSON.stringify(summarize(results,unread),null,2)+'\n');
}catch(err){
  process.stderr.write((err instanceof Error?err.message:String(err))+'\n');
  process.exitCode=1;
}

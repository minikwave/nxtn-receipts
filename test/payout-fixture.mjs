// Synthetic records solely for local parser regression tests. The source label describes format only.
import {networks,decimal} from '../src/lib/v2/receipt-check.ts'
import {payoutSchema} from '../src/lib/v2/payout.ts'
export const address=c=>'0x'+c.repeat(40),digest=c=>'0x'+c.repeat(64)
export const terms={orderId:'TEST-1',gross:'10000',fee:'5',swap:'9988'}
export function receipt(index='12',units=9977000000n,chainId=8453,hash=digest('a')){
  const net=networks.find(n=>n.id===chainId),asset='USDC'
  return {version:1,mode:net.test?'TESTNET':'MAINNET',chainId,hash,block:'500',blockHash:digest('d'),
    timestamp:'2026-01-01T00:00:00.000Z',asset,contract:net.token.address,units:String(units),decimals:6,
    quantity:decimal(units,6),recipient:address('c'),sender:address('f'),index,kind:'TRANSFER',
    eventId:[chainId,hash,index].join(':'),attribution:'UNATTRIBUTED',finality:'NOT_ASSESSED',
    settlement:'NOT_ASSESSED',sources:[...net.urls],observedUTC:'2026-01-01T00:01:00.000Z',
    sourceMode:'LIVE_PAIR',publicReference:false}
}
export function line(r,scope='CHECK',order='TEST-1'){
  return [order,r.sender,scope,r.chainId,r.asset,r.contract,r.hash,r.index,r.recipient,r.quantity].join(',')
}
export const csv=(...rows)=>[payoutSchema,...rows].join('\n')
export const one=receipt(),second=receipt('18',6000000n)

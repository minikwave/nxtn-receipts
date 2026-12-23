import {sha256Hex} from './sha256.ts'

/**
 * Networks on which payout companies send dollar tokens. Each has public sources run by different operators.
 * The first two are asked, and the next one only when an answer is missing. When this list was made they still
 * returned transactions from a year ago (on Avalanche, dRPC went back a few months). No key is needed.
 * Solana is missing because only one such source answers a browser without a key.
 *
 * USDC contracts are the ones on https://developers.circle.com/stablecoins/usdc-contract-addresses.
 * USDT is matched by contract as well: the symbol and decimals of every contract here were read from both
 * sources. On BNB Smart Chain both tokens are the 18-decimal Binance-Peg versions. On Polygon, Arbitrum and
 * OP the USDT contracts are the ones wallets call USDT or USDT0.
 */
export type Token={symbol:'USDC'|'USDT'; address:string; decimals:number}
/** Without a key some sources take only a few questions a second. `pace` is the time to leave between two, in milliseconds. */
export type Source={url:string; reads?:'tronscan'; pace?:number}
export type Rail={
  id:number; names:string[]; name:string; explorer:string; sources:Source[]; tokens:Token[]
  // Contracts that look alike in a wallet. Money that arrived in one of these did not arrive in the token above.
  lookalikes:{label:string; address:string; decimals:number}[]
  base58?:true
}
const usdc=(address:string,decimals=6):Token=>({symbol:'USDC',address:address.toLowerCase(),decimals})
const usdt=(address:string,decimals=6):Token=>({symbol:'USDT',address:address.toLowerCase(),decimals})
const like=(label:string,address:string)=>({label,address:address.toLowerCase(),decimals:6})
const from=(...urls:string[]):Source[]=>urls.map(url=>({url}))

export const rails:Rail[]=[
  {id:1,names:['ethereum','eth'],name:'Ethereum',explorer:'https://etherscan.io/tx/',
    sources:from('https://eth.drpc.org','https://eth-mainnet.g.alchemy.com/public','https://cloudflare-eth.com','https://mainnet.gateway.tenderly.co'),
    tokens:[usdc('0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'),usdt('0xdAC17F958D2ee523a2206206994597C13D831ec7')],lookalikes:[]},
  {id:56,names:['bsc','bnb'],name:'BNB Smart Chain',explorer:'https://bscscan.com/tx/',
    sources:from('https://bsc-dataseed.bnbchain.org','https://bnb-mainnet.g.alchemy.com/public','https://bsc-dataseed1.defibit.io'),
    tokens:[usdc('0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',18),usdt('0x55d398326f99059fF775485246999027B3197955',18)],lookalikes:[]},
  {id:137,names:['polygon','matic'],name:'Polygon',explorer:'https://polygonscan.com/tx/',
    sources:from('https://polygon.drpc.org','https://rpc-mainnet.matic.quiknode.pro','https://polygon.gateway.tenderly.co'),
    tokens:[usdc('0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359'),usdt('0xc2132D05D31c914a87C6611C10748AEb04B58e8F')],
    lookalikes:[like('USDC.e','0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174')]},
  {id:43114,names:['avalanche','avax'],name:'Avalanche',explorer:'https://snowtrace.io/tx/',
    sources:from('https://api.avax.network/ext/bc/C/rpc','https://avalanche.drpc.org','https://avalanche-mainnet.gateway.tenderly.co'),
    tokens:[usdc('0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E'),usdt('0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7')],
    lookalikes:[like('USDC.e','0xA7D7079b0FEaD91F3e65f86E8915Cb59c1a4C664'),like('USDT.e','0xc7198437980c041c805A1EDcbA50c1Ce5db95118')]},
  {id:50,names:['xdc'],name:'XDC Network',explorer:'https://xdcscan.com/tx/',
    sources:from('https://rpc.ankr.com/xdc','https://xdc.drpc.org','https://rpc.xdc.network'),
    tokens:[usdc('0xfA2958CB79b0491CC627c1557F441eF849Ca8eb1')],lookalikes:[]},
  {id:42161,names:['arbitrum','arb'],name:'Arbitrum One',explorer:'https://arbiscan.io/tx/',
    sources:from('https://arb1.arbitrum.io/rpc','https://arb-mainnet.g.alchemy.com/public','https://arbitrum.drpc.org'),
    tokens:[usdc('0xaf88d065e77c8cC2239327C5EDb3A432268e5831'),usdt('0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9')],
    lookalikes:[like('USDC.e','0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8')]},
  {id:8453,names:['base'],name:'Base',explorer:'https://basescan.org/tx/',
    sources:from('https://base.drpc.org','https://base-mainnet.g.alchemy.com/public','https://mainnet.base.org','https://base.gateway.tenderly.co'),
    tokens:[usdc('0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'),usdt('0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2')],
    lookalikes:[like('USDbC','0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA')]},
  {id:10,names:['optimism','op'],name:'OP Mainnet',explorer:'https://optimistic.etherscan.io/tx/',
    sources:from('https://mainnet.optimism.io','https://optimism.drpc.org','https://optimism.gateway.tenderly.co'),
    tokens:[usdc('0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85'),usdt('0x94b008aA00579c1307B0EF2c499aD98a8ce58e58')],
    lookalikes:[like('USDC.e','0x7F5c764cBc14f9669B88837ca1490cCa17c31607'),like('USDT0','0x01bFF41798a0BcF287b996046Ca68b395DbC1071')]},
  // TronGrid answers the same calls as the others, with addresses in hex. Tronscan is an explorer with its own index.
  // People write the addresses in base58.
  {id:728126428,names:['tron','trx'],name:'Tron',explorer:'https://tronscan.org/#/transaction/',base58:true,
    sources:[{url:'https://api.trongrid.io/jsonrpc',pace:500},{url:'https://apilist.tronscanapi.com/api/transaction-info',reads:'tronscan',pace:500}],
    tokens:[usdt('0xa614f803B6FD780986A42c78Ec9c7f77e6DeD13C')],lookalikes:[like('USDC','0x3487b63D30B5B2C87fb7fFa8bcfADe38EAaC1abe')]}
]
export const railOf=(text:string)=>{
  const key=text.trim().toLowerCase()
  return rails.find(r=>String(r.id)===key||r.names.includes(key)||r.name.toLowerCase()===key)
}

const ALPHABET='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
/** The first four bytes of the double SHA-256, which end every Tron address. */
const checksum=(body:string)=>{
  const hash=(hex:string)=>sha256Hex(Uint8Array.from(hex.match(/../g)!,x=>parseInt(x,16)))
  return hash(hash(body)).slice(0,8)
}

/** A Tron address as people write it (T…) in the hex form its JSON-RPC uses, or null. Checks the checksum. */
export function tronToHex(text:string):string|null{
  if(!/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(text))return null
  let n=0n
  for(const c of text)n=n*58n+BigInt(ALPHABET.indexOf(c))
  const hex=n.toString(16).padStart(50,'0')
  if(hex.length!==50||!hex.startsWith('41'))return null
  const body=hex.slice(0,42)
  return checksum(body)===hex.slice(42)?'0x'+body.slice(2):null
}
export function hexToTron(address:string):string{
  const body='41'+address.slice(2)
  let n=BigInt('0x'+body+checksum(body)),out=''
  while(n>0n){out=ALPHABET[Number(n%58n)]+out;n/=58n}
  return out
}
/** The address in lower-case hex, or null when it is not one of this network. XDC wallets also write xdc… for 0x…. */
export function addressOn(rail:Rail,text:string):string|null{
  const value=text.trim()
  const hex=rail.base58?tronToHex(value):rail.id===50&&/^xdc[0-9a-fA-F]{40}$/i.test(value)?'0x'+value.slice(3):value
  return hex!==null&&/^0x[0-9a-fA-F]{40}$/.test(hex)&&!/^0x0+$/.test(hex)?hex.toLowerCase():null
}
export const showAddress=(rail:Rail,hex:string)=>rail.base58?hexToTron(hex):hex

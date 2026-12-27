// A selected-file checkpoint for an offline handoff. It does not know about copies that
// another reviewer has not supplied and never reserves an event or authorizes a payment.
import {mergeRegisters,readRegister,writeRegister,registerCapacity,registerSummary} from './claims.ts'
import type {ClaimEntry} from './claims.ts'
import {sha256Hex} from './sha256.ts'

const key=(entry:ClaimEntry)=>[entry.type,entry.event,entry.order,entry.round].join(':')
export type RegisterHandoff={
  version:1;kind:'NEXTON_REGISTER_HANDOFF';scope:'SELECTED_COPIES_ONLY';completeness:'UNVERIFIED';
  inputs:{files:number;distinctStates:number;repeatedStates:number;canonicalSha256:string[]};
  output:{canonicalSha256:string;claims:number;releases:number;events:number;activeClaims:number;contestedEvents:number};
  review:'HUMAN_REQUIRED';authenticated:false;atomicReservation:false;settlement:false;mayPay:false
}

export function registerHandoff(inputs:string[],output:string):RegisterHandoff{
  const merged=mergeRegisters(inputs),next=readRegister(output)
  if(next.register!==merged.register)throw Error('REGISTER_MISMATCH')
  const kept=new Set(next.entries.map(key))
  // The output may add this review's claims or explicit releases, but cannot drop any
  // selected input's earlier rounds, releases or conflicts.
  if(merged.entries.some(entry=>!kept.has(key(entry))))throw Error('REGISTER_HISTORY')
  const distinctTexts=[...new Set(inputs.map(raw=>writeRegister(readRegister(raw))))]
  const digests=distinctTexts.map(sha256Hex).sort()
  const capacity=registerCapacity(next),summary=registerSummary(next)
  return {version:1,kind:'NEXTON_REGISTER_HANDOFF',scope:'SELECTED_COPIES_ONLY',completeness:'UNVERIFIED',
    inputs:{files:inputs.length,distinctStates:digests.length,repeatedStates:inputs.length-digests.length,canonicalSha256:digests},
    output:{canonicalSha256:sha256Hex(writeRegister(next)),...capacity,
      activeClaims:summary.activeClaims,contestedEvents:summary.contestedEvents},
    review:'HUMAN_REQUIRED',authenticated:false,atomicReservation:false,settlement:false,mayPay:false}
}

export const writeRegisterHandoff=(note:RegisterHandoff)=>JSON.stringify(note,null,2)+'\n'

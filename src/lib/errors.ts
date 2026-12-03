import { CONTRACT_ERROR_MESSAGES } from './threadperk/abi'

export type TxErrorKind = 'cancelled' | 'failed'

/** Turns a wallet or RPC error into a plain-English message. A closed wallet prompt is `cancelled`, not a failure. */
export function describeTxError(error: unknown): { kind: TxErrorKind; message: string } {
  const e = error as { code?: number; shortMessage?: string; message?: string; cause?: { code?: number; name?: string } }
  const raw = `${e?.shortMessage ?? ''} ${e?.message ?? ''}`
  if (e?.code === 4001 || e?.cause?.code === 4001 || /user rejected|user denied|rejected the request|cancell?ed/i.test(raw)) {
    return { kind: 'cancelled', message: 'You closed the wallet before confirming. Nothing was sent and your draft is safe.' }
  }
  for (const [name, text] of Object.entries(CONTRACT_ERROR_MESSAGES)) {
    if (raw.includes(name)) return { kind: 'failed', message: text }
  }
  if (/insufficient funds|exceeds the balance|exceeds balance/i.test(raw)) {
    return { kind: 'failed', message: 'Your wallet does not have enough USDC for the reward plus the network fee. Add USDC and try again.' }
  }
  if (/chain|network/i.test(raw) && /mismatch|switch|wrong/i.test(raw)) {
    return { kind: 'failed', message: 'Your wallet is on a different network. Switch networks and try again.' }
  }
  if (/timeout|fetch|network error|failed to fetch/i.test(raw)) {
    return { kind: 'failed', message: 'The network is slow right now. Check your connection and try again.' }
  }
  return { kind: 'failed', message: 'The transaction could not be sent. Nothing was charged. Please try again.' }
}

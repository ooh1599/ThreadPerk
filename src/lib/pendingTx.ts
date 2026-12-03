import { NETWORK } from './threadperk/active'

export interface LocalPendingTx {
  questionId: string
  hash: `0x${string}`
  kind: 'fund' | 'award' | 'refund'
}

const KEY = `threadperk-pending-${NETWORK.key}`

function readAll(): LocalPendingTx[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as LocalPendingTx[]
  } catch {
    return []
  }
}

/** Remembers a submitted transaction so a refresh can re-attach it to its question. */
export function rememberPendingTx(tx: LocalPendingTx) {
  const all = readAll().filter((t) => t.hash !== tx.hash)
  localStorage.setItem(KEY, JSON.stringify([...all, tx]))
}

export function pendingTxsFor(questionId: string): LocalPendingTx[] {
  return readAll().filter((t) => t.questionId === questionId)
}

export function forgetPendingTx(hash: string) {
  localStorage.setItem(KEY, JSON.stringify(readAll().filter((t) => t.hash !== hash)))
}

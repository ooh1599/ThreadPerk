import { useState, type ReactNode } from 'react'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import type { PublicClient } from 'viem'
import { announce } from '@/lib/announce'
import { api } from '@/lib/api'
import { describeTxError } from '@/lib/errors'
import { CONTRACT_ERROR_MESSAGES } from '@/lib/threadperk/abi'
import { rememberPendingTx } from '@/lib/pendingTx'
import { APP_CHAIN_ID, CHAIN_ID, NETWORK } from '@/lib/threadperk/active'
import { formatFeeUsdc, formatNativeAsUsdc } from '@/lib/threadperk/format'
import { useFee } from '@/hooks/useFee'
import { Button, Dialog, ErrorNotice, InfoNotice, ReviewRow, Spinner } from './ui'

export type WriteContract = ReturnType<typeof useWriteContract>['writeContractAsync']

interface Props {
  title: string
  note: ReactNode
  questionPk: string
  kind: 'award' | 'refund'
  /** Rows shown above the fee rows. */
  rows: { label: string; value: ReactNode; mono?: boolean }[]
  confirmLabel: string
  estimate: (client: PublicClient, account: `0x${string}`) => Promise<bigint>
  send: (write: WriteContract) => Promise<`0x${string}`>
  onClose: () => void
  onSubmitted: () => void
}

/** Shared review step for settling an escrow: shows who is paid, the amount, and the fee the asker pays. */
export function SettleDialog({ title, note, questionPk, kind, rows, confirmLabel, estimate, send, onClose, onSubmitted }: Props) {
  const { address, chainId } = useAccount()
  const client = usePublicClient({ chainId: APP_CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const [phase, setPhase] = useState<'review' | 'wallet'>('review')
  const [notice, setNotice] = useState<{ kind: 'cancelled' | 'failed'; message: string } | null>(null)

  const wrongNetwork = chainId !== CHAIN_ID
  const feeState = useFee(client && address && !wrongNetwork ? () => estimate(client, address) : null, `${kind}-${questionPk}-${address}-${chainId}`)
  // A known contract error during estimation means the call would revert: do not open the wallet.
  const knownRevert = feeState.error ? Object.keys(CONTRACT_ERROR_MESSAGES).some((name) => feeState.error!.includes(name)) : false
  const blocked = feeState.error && knownRevert ? describeTxError(new Error(feeState.error)) : null
  const hardBlock = !!blocked || wrongNetwork || !address

  const confirm = async () => {
    setNotice(null)
    if (!address) {
      setNotice({ kind: 'failed', message: 'Connect your wallet before continuing.' })
      return
    }
    if (chainId !== CHAIN_ID) {
      setNotice({ kind: 'failed', message: `Switch your wallet to ${NETWORK.label} before continuing.` })
      return
    }
    setPhase('wallet')
    try {
      const hash = await send(writeContractAsync)
      rememberPendingTx({ questionId: questionPk, hash, kind })
      await api.recordTx(questionPk, hash, kind).catch(() => undefined)
      announce(kind === 'award' ? 'Payment sent. Waiting for confirmation.' : 'Refund sent. Waiting for confirmation.')
      onSubmitted()
    } catch (error) {
      const parsed = describeTxError(error)
      setNotice(parsed)
      setPhase('review')
      announce(parsed.message, parsed.kind === 'failed')
    }
  }

  const busy = phase === 'wallet'
  return (
    <Dialog open onClose={busy ? () => undefined : onClose} title={title} describedBy="settle-note">
      <div id="settle-note" className="mb-3 text-cocoa">
        {note}
      </div>
      <dl className="rounded-lg border border-line px-4">
        {rows.map((row) => (
          <ReviewRow key={row.label} label={row.label} value={row.value} mono={row.mono} />
        ))}
        <ReviewRow label="Estimated network fee (paid by you)" value={feeState.loading ? 'Estimating…' : feeState.fee !== null ? `${formatFeeUsdc(CHAIN_ID, feeState.fee)} USDC` : 'Unavailable'} strong />
      </dl>
      <div className="mt-4 space-y-3" aria-live="polite">
        {wrongNetwork ? <ErrorNotice title={`Wrong network`} message={`Switch your wallet to ${NETWORK.label} to complete this transaction.`} /> : null}
        {hardBlock && blocked ? <ErrorNotice title="This cannot go through" message={blocked.message} /> : null}
        {!hardBlock && feeState.error ? <ErrorNotice title="Could not estimate the fee" message="The network could not estimate the fee right now. You can still try to send it." /> : null}
        {notice?.kind === 'cancelled' ? <InfoNotice tone="neutral">{notice.message}</InfoNotice> : null}
        {notice?.kind === 'failed' ? <ErrorNotice message={notice.message} actionLabel="Try again" onAction={() => void confirm()} /> : null}
        {busy ? <InfoNotice>Confirm the transaction in your wallet.</InfoNotice> : null}
      </div>
      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button variant="primary" onClick={() => void confirm()} disabled={busy || feeState.loading || !!hardBlock}>
          {busy ? <Spinner /> : null}
          {busy ? 'Waiting for wallet' : confirmLabel}
        </Button>
      </div>
    </Dialog>
  )
}

export { formatNativeAsUsdc }

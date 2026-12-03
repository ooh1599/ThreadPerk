import { useState } from 'react'
import { useAccount, usePublicClient, useWriteContract } from 'wagmi'
import { announce } from '@/lib/announce'
import { api, type PreparedFund } from '@/lib/api'
import { describeTxError } from '@/lib/errors'
import { rememberPendingTx } from '@/lib/pendingTx'
import { factoryAbi } from '@/lib/threadperk/abi'
import { APP_CHAIN_ID, CHAIN_ID, NETWORK } from '@/lib/threadperk/active'
import { formatDeadline, formatFeeUsdc, formatNativeAsUsdc } from '@/lib/threadperk/format'
import { navigate } from '@/lib/router'
import { useFee } from '@/hooks/useFee'
import { Button, Dialog, ErrorNotice, InfoNotice, ReviewRow, Spinner } from './ui'

interface Props {
  prepared: PreparedFund
  onClose: () => void
}

/** Funding review: deposit, estimated network fee and total, then one wallet transaction. */
export function FundReview({ prepared, onClose }: Props) {
  const { address } = useAccount()
  const client = usePublicClient({ chainId: APP_CHAIN_ID })
  const { writeContractAsync } = useWriteContract()
  const [phase, setPhase] = useState<'review' | 'wallet' | 'submitting'>('review')
  const [notice, setNotice] = useState<{ kind: 'cancelled' | 'failed'; message: string } | null>(null)

  const rewardWei = BigInt(prepared.rewardWei!)
  const questionId = prepared.questionId!
  const deadline = BigInt(prepared.deadline!)
  const factory = prepared.factory!
  const question = prepared.question

  const feeState = useFee(
    address && client
      ? () => client.estimateContractGas({ address: factory, abi: factoryAbi, functionName: 'createQuestion', args: [questionId, deadline], value: rewardWei, account: address })
      : null,
    `${questionId}-${deadline}-${address}`,
  )
  const total = feeState.fee !== null ? rewardWei + feeState.fee : null

  const confirm = async () => {
    if (!client || !address) return
    setNotice(null)
    setPhase('wallet')
    try {
      // A retried publish never makes a second deposit: if the escrow already exists, just recover it.
      const existing = await client.readContract({ address: factory, abi: factoryAbi, functionName: 'escrowOf', args: [address, questionId] })
      if (existing !== '0x0000000000000000000000000000000000000000') {
        await api.sync(question.id)
        announce('This question was already funded. Opening it now.')
        onClose()
        navigate(`/q/${question.id}`)
        return
      }
      const hash = await writeContractAsync({
        address: factory,
        abi: factoryAbi,
        functionName: 'createQuestion',
        args: [questionId, deadline],
        value: rewardWei,
        chainId: APP_CHAIN_ID,
      })
      setPhase('submitting')
      rememberPendingTx({ questionId: question.id, hash, kind: 'fund' })
      await api.recordTx(question.id, hash, 'fund').catch(() => undefined)
      localStorage.removeItem(`threadperk-form-${NETWORK.key}`)
      announce('Funding transaction sent. Waiting for confirmation.')
      onClose()
      navigate(`/q/${question.id}`)
    } catch (error) {
      const parsed = describeTxError(error)
      setNotice(parsed)
      setPhase('review')
      announce(parsed.message, parsed.kind === 'failed')
    }
  }

  const busy = phase !== 'review'
  const amount = formatNativeAsUsdc(CHAIN_ID, rewardWei)

  return (
    <Dialog open onClose={busy ? () => undefined : onClose} title="Review and fund" describedBy="fund-review-note">
      <p id="fund-review-note" className="mb-3 text-cocoa">
        Your reward goes into its own escrow on {NETWORK.label}. You can award it to one answer before the cutoff, or take it back after.
      </p>
      <dl className="rounded-lg border border-line px-4">
        <ReviewRow label="Reward deposit" value={`${amount} USDC`} />
        <ReviewRow label="Estimated network fee" value={feeState.loading ? 'Estimating…' : feeState.fee !== null ? `${formatFeeUsdc(CHAIN_ID, feeState.fee)} USDC` : 'Unavailable'} />
        <ReviewRow label="Estimated total leaving your wallet" value={total !== null ? `${formatNativeAsUsdc(CHAIN_ID, total)} USDC` : feeState.loading ? 'Estimating…' : 'Unavailable'} strong />
        <ReviewRow label="Answers close" value={formatDeadline(new Date(Number(deadline) * 1000).toISOString())} />
      </dl>

      <div className="mt-4 space-y-3" aria-live="polite">
        {feeState.error ? (
          <ErrorNotice title="Could not estimate the fee" message="Your wallet may not have enough USDC for the reward plus the network fee, or the network is busy. You can still try to send it." />
        ) : null}
        {notice?.kind === 'cancelled' ? <InfoNotice tone="neutral">{notice.message}</InfoNotice> : null}
        {notice?.kind === 'failed' ? <ErrorNotice message={notice.message} actionLabel="Try again" onAction={() => void confirm()} /> : null}
        {phase === 'wallet' ? <InfoNotice>Confirm the transaction in your wallet.</InfoNotice> : null}
      </div>

      <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Back to edit
        </Button>
        <Button variant="primary" onClick={() => void confirm()} disabled={busy || feeState.loading}>
          {busy ? <Spinner /> : null}
          {phase === 'wallet' ? 'Waiting for wallet' : phase === 'submitting' ? 'Sending' : `Fund ${amount} USDC`}
        </Button>
      </div>
    </Dialog>
  )
}

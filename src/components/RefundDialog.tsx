import { escrowAbi } from '@/lib/threadperk/abi'
import { APP_CHAIN_ID, CHAIN_ID } from '@/lib/threadperk/active'
import { formatNativeAsUsdc } from '@/lib/threadperk/format'
import type { QuestionDto } from '@/lib/threadperk/rules'
import { SettleDialog } from './SettleDialog'

export function RefundDialog({ question, onClose, onSubmitted }: { question: QuestionDto; onClose: () => void; onSubmitted: () => void }) {
  const escrow = question.escrow!
  const amount = formatNativeAsUsdc(CHAIN_ID, question.rewardWei)
  return (
    <SettleDialog
      title={`Refund ${amount} USDC`}
      note="The deadline has passed and no answer was paid. The full reward returns to your wallet."
      questionPk={question.id}
      kind="refund"
      confirmLabel={`Refund ${amount} USDC`}
      rows={[
        { label: 'Returned to', value: question.asker, mono: true },
        { label: 'Refund from escrow', value: `${amount} USDC` },
      ]}
      estimate={(client, account) => client.estimateContractGas({ address: escrow, abi: escrowAbi, functionName: 'refund', account })}
      send={(write) => write({ address: escrow, abi: escrowAbi, functionName: 'refund', chainId: APP_CHAIN_ID })}
      onClose={onClose}
      onSubmitted={onSubmitted}
    />
  )
}

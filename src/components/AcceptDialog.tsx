import { escrowAbi } from '@/lib/threadperk/abi'
import { APP_CHAIN_ID, CHAIN_ID } from '@/lib/threadperk/active'
import { formatNativeAsUsdc } from '@/lib/threadperk/format'
import { hashAnswerText } from '@/lib/threadperk/typed'
import type { PostDto, QuestionDto } from '@/lib/threadperk/rules'
import { Markdown } from './Markdown'
import { SettleDialog } from './SettleDialog'

/** Award review: the full recipient address, what they receive, and the fee the asker pays. */
export function AcceptDialog({ question, answer, onClose, onSubmitted }: { question: QuestionDto; answer: PostDto; onClose: () => void; onSubmitted: () => void }) {
  const escrow = question.escrow!
  const amount = formatNativeAsUsdc(CHAIN_ID, question.rewardWei)
  // The payment is checked against the exact text the author signed.
  const textHash = hashAnswerText(answer.body)
  const args = [answer.id as `0x${string}`, textHash, answer.author, answer.signature!] as const
  const excerpt = answer.body.length > 180 ? `${answer.body.slice(0, 180)}…` : answer.body

  return (
    <SettleDialog
      title={`Accept & pay ${amount} USDC`}
      note="This releases the reward that is already in escrow to the author of this answer. It cannot be undone."
      questionPk={question.id}
      kind="award"
      confirmLabel={`Accept & pay ${amount} USDC`}
      rows={[
        { label: 'Selected answer', value: <div className="text-left sm:text-right [&_pre]:text-left"><Markdown source={excerpt} /></div> },
        { label: 'Recipient wallet', value: answer.author, mono: true },
        { label: 'Paid from escrow', value: `${amount} USDC` },
        { label: 'Recipient receives', value: `${amount} USDC` },
        { label: 'Additional bounty from your wallet', value: '0.00 USDC' },
      ]}
      estimate={(client, account) => client.estimateContractGas({ address: escrow, abi: escrowAbi, functionName: 'award', args, account })}
      send={(write) => write({ address: escrow, abi: escrowAbi, functionName: 'award', args, chainId: APP_CHAIN_ID })}
      onClose={onClose}
      onSubmitted={onSubmitted}
    />
  )
}

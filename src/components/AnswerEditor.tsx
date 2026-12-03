import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAccount, useSignTypedData } from 'wagmi'
import { toHex } from 'viem'
import { announce } from '@/lib/announce'
import { api, ApiError } from '@/lib/api'
import { describeTxError } from '@/lib/errors'
import { CHAIN_ID } from '@/lib/threadperk/active'
import { formatDeadline } from '@/lib/threadperk/format'
import { LIMITS, type QuestionDto } from '@/lib/threadperk/rules'
import { answerTypedData } from '@/lib/threadperk/typed'
import { useWalletReady } from '@/hooks/useWalletReady'
import { Button, ErrorNotice, InfoNotice, Spinner } from './ui'
import { MarkdownEditor } from './MarkdownEditor'

/** Writes an answer and signs it (EIP-712) so the exact text can be paid later. Free for the respondent: no gas. */
export function AnswerEditor({ question }: { question: QuestionDto }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ kind: 'cancelled' | 'failed'; message: string } | null>(null)
  const { address } = useAccount()
  const { signTypedDataAsync } = useSignTypedData()
  const { ensureReady } = useWalletReady()
  const queryClient = useQueryClient()

  const submit = async () => {
    setNotice(null)
    if (!text.trim()) {
      setNotice({ kind: 'failed', message: 'Write your answer first.' })
      return
    }
    if (!(await ensureReady()) || !address || !question.escrow) return
    setBusy(true)
    try {
      const body = text.trim()
      const answerId = toHex(crypto.getRandomValues(new Uint8Array(32)))
      const signature = await signTypedDataAsync(answerTypedData({ chainId: CHAIN_ID, escrow: question.escrow, answerId, text: body, author: address }))
      await api.postAnswer(question.id, { answerId, body, signature })
      setText('')
      announce('Your signed answer was posted.')
      await queryClient.invalidateQueries({ queryKey: ['thread', question.id] })
    } catch (error) {
      const parsed = error instanceof ApiError ? { kind: 'failed' as const, message: error.message } : describeTxError(error)
      const message = parsed.kind === 'cancelled' ? 'Signing was cancelled. Your answer is still here and was not posted.' : parsed.message
      setNotice({ kind: parsed.kind, message })
      announce(message, parsed.kind === 'failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section aria-labelledby="answer-editor-title" className="space-y-3 rounded-2xl border border-line bg-porcelain p-4 sm:p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 id="answer-editor-title" className="text-xl font-bold">
          Your answer
        </h2>
        <p className="text-sm text-cocoa">Answers close {formatDeadline(question.deadline)}</p>
      </div>
      <MarkdownEditor
        id="answer-text"
        label="Write your answer"
        value={text}
        onChange={setText}
        maxLength={LIMITS.answerMax}
        rows={7}
        placeholder="Explain what fixed it. Use a code block for settings or commands."
        hint="Posting asks for a free wallet signature. It costs you no gas."
      />
      {notice?.kind === 'cancelled' ? <InfoNotice tone="neutral">{notice.message}</InfoNotice> : null}
      {notice?.kind === 'failed' ? <ErrorNotice message={notice.message} actionLabel="Try again" onAction={() => void submit()} /> : null}
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => void submit()} disabled={busy}>
          {busy ? <Spinner /> : null}
          {busy ? 'Signing and posting' : 'Sign & post answer'}
        </Button>
      </div>
    </section>
  )
}

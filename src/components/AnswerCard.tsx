import { clsx } from 'clsx'
import { NETWORK } from '@/lib/threadperk/active'
import { shortAddress, formatDeadline } from '@/lib/threadperk/format'
import { txUrl } from '@/lib/threadperk/networks'
import type { PostDto, QuestionDto } from '@/lib/threadperk/rules'
import { Button, ExternalLink, PaidBadge } from './ui'
import { Markdown } from './Markdown'
import { CommentForm } from './CommentForm'

export function AuthorLabel({ address, asker, viewer, prefix }: { address: string; asker: string; viewer: string | null; prefix?: string }) {
  const you = viewer?.toLowerCase() === address.toLowerCase()
  const isAsker = asker.toLowerCase() === address.toLowerCase()
  return (
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-cocoa">
      {prefix ? <span>{prefix}</span> : null}
      <span className="font-mono text-espresso" title={address}>
        {shortAddress(address)}
      </span>
      <span className="tp-sr-only">{address}</span>
      {isAsker ? <span className="rounded border border-line px-1.5 text-xs font-bold text-espresso">Asker</span> : null}
      {you ? <span className="rounded border border-line px-1.5 text-xs font-bold text-espresso">You</span> : null}
    </p>
  )
}

interface Props {
  question: QuestionDto
  answer: PostDto
  comments: PostDto[]
  viewer: string | null
  pinned?: boolean
  canAccept: boolean
  acceptLabel: string
  onAccept: (answer: PostDto) => void
}

export function AnswerCard({ question, answer, comments, viewer, pinned, canAccept, acceptLabel, onAccept }: Props) {
  return (
    <article id={`answer-${answer.id}`} aria-label={`${pinned ? 'Accepted answer' : 'Answer'} by ${answer.author}`} className={clsx('rounded-2xl border bg-porcelain p-4 sm:p-5', pinned ? 'border-paid-text border-l-4' : 'border-line')}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        {pinned ? <PaidBadge label="Accepted answer" /> : <AuthorLabel address={answer.author} asker={question.asker} viewer={viewer} prefix="Answer by" />}
        {pinned ? <span className="font-mono text-sm break-all text-cocoa">Signed answer</span> : null}
      </div>
      {pinned ? (
        <div className="mb-3 space-y-1 text-sm">
          <p className="text-cocoa">Author wallet</p>
          <p className="break-all font-mono">{answer.author}</p>
        </div>
      ) : null}

      <Markdown source={answer.body} />

      {pinned && question.settleTx ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
          <PaidBadge amount={question.rewardUsdc} label="Paid" />
          <ExternalLink href={txUrl(NETWORK, question.settleTx)}>View receipt</ExternalLink>
        </div>
      ) : null}

      {canAccept ? (
        <div className="mt-4">
          <Button variant="primary" onClick={() => onAccept(answer)}>
            {acceptLabel}
          </Button>
        </div>
      ) : null}

      <div className="mt-4 space-y-3 border-t border-line pt-3">
        {comments.length > 0 ? (
          <ul aria-label="Replies" className="space-y-3 border-l-2 border-line pl-3 sm:pl-4">
            {comments.map((c) => (
              <li key={c.id} className="space-y-1">
                <AuthorLabel address={c.author} asker={question.asker} viewer={viewer} />
                <Markdown source={c.body} />
                <p className="text-xs text-cocoa">{formatDeadline(c.createdAt)}</p>
              </li>
            ))}
          </ul>
        ) : null}
        <CommentForm id={`reply-${answer.id}`} questionPk={question.id} parentId={answer.id} label="Your reply" submitLabel="Post reply" />
      </div>
    </article>
  )
}

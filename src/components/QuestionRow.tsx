import { CheckCircle2, Clock, MessageSquare } from 'lucide-react'
import { Link } from '@/lib/router'
import { formatDeadline } from '@/lib/threadperk/format'
import type { QuestionDto } from '@/lib/threadperk/rules'
import { FundedBadge, Tag } from './ui'
import { StatusBadge } from './StatusBadges'

export function QuestionRow({ q }: { q: QuestionDto }) {
  const active = q.status === 'open' || q.status === 'confirming'
  const settled = q.status === 'paid' || q.status === 'refunded'

  return (
    <li>
      <article className="group tp-card relative overflow-hidden p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-terracotta/40 hover:shadow-card-hover sm:p-5">
        <div
          aria-hidden
          className="absolute inset-y-0 left-0 w-1 bg-transparent transition-colors duration-200 group-hover:bg-terracotta"
        />
        <div className="grid grid-cols-1 gap-x-6 gap-y-3.5 md:grid-cols-[minmax(0,1fr)_auto]">
          <h2 className="text-lg font-bold leading-snug text-espresso md:col-start-1 md:row-start-1 sm:text-[1.15rem]">
            <Link
              to={`/q/${q.id}`}
              className="break-words text-espresso transition-colors group-hover:text-terracotta-hover hover:underline hover:underline-offset-4"
            >
              {q.title}
            </Link>
          </h2>
          <div className="flex flex-wrap items-center gap-2 md:col-start-2 md:row-span-2 md:row-start-1 md:flex-col md:items-end md:justify-start">
            <FundedBadge amount={q.rewardUsdc} />
            <StatusBadge status={q.status} />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 md:col-start-1 md:row-start-2">
            {q.tags.length > 0 ? (
              <ul aria-label="Tags" className="flex flex-wrap gap-1.5">
                {q.tags.map((tag) => (
                  <li key={tag}>
                    <Tag>{tag}</Tag>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-cocoa">
              <span className="tp-num inline-flex items-center gap-1.5">
                <MessageSquare aria-hidden className="h-3.5 w-3.5 opacity-75" />
                {q.answerCount} {q.answerCount === 1 ? 'answer' : 'answers'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {settled ? (
                  <CheckCircle2 aria-hidden className="h-3.5 w-3.5 text-paid-text" />
                ) : (
                  <Clock aria-hidden className="h-3.5 w-3.5 opacity-75" />
                )}
                {active
                  ? `Closes ${formatDeadline(q.deadline)}`
                  : settled
                    ? 'Settled onchain'
                    : `Closed ${formatDeadline(q.deadline)}`}
              </span>
            </div>
          </div>
        </div>
      </article>
    </li>
  )
}

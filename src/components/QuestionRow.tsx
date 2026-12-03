import { Link } from '@/lib/router'
import { formatDeadline } from '@/lib/threadperk/format'
import type { QuestionDto } from '@/lib/threadperk/rules'
import { FundedBadge, Tag } from './ui'
import { StatusBadge } from './StatusBadges'

export function QuestionRow({ q }: { q: QuestionDto }) {
  const active = q.status === 'open' || q.status === 'confirming'
  return (
    <li>
      <article className="rounded-xl border border-line bg-porcelain p-4 sm:p-5">
        <div className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-[minmax(0,1fr)_13rem]">
          <h2 className="text-lg font-bold leading-snug md:col-start-1 md:row-start-1">
            <Link to={`/q/${q.id}`} className="break-words text-espresso underline-offset-4 hover:underline">
              {q.title}
            </Link>
          </h2>
          <div className="flex flex-wrap items-center gap-2 md:col-start-2 md:row-span-2 md:row-start-1 md:flex-col md:items-end md:justify-start">
            <FundedBadge amount={q.rewardUsdc} />
            <StatusBadge status={q.status} />
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 md:col-start-1 md:row-start-2">
            {q.tags.length > 0 ? (
              <ul aria-label="Tags" className="flex flex-wrap gap-2">
                {q.tags.map((tag) => (
                  <li key={tag}>
                    <Tag>{tag}</Tag>
                  </li>
                ))}
              </ul>
            ) : null}
            <span className="tp-num text-sm text-cocoa">
              {q.answerCount} {q.answerCount === 1 ? 'answer' : 'answers'}
            </span>
            <span className="text-sm text-cocoa">
              {active
                ? `Closes ${formatDeadline(q.deadline)}`
                : q.status === 'paid' || q.status === 'refunded'
                  ? 'Settled onchain'
                  : `Closed ${formatDeadline(q.deadline)}`}
            </span>
          </div>
        </div>
      </article>
    </li>
  )
}

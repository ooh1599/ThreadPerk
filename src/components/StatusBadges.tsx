import type { QuestionStatus } from '@/lib/threadperk/rules'
import { OpenBadge, PaidBadge, PendingBadge, RefundAvailableBadge, RefundedBadge } from './ui'

/** The question's lifecycle label, derived from confirmed escrow state. */
export function StatusBadge({ status }: { status: QuestionStatus }) {
  switch (status) {
    case 'paid':
      return <PaidBadge label="Paid" />
    case 'refunded':
      return <RefundedBadge />
    case 'confirming':
      return <PendingBadge />
    case 'refund_available':
      return <RefundAvailableBadge />
    case 'draft':
      return <span className="inline-flex min-h-7 items-center rounded-md border border-outline px-2.5 text-sm font-bold">Draft</span>
    default:
      return <OpenBadge />
  }
}

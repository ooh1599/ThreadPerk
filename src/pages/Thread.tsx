import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft } from 'lucide-react'
import { announce } from '@/lib/announce'
import { api, ApiError } from '@/lib/api'
import { forgetPendingTx, pendingTxsFor } from '@/lib/pendingTx'
import { Link } from '@/lib/router'
import { NETWORK } from '@/lib/threadperk/active'
import { formatDeadline } from '@/lib/threadperk/format'
import { txUrl, addressUrl } from '@/lib/threadperk/networks'
import type { PostDto, QuestionDto } from '@/lib/threadperk/rules'
import { useAuth } from '@/hooks/useAuth'
import { AcceptDialog } from '@/components/AcceptDialog'
import { AnswerCard, AuthorLabel } from '@/components/AnswerCard'
import { AnswerEditor } from '@/components/AnswerEditor'
import { CommentForm } from '@/components/CommentForm'
import { Markdown } from '@/components/Markdown'
import { RefundDialog } from '@/components/RefundDialog'
import { StatusBadge } from '@/components/StatusBadges'
import { Button, ButtonLink, ErrorNotice, ExternalLink, FundedBadge, InfoNotice, PaidBadge, RefundedBadge, Tag } from '@/components/ui'

const LABELS: Record<string, string> = { fund: 'funding', award: 'payment', refund: 'refund' }

function RewardPanel({ q }: { q: QuestionDto }) {
  const closed = q.status === 'paid' || q.status === 'refunded'
  return (
    <section aria-label="Reward" className="tp-card relative overflow-hidden p-4 sm:p-5">
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-terracotta via-caramel to-terracotta/40"
      />
      <div className="space-y-3 pt-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          {q.status === 'paid' ? <PaidBadge amount={q.rewardUsdc} label="Paid" /> : q.status === 'refunded' ? <RefundedBadge amount={q.rewardUsdc} /> : <FundedBadge amount={q.rewardUsdc} />}
          {q.status !== 'paid' && q.status !== 'refunded' ? <StatusBadge status={q.status} /> : null}
          {q.status === 'paid' ? <span className="text-sm font-medium text-cocoa">Payment confirmed onchain</span> : null}
          {q.status === 'refunded' ? <span className="text-sm font-medium text-cocoa">Refund confirmed onchain</span> : null}
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-cocoa">{closed ? 'Closed' : 'Answers close'}</dt>
            <dd className="tp-num font-bold text-espresso">{formatDeadline(q.deadline)}</dd>
          </div>
          {q.escrow ? (
            <div>
              <dt className="text-cocoa">Escrow contract</dt>
              <dd>
                <ExternalLink href={addressUrl(NETWORK, q.escrow)} className="break-all font-mono text-sm">
                  {q.escrow}
                </ExternalLink>
              </dd>
            </div>
          ) : null}
        </dl>
        {q.status === 'paid' && q.settleTx ? (
          <p className="text-sm">
            <ExternalLink href={txUrl(NETWORK, q.settleTx)}>View payment receipt</ExternalLink>
          </p>
        ) : null}
        {q.status === 'refunded' && q.settleTx ? (
          <p className="text-sm">
            <ExternalLink href={txUrl(NETWORK, q.settleTx)}>View refund receipt</ExternalLink>
          </p>
        ) : null}
      </div>
    </section>
  )
}

export default function Thread({ id }: { id: string }) {
  const queryClient = useQueryClient()
  const { signedInAddress } = useAuth()
  const [accepting, setAccepting] = useState<PostDto | null>(null)
  const [refunding, setRefunding] = useState(false)
  const previous = useRef<string | null>(null)

  const query = useQuery({
    queryKey: ['thread', id],
    queryFn: () => api.thread(id),
    // Re-fetch fast while a transaction is confirming.
    refetchInterval: (q) => (q.state.data?.question.pending.some((p) => p.status === 'pending') ? 3000 : 20_000),
    retry: (count, error) => !(error instanceof ApiError && error.status === 404) && count < 2,
  })
  const question = query.data?.question
  const posts = useMemo(() => query.data?.posts ?? [], [query.data])
  const waiting = !!question?.pending.some((p) => p.status === 'pending')

  // Re-attach transactions saved before a refresh, then ask the server to confirm from chain events.
  useEffect(() => {
    if (!query.data) return
    const known = new Set(query.data.question.pending.map((p) => p.hash.toLowerCase()))
    for (const tx of pendingTxsFor(id)) {
      if (!known.has(tx.hash.toLowerCase()) && signedInAddress) void api.recordTx(id, tx.hash, tx.kind).then(() => queryClient.invalidateQueries({ queryKey: ['thread', id] })).catch(() => undefined)
    }
  }, [query.data, id, signedInAddress, queryClient])

  useEffect(() => {
    if (!waiting) return
    const t = window.setInterval(() => void api.sync(id).catch(() => undefined), 4000)
    return () => window.clearInterval(t)
  }, [waiting, id])

  // Labeled status changes for screen readers.
  useEffect(() => {
    if (!question) return
    const state = `${question.status}:${question.pending.map((p) => p.status).join(',')}`
    if (previous.current && previous.current !== state) {
      if (question.status === 'paid') announce('Payment confirmed. This thread is now marked Paid.')
      else if (question.status === 'refunded') announce('Refund confirmed.')
      else if (question.status === 'confirming') announce('Transaction confirming.')
      else if (question.pending.some((p) => p.status === 'failed')) announce('A transaction failed. No funds moved.', true)
      else if (previous.current.startsWith('confirming') || previous.current.startsWith('draft')) announce('Funding confirmed. This question is live.')
    }
    previous.current = state
    if (question.status === 'paid' || question.status === 'refunded' || question.status === 'open') {
      for (const p of pendingTxsFor(id)) forgetPendingTx(p.hash)
    }
  }, [question, id])

  const { answers, repliesByParent, clarifications } = useMemo(() => {
    const answers = posts.filter((p) => p.kind === 'answer')
    const comments = posts.filter((p) => p.kind === 'comment')
    const repliesByParent = new Map<string, PostDto[]>()
    for (const c of comments) if (c.parentId) repliesByParent.set(c.parentId, [...(repliesByParent.get(c.parentId) ?? []), c])
    return { answers, repliesByParent, clarifications: comments.filter((c) => !c.parentId) }
  }, [posts])

  if (query.isLoading) return <p role="status" className="py-12 text-center text-cocoa">Loading thread…</p>
  if (query.isError || !question) {
    const missing = query.error instanceof ApiError && query.error.status === 404
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <ErrorNotice title={missing ? 'We could not find that question' : 'We could not load this thread'} message={missing ? 'It may have been removed, or it is a draft that belongs to another wallet.' : 'Check your connection and try again.'} actionLabel={missing ? undefined : 'Try again'} onAction={() => void query.refetch()} />
        <ButtonLink to="/">Back to all questions</ButtonLink>
      </div>
    )
  }

  const isAsker = signedInAddress?.toLowerCase() === question.asker.toLowerCase()
  const open = question.status === 'open'
  const accepted = question.acceptedAnswerId ? answers.find((a) => a.id.toLowerCase() === question.acceptedAnswerId!.toLowerCase()) : undefined
  const others = answers.filter((a) => a !== accepted)
  const failed = question.pending.filter((p) => p.status === 'failed')
  const acceptLabel = `Accept & pay ${question.rewardUsdc} USDC`
  const retryDraft = question.status === 'draft'

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link to="/" className="inline-flex min-h-tap items-center gap-1.5 text-sm font-bold text-terracotta-hover underline-offset-4 transition-colors hover:text-espresso hover:underline">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All questions
      </Link>

      <header className="space-y-3">
        {question.tags.length > 0 ? (
          <ul aria-label="Tags" className="flex flex-wrap gap-2">
            {question.tags.map((t) => (
              <li key={t}>
                <Tag>{t}</Tag>
              </li>
            ))}
          </ul>
        ) : null}
        <h1 className="break-words text-3xl font-extrabold leading-tight text-espresso sm:text-4xl">{question.title}</h1>
        <AuthorLabel address={question.asker} asker={question.asker} viewer={signedInAddress} prefix="Asked by" />
      </header>

      <RewardPanel q={question} />

      {waiting ? (
        <InfoNotice>
          <p className="font-bold">Confirming on {NETWORK.label}</p>
          <p>
            Your transaction was sent. This page updates by itself, and it is safe to refresh.{' '}
            {question.pending.filter((p) => p.status === 'pending').map((p) => (
              <ExternalLink key={p.hash} href={txUrl(NETWORK, p.hash)}>
                View {LABELS[p.kind]} transaction
              </ExternalLink>
            ))}
          </p>
        </InfoNotice>
      ) : null}
      {failed.map((p) => (
        <ErrorNotice key={p.hash} title={`The ${LABELS[p.kind]} did not go through`} message={p.error ?? 'No funds moved.'} actionLabel={retryDraft ? 'Review and try again' : 'Try again'} onAction={() => (p.kind === 'refund' ? setRefunding(true) : void query.refetch())} />
      ))}

      {isAsker && question.status === 'refund_available' ? (
        <section aria-label="Refund" className="tp-card space-y-3 p-4 sm:p-5">
          <h2 className="text-xl font-bold">Refund available</h2>
          <p className="max-w-thread text-cocoa">The deadline has passed and no answer was paid. Only you can take the reward back.</p>
          <Button variant="primary" onClick={() => setRefunding(true)}>
            Refund {question.rewardUsdc} USDC
          </Button>
        </section>
      ) : null}
      {!isAsker && question.status === 'refund_available' ? <InfoNotice tone="neutral">Answers are closed. The asker can now take the reward back.</InfoNotice> : null}

      <section aria-label="Question details" className="tp-card space-y-4 p-5 sm:p-6">
        <Markdown source={question.body} />
        {clarifications.length > 0 ? (
          <div className="space-y-3 border-t border-line pt-4">
            <h2 className="text-lg font-bold">Clarifications from the asker</h2>
            <ul className="space-y-3 border-l-2 border-caramel/60 pl-3.5 sm:pl-4">
              {clarifications.map((c) => (
                <li key={c.id}>
                  <Markdown source={c.body} />
                  <p className="mt-1 text-xs text-cocoa">{formatDeadline(c.createdAt)}</p>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {isAsker && question.status !== 'draft' ? <CommentForm id="clarify" questionPk={question.id} parentId={null} label="Add a clarification" submitLabel="Post clarification" /> : null}
      </section>

      {accepted ? <AnswerCard question={question} answer={accepted} comments={repliesByParent.get(accepted.id) ?? []} viewer={signedInAddress} pinned canAccept={false} acceptLabel={acceptLabel} onAccept={setAccepting} /> : null}

      <section aria-labelledby="answers-title" className="space-y-4">
        <h2 id="answers-title" className="text-2xl font-bold text-espresso">
          {answers.length} {answers.length === 1 ? 'answer' : 'answers'}
        </h2>
        {others.length === 0 && !accepted ? (
          <div className="tp-card border-dashed border-outline/70 p-8 text-center text-cocoa">
            {open ? 'No answers yet. Be the first to help and earn the reward.' : 'This question closed without answers.'}
          </div>
        ) : null}
        {others.map((a) => (
          <AnswerCard
            key={a.id}
            question={question}
            answer={a}
            comments={repliesByParent.get(a.id) ?? []}
            viewer={signedInAddress}
            canAccept={isAsker && open && !!a.signature && a.author.toLowerCase() !== question.asker.toLowerCase()}
            acceptLabel={acceptLabel}
            onAccept={setAccepting}
          />
        ))}
      </section>

      {open && !isAsker ? <AnswerEditor question={question} /> : null}
      {open && isAsker ? <InfoNotice tone="neutral">You asked this question, so you review answers instead of posting one. Use clarifications to help people answer.</InfoNotice> : null}
      {!open && question.status !== 'draft' && question.status !== 'confirming' ? <InfoNotice tone="neutral">Answers are closed. The discussion stays readable.</InfoNotice> : null}

      {accepting ? (
        <AcceptDialog
          question={question}
          answer={accepting}
          onClose={() => setAccepting(null)}
          onSubmitted={() => {
            setAccepting(null)
            void queryClient.invalidateQueries({ queryKey: ['thread', id] })
          }}
        />
      ) : null}
      {refunding ? (
        <RefundDialog
          question={question}
          onClose={() => setRefunding(false)}
          onSubmitted={() => {
            setRefunding(false)
            void queryClient.invalidateQueries({ queryKey: ['thread', id] })
          }}
        />
      ) : null}
    </div>
  )
}

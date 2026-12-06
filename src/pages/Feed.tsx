import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CheckCircle2, Coffee, Coins, Globe, PenLine, Search, ShieldCheck, X } from 'lucide-react'
import { clsx } from 'clsx'
import { api } from '@/lib/api'
import { ButtonLink, ErrorNotice, InfoNotice, Button } from '@/components/ui'
import { QuestionRow } from '@/components/QuestionRow'
import { HeroMugArt } from '@/components/Logo'
import { FACTORY, NETWORK } from '@/lib/threadperk/active'

const STATUS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'paid', label: 'Paid' },
  { value: 'refund_available', label: 'Refund available' },
  { value: 'refunded', label: 'Refunded' },
] as const

const HOW_IT_WORKS = [
  {
    step: '01',
    icon: Coins,
    title: 'Post & fund in USDC',
    desc: 'Lock a coffee-sized reward in a dedicated per-question escrow.',
  },
  {
    step: '02',
    icon: PenLine,
    title: 'Get signed answers',
    desc: 'Helpers submit EIP-712 signed solutions with zero gas required.',
  },
  {
    step: '03',
    icon: CheckCircle2,
    title: 'Pay the answer that works',
    desc: 'Award 100% to the winning answer, or refund after the deadline.',
  },
] as const

function LoadingSkeletons() {
  return (
    <div role="status" aria-label="Loading questions" className="space-y-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="tp-card animate-pulse p-5">
          <div className="flex flex-col justify-between gap-4 md:flex-row">
            <div className="flex-1 space-y-3">
              <div className="h-5 w-3/4 rounded-lg bg-line/80" />
              <div className="flex gap-2">
                <div className="h-6 w-20 rounded-full bg-line/60" />
                <div className="h-6 w-24 rounded-full bg-line/60" />
              </div>
            </div>
            <div className="flex gap-2 md:flex-col md:items-end">
              <div className="h-7 w-32 rounded-full bg-funded-bg" />
              <div className="h-7 w-20 rounded-full bg-line/60" />
            </div>
          </div>
        </div>
      ))}
      <span className="tp-sr-only">Loading questions…</span>
    </div>
  )
}

export default function Feed() {
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [sort, setSort] = useState('newest')
  const [status, setStatus] = useState('all')

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(search.trim()), 250)
    return () => window.clearTimeout(t)
  }, [search])

  const query = useQuery({
    queryKey: ['questions', debounced, sort, status],
    queryFn: () => api.questions({ q: debounced, sort, status }),
    refetchInterval: 20_000,
  })
  const questions = query.data?.questions ?? []
  const filtered = debounced !== '' || status !== 'all'

  return (
    <div className="space-y-7">
      {/* Espresso Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#26140D] via-[#381E14] to-[#4A2719] px-6 py-7 text-[#FFF8EF] shadow-hero sm:px-9 sm:py-9">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-caramel/20 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-terracotta/25 blur-3xl"
        />

        <div className="relative grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
          <div className="space-y-4">
            <span className="inline-flex items-center gap-2 rounded-full border border-caramel/30 bg-white/10 px-3.5 py-1 text-xs font-bold tracking-wide text-caramel backdrop-blur-sm sm:text-sm">
              <Coffee aria-hidden className="h-3.5 w-3.5" />
              Onchain Q&amp;A · USDC Escrow
            </span>

            <h1 className="text-3xl font-extrabold tracking-tight text-[#FFF8EF] sm:text-4xl lg:text-[2.65rem] lg:leading-[1.12]">
              A coffee for the answer that works.
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-[#EEDCCB] sm:text-base">
              Post a tough problem, fund a USDC reward up front, and award 100% to the answer that solves it. Every solved thread stays public and searchable.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <ButtonLink to="/ask" variant="primary" className="w-full px-5 py-3 text-base sm:w-auto">
                Ask a question
                <ArrowRight aria-hidden className="h-4 w-4" />
              </ButtonLink>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-medium text-[#E5CCB4] sm:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck aria-hidden className="h-4 w-4 text-caramel" />
                  Escrow protected
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 aria-hidden className="h-4 w-4 text-caramel" />
                  100% to winner
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Globe aria-hidden className="h-4 w-4 text-caramel" />
                  Public archive
                </span>
              </div>
            </div>
          </div>

          <div className="hidden justify-center md:flex">
            <HeroMugArt className="h-auto w-full max-w-[235px] drop-shadow-[0_18px_28px_rgba(0,0,0,0.45)]" />
          </div>
        </div>
      </section>

      {/* 3-step How It Works strip */}
      <section aria-label="How ThreadPerk works" className="grid gap-3.5 sm:grid-cols-3">
        {HOW_IT_WORKS.map(({ step, icon: Icon, title, desc }) => (
          <div
            key={step}
            className="tp-card flex items-start gap-3.5 p-4 transition-colors duration-150 hover:border-terracotta/30"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-funded-bg text-funded-text">
              <Icon aria-hidden className="h-5 w-5" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-bold tracking-wider text-terracotta">STEP {step}</p>
              <h2 className="text-sm font-bold text-espresso sm:text-base">{title}</h2>
              <p className="text-xs leading-relaxed text-cocoa sm:text-sm">{desc}</p>
            </div>
          </div>
        ))}
      </section>

      {!FACTORY ? (
        <InfoNotice tone="neutral">
          <p className="font-bold text-espresso">{NETWORK.label} escrow deployment pending</p>
          <p className="mt-0.5 text-cocoa">
            New reward funding will unlock as soon as the {NETWORK.label} factory contract is deployed. You can browse the board in the meantime.
          </p>
        </InfoNotice>
      ) : null}

      {/* Search, sort & quick status filters */}
      <form
        role="search"
        aria-label="Search and sort questions"
        className="tp-card space-y-4 p-4 sm:p-5"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <div>
            <label htmlFor="search" className="mb-1.5 block text-sm font-bold text-espresso">
              Search questions
            </label>
            <div className="relative">
              <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-cocoa" />
              <input
                id="search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search titles, tags and answers…"
                className="tp-field pl-10 pr-10"
              />
              {search ? (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-cocoa transition-colors hover:bg-line/60 hover:text-espresso"
                >
                  <X aria-hidden className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </div>
          <div>
            <label htmlFor="sort" className="mb-1.5 block text-sm font-bold text-espresso">
              Sort by
            </label>
            <select id="sort" value={sort} onChange={(e) => setSort(e.target.value)} className="tp-field sm:w-48">
              <option value="newest">Newest first</option>
              <option value="reward">Highest reward</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-3.5">
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
            {STATUS_TABS.map((tab) => {
              const active = status === tab.value
              return (
                <button
                  key={tab.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatus(tab.value)}
                  className={clsx(
                    'min-h-9 rounded-full px-3.5 text-sm font-bold transition-all duration-150',
                    active
                      ? 'bg-espresso text-paper shadow-sm'
                      : 'border border-line bg-paper text-cocoa hover:border-outline hover:text-espresso',
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
          {query.isSuccess ? (
            <p className="tp-num text-sm font-medium text-cocoa">
              {questions.length} {questions.length === 1 ? 'thread' : 'threads'}
            </p>
          ) : null}
        </div>
      </form>

      <div aria-live="polite" className="tp-sr-only">
        {query.isSuccess ? `${questions.length} ${questions.length === 1 ? 'question' : 'questions'} shown` : ''}
      </div>

      {query.isLoading ? (
        <LoadingSkeletons />
      ) : query.isError ? (
        <ErrorNotice message="We could not load the board. Check your connection and try again." actionLabel="Try again" onAction={() => void query.refetch()} />
      ) : questions.length === 0 ? (
        <div className="tp-card border-dashed border-outline/70 p-10 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-funded-bg text-funded-text">
            <Coffee aria-hidden className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-espresso">{filtered ? 'No questions match your filters' : 'No questions yet'}</h2>
          <p className="mx-auto mt-1.5 max-w-thread text-cocoa">
            {filtered ? 'Try different keywords, or clear the filters to browse every thread.' : 'Be the first to brew a conversation — post a problem and fund a reward.'}
          </p>
          <div className="mt-5 flex justify-center">
            {filtered ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch('')
                  setStatus('all')
                }}
              >
                Clear search and filters
              </Button>
            ) : (
              <ButtonLink to="/ask" variant="primary">
                Ask a question
              </ButtonLink>
            )}
          </div>
        </div>
      ) : (
        <ul className="space-y-3.5">
          {questions.map((q) => (
            <QuestionRow key={q.id} q={q} />
          ))}
        </ul>
      )}
    </div>
  )
}

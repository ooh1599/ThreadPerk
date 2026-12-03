import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { api } from '@/lib/api'
import { ButtonLink, ErrorNotice, Button } from '@/components/ui'
import { QuestionRow } from '@/components/QuestionRow'
import { FACTORY, NETWORK } from '@/lib/threadperk/active'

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
    <div className="space-y-6">
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-thread">
          <h1 className="text-3xl font-bold sm:text-4xl">A coffee for the answer that works.</h1>
          <p className="mt-2 text-cocoa">Post a problem, fund the reward in USDC, and pay the answer that solved it. Solved threads stay public and searchable.</p>
        </div>
        <ButtonLink to="/ask" variant="primary" className="w-full sm:w-auto">
          Ask a question
        </ButtonLink>
      </section>

      {!FACTORY ? (
        <ErrorNotice title={`Not live on ${NETWORK.label} yet`} message="The ThreadPerk factory has not been deployed on this network, so new questions cannot be funded. You can still read the board." />
      ) : null}

      <form role="search" aria-label="Search and sort questions" className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]" onSubmit={(e) => e.preventDefault()}>
        <div>
          <label htmlFor="search" className="mb-1 block text-sm font-bold">
            Search questions
          </label>
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-cocoa" />
            <input id="search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search titles, tags and answers" className="tp-field pl-10" />
          </div>
        </div>
        <div>
          <label htmlFor="sort" className="mb-1 block text-sm font-bold">
            Sort by
          </label>
          <select id="sort" value={sort} onChange={(e) => setSort(e.target.value)} className="tp-field sm:w-44">
            <option value="newest">Newest</option>
            <option value="reward">Highest reward</option>
          </select>
        </div>
        <div>
          <label htmlFor="status" className="mb-1 block text-sm font-bold">
            Status
          </label>
          <select id="status" value={status} onChange={(e) => setStatus(e.target.value)} className="tp-field sm:w-44">
            <option value="all">All</option>
            <option value="open">Open</option>
            <option value="paid">Paid</option>
            <option value="refund_available">Refund available</option>
            <option value="refunded">Refunded</option>
          </select>
        </div>
      </form>

      <div aria-live="polite" className="tp-sr-only">
        {query.isSuccess ? `${questions.length} ${questions.length === 1 ? 'question' : 'questions'} shown` : ''}
      </div>

      {query.isLoading ? (
        <p role="status" className="py-8 text-center text-cocoa">
          Loading questions…
        </p>
      ) : query.isError ? (
        <ErrorNotice message="We could not load the board. Check your connection and try again." actionLabel="Try again" onAction={() => void query.refetch()} />
      ) : questions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-outline bg-porcelain p-8 text-center">
          <h2 className="text-xl font-bold">{filtered ? 'No questions match your search' : 'No questions yet'}</h2>
          <p className="mx-auto mt-1 max-w-thread text-cocoa">
            {filtered ? 'Try different words, or clear the filters to see every thread.' : 'Be the first to post a problem and fund a reward.'}
          </p>
          <div className="mt-4 flex justify-center">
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
        <ul className="space-y-3">
          {questions.map((q) => (
            <QuestionRow key={q.id} q={q} />
          ))}
        </ul>
      )}
    </div>
  )
}

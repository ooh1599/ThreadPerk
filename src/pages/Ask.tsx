import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Coffee } from 'lucide-react'
import { clsx } from 'clsx'
import { announce } from '@/lib/announce'
import { api, ApiError, type PreparedFund } from '@/lib/api'
import { Link, navigate } from '@/lib/router'
import { FACTORY, NETWORK } from '@/lib/threadperk/active'
import { formatDeadline } from '@/lib/threadperk/format'
import { LIMITS, normalizeTags } from '@/lib/threadperk/rules'
import { useAuth } from '@/hooks/useAuth'
import { useWalletReady } from '@/hooks/useWalletReady'
import { Button, ButtonLink, ErrorNotice, Field, InfoNotice, Spinner } from '@/components/ui'
import { MarkdownEditor } from '@/components/MarkdownEditor'
import { FundReview } from '@/components/FundReview'

interface FormState {
  title: string
  body: string
  tags: string
  reward: string
  days: string
  draftId: string | null
}

const STORAGE_KEY = `threadperk-form-${NETWORK.key}`
const EMPTY: FormState = { title: '', body: '', tags: '', reward: '', days: String(LIMITS.defaultDeadlineDays), draftId: null }
const REWARD_PRESETS = ['1.00', '2.00', '5.00', '10.00'] as const

function loadForm(): FormState {
  try {
    return { ...EMPTY, ...(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<FormState>) }
  } catch {
    return EMPTY
  }
}

type Errors = Partial<Record<'title' | 'body' | 'reward', string>>

function validate(form: FormState): Errors {
  const errors: Errors = {}
  const title = form.title.trim()
  if (title.length < LIMITS.titleMin) errors.title = `Write a title of at least ${LIMITS.titleMin} characters.`
  else if (title.length > LIMITS.titleMax) errors.title = `Keep the title under ${LIMITS.titleMax} characters.`
  if (form.body.trim().length < LIMITS.bodyMin) errors.body = `Describe the problem in at least ${LIMITS.bodyMin} characters so people can help.`
  if (!/^\d+(\.\d{1,6})?$/.test(form.reward.trim())) errors.reward = 'Enter an amount in USDC, like 2 or 2.50.'
  else if (Number(form.reward) < Number(LIMITS.minRewardUsdc)) errors.reward = `The reward must be at least ${LIMITS.minRewardUsdc} USDC.`
  else if (Number(form.reward) > Number(LIMITS.maxRewardUsdc)) errors.reward = 'That reward is larger than ThreadPerk allows.'
  return errors
}

export default function Ask() {
  const [form, setForm] = useState<FormState>(loadForm)
  const [errors, setErrors] = useState<Errors>({})
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [prepared, setPrepared] = useState<PreparedFund | null>(null)
  const { signedInAddress } = useAuth()
  const { ensureReady } = useWalletReady()
  const formRef = useRef<HTMLFormElement>(null)

  // The draft survives a closed wallet, a network switch and a refresh.
  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(form))
  }, [form])

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }))
  const [openedAt] = useState(() => Date.now())
  const cutoff = useMemo(() => formatDeadline(new Date(openedAt + Number(form.days) * 86400_000).toISOString()), [openedAt, form.days])

  const submit = async () => {
    setFailure(null)
    const found = validate(form)
    setErrors(found)
    const first = (['title', 'body', 'reward'] as const).find((k) => found[k])
    if (first) {
      announce(found[first]!, true)
      formRef.current?.querySelector<HTMLElement>(`#ask-${first}`)?.focus()
      return
    }
    if (!FACTORY) {
      setFailure(`ThreadPerk is not deployed on ${NETWORK.label} yet, so this question cannot be funded.`)
      return
    }
    if (!(await ensureReady())) return
    setBusy(true)
    try {
      const input = {
        title: form.title.trim(),
        body: form.body.trim(),
        tags: normalizeTags(form.tags),
        rewardUsdc: form.reward.trim(),
        durationSeconds: Number(form.days) * 86400,
      }
      let id = form.draftId
      try {
        id = id ? (await api.updateDraft(id, input)).question.id : (await api.createDraft(input)).question.id
      } catch (error) {
        // The saved draft was removed or belongs to another wallet: start a fresh one.
        if (id && error instanceof ApiError && [403, 404].includes(error.status)) id = (await api.createDraft(input)).question.id
        else throw error
      }
      set('draftId', id)
      const result = await api.prepareFund(id)
      if (result.alreadyFunded) {
        localStorage.removeItem(STORAGE_KEY)
        navigate(`/q/${id}`)
        return
      }
      setPrepared(result)
    } catch (error) {
      const message = error instanceof ApiError ? error.message : 'We could not save your draft. Your text is still here. Please try again.'
      setFailure(message)
      announce(message, true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Link to="/" className="inline-flex min-h-tap items-center gap-1.5 text-sm font-bold text-terracotta-hover underline-offset-4 transition-colors hover:text-espresso hover:underline">
        <ArrowLeft aria-hidden className="h-4 w-4" /> All questions
      </Link>

      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-funded-bg px-3 py-1 text-xs font-bold text-funded-text">
          <Coffee aria-hidden className="h-3.5 w-3.5" />
          New Thread
        </span>
        <h1 className="text-3xl font-extrabold text-espresso sm:text-4xl">Ask a question</h1>
        <p className="text-cocoa">Describe the problem, set a USDC reward, and fund it up front. You pay the answer that worked.</p>
      </div>

      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
        className="tp-card space-y-5 p-5 sm:p-7"
      >
        <Field id="ask-title" label="Title" hint="One clear sentence. Include the tool or error message." error={errors.title}>
          <input
            id="ask-title"
            className="tp-field"
            value={form.title}
            maxLength={LIMITS.titleMax}
            aria-invalid={!!errors.title}
            aria-describedby={`ask-title-hint${errors.title ? ' ask-title-error' : ''}`}
            onChange={(e) => set('title', e.target.value)}
            placeholder="Why does my ComfyUI workflow show a preview but never save the image?"
          />
        </Field>

        <div>
          <MarkdownEditor
            id="ask-body"
            label="Details"
            value={form.body}
            onChange={(v) => set('body', v)}
            maxLength={LIMITS.bodyMax}
            rows={8}
            placeholder="What you tried, what you expected, and what happened instead. Use code blocks for logs."
            hint="Markdown and code blocks are supported."
          />
          {errors.body ? (
            <p id="ask-body-error" className="mt-1 text-sm font-bold text-danger-text">
              {errors.body}
            </p>
          ) : null}
        </div>

        <Field id="ask-tags" label="Tags" hint={`Up to ${LIMITS.tagMax}, separated by commas.`}>
          <input id="ask-tags" className="tp-field" value={form.tags} aria-describedby="ask-tags-hint" onChange={(e) => set('tags', e.target.value)} placeholder="ComfyUI, Workflows" />
        </Field>

        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="ask-reward" label="Reward (USDC)" hint={`Funded up front. Minimum ${LIMITS.minRewardUsdc} USDC.`} error={errors.reward}>
            <input
              id="ask-reward"
              className="tp-field tp-num"
              inputMode="decimal"
              autoComplete="off"
              value={form.reward}
              aria-invalid={!!errors.reward}
              aria-describedby={`ask-reward-hint${errors.reward ? ' ask-reward-error' : ''}`}
              onChange={(e) => set('reward', e.target.value)}
              placeholder="2.00"
            />
            <div className="flex flex-wrap gap-1.5 pt-1" role="group" aria-label="Quick reward amounts">
              {REWARD_PRESETS.map((preset) => {
                const selected = form.reward.trim() === preset
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => set('reward', preset)}
                    className={clsx(
                      'tp-num rounded-full px-2.5 py-1 text-xs font-bold transition-colors',
                      selected
                        ? 'bg-terracotta text-white'
                        : 'border border-line bg-paper text-cocoa hover:border-terracotta/50 hover:text-espresso',
                    )}
                  >
                    ${preset}
                  </button>
                )
              })}
            </div>
          </Field>
          <Field id="ask-days" label="Answer deadline" hint={`Answers close about ${cutoff}. The exact time is fixed when you review.`}>
            <select id="ask-days" className="tp-field" value={form.days} aria-describedby="ask-days-hint" onChange={(e) => set('days', e.target.value)}>
              {[1, 3, 7, 14, 30, 60].map((d) => (
                <option key={d} value={d}>
                  {d} {d === 1 ? 'day' : 'days'}
                  {d === LIMITS.defaultDeadlineDays ? ' (default)' : ''}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <InfoNotice tone="neutral">
          <p>
            After the deadline you can take back an unawarded reward. Before it, you can award the full reward to one answer. ThreadPerk can never move your funds.
          </p>
        </InfoNotice>

        {failure ? <ErrorNotice message={failure} actionLabel="Try again" onAction={() => void submit()} /> : null}

        <div className="flex flex-col gap-3 border-t border-line/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-cocoa">{signedInAddress ? 'Your draft is saved on this device and on ThreadPerk.' : 'You will connect and sign in when you fund.'}</p>
          <div className="flex flex-col-reverse gap-3 sm:flex-row">
            <ButtonLink to="/">Cancel</ButtonLink>
            <Button variant="primary" type="submit" disabled={busy}>
              {busy ? <Spinner /> : null}
              {busy ? 'Saving draft' : 'Fund & publish'}
            </Button>
          </div>
        </div>
      </form>

      {prepared ? <FundReview prepared={prepared} onClose={() => setPrepared(null)} /> : null}
    </div>
  )
}

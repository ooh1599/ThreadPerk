import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { announce } from '@/lib/announce'
import { api, ApiError } from '@/lib/api'
import { LIMITS } from '@/lib/threadperk/rules'
import { useWalletReady } from '@/hooks/useWalletReady'
import { Button, ErrorNotice, Spinner } from './ui'

interface Props {
  questionPk: string
  parentId: string | null
  /** Visible label for the textarea, also its accessible name. */
  label: string
  submitLabel: string
  id: string
}

/** Short follow-up comment or asker clarification. Signing in is enough: no gas and no extra signature. */
export function CommentForm({ questionPk, parentId, label, submitLabel, id }: Props) {
  const [open, setOpen] = useState(parentId === null)
  const [body, setBody] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { ensureReady } = useWalletReady()
  const queryClient = useQueryClient()

  const submit = async () => {
    setError(null)
    if (!body.trim()) {
      setError('Write a message first.')
      return
    }
    if (!(await ensureReady())) return
    setBusy(true)
    try {
      await api.postComment(questionPk, { body: body.trim(), parentId })
      setBody('')
      if (parentId !== null) setOpen(false)
      announce('Your comment was posted.')
      await queryClient.invalidateQueries({ queryKey: ['thread', questionPk] })
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Your comment could not be posted. Your text is still here.'
      setError(message)
      announce(message, true)
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <Button variant="ghost" onClick={() => setOpen(true)} aria-expanded="false" className="!px-0">
        Reply
      </Button>
    )
  }
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-bold">
        {label}
      </label>
      <textarea id={id} rows={3} value={body} maxLength={LIMITS.commentMax} onChange={(e) => setBody(e.target.value)} className="tp-field block resize-y" />
      {error ? <ErrorNotice message={error} /> : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void submit()} disabled={busy}>
          {busy ? <Spinner /> : null}
          {submitLabel}
        </Button>
        {parentId !== null ? (
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  )
}

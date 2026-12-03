import { useRef, useState } from 'react'
import { Bold, Code, SquareCode } from 'lucide-react'
import { clsx } from 'clsx'
import { Markdown } from './Markdown'

interface Props {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  maxLength: number
  rows?: number
  placeholder?: string
  hint?: string
  disabled?: boolean
}

/** Write/Preview Markdown editor with one-tap code block, inline code and bold. */
export function MarkdownEditor({ id, label, value, onChange, maxLength, rows = 8, placeholder, hint, disabled }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const [tab, setTab] = useState<'write' | 'preview'>('write')

  const wrap = (before: string, after: string, fallback: string) => {
    const el = ref.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = value.slice(start, end) || fallback
    onChange(value.slice(0, start) + before + selected + after + value.slice(end))
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }

  const tool = 'inline-flex min-h-tap min-w-tap items-center justify-center gap-1.5 rounded-lg border border-outline bg-porcelain px-3 text-sm font-bold hover:bg-line/60 disabled:opacity-60'
  const tabClass = (active: boolean) =>
    clsx('min-h-tap rounded-lg px-4 text-sm font-bold', active ? 'bg-espresso text-paper' : 'border border-outline bg-porcelain text-espresso hover:bg-line/60')

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="font-bold">
          {label}
        </label>
        <div role="group" aria-label="Editor mode" className="flex gap-2">
          <button type="button" aria-pressed={tab === 'write'} className={tabClass(tab === 'write')} onClick={() => setTab('write')}>
            Write
          </button>
          <button type="button" aria-pressed={tab === 'preview'} className={tabClass(tab === 'preview')} onClick={() => setTab('preview')}>
            Preview
          </button>
        </div>
      </div>
      {tab === 'write' ? (
        <>
          <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-2">
            <button type="button" className={tool} disabled={disabled} onClick={() => wrap('```\n', '\n```', 'code here')}>
              <SquareCode aria-hidden className="h-4 w-4" /> Code block
            </button>
            <button type="button" className={tool} disabled={disabled} onClick={() => wrap('`', '`', 'code')}>
              <Code aria-hidden className="h-4 w-4" /> Inline code
            </button>
            <button type="button" className={tool} disabled={disabled} onClick={() => wrap('**', '**', 'bold')}>
              <Bold aria-hidden className="h-4 w-4" /> Bold
            </button>
          </div>
          <textarea
            id={id}
            ref={ref}
            rows={rows}
            value={value}
            maxLength={maxLength}
            disabled={disabled}
            placeholder={placeholder}
            aria-describedby={hint ? `${id}-hint` : undefined}
            onChange={(e) => onChange(e.target.value)}
            className="tp-field block resize-y font-sans leading-[1.55]"
          />
        </>
      ) : (
        <div className="min-h-32 rounded-lg border border-outline bg-porcelain p-3">
          {value.trim() ? <Markdown source={value} /> : <p className="text-cocoa">Nothing to preview yet.</p>}
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-2 text-sm text-cocoa">
        {hint ? <p id={`${id}-hint`}>{hint}</p> : <span />}
        <p className="tp-num">
          {value.length.toLocaleString('en-US')} / {maxLength.toLocaleString('en-US')}
        </p>
      </div>
    </div>
  )
}

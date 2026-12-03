import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, Check, Clock, RotateCcw, Undo2, X } from 'lucide-react'
import { clsx } from 'clsx'
import { Link } from '@/lib/router'

type Variant = 'primary' | 'secondary' | 'ghost'

const base =
  'inline-flex min-h-tap min-w-tap items-center justify-center gap-2 rounded-lg px-4 py-2 text-base font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60'
const variants: Record<Variant, string> = {
  primary: 'bg-terracotta text-white hover:bg-terracotta-hover',
  secondary: 'border border-outline bg-porcelain text-espresso hover:bg-line/60',
  ghost: 'text-espresso underline-offset-4 hover:underline',
}

export function Button({ variant = 'secondary', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={clsx(base, variants[variant], className)} {...rest} />
}

export function ButtonLink({ to, variant = 'secondary', className, children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={clsx(base, variants[variant], 'no-underline', className)}>
      {children}
    </Link>
  )
}

export function ExternalLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={clsx('font-bold text-terracotta-hover underline underline-offset-4', className)}>
      {children}
    </a>
  )
}

const pill = 'inline-flex min-h-7 items-center gap-1.5 rounded-md px-2.5 py-0.5 text-sm font-bold'

/** Funded reward: amount, the literal unit "USDC" and a "Funded" label. */
export function FundedBadge({ amount }: { amount: string }) {
  return (
    <span className={clsx(pill, 'bg-funded-bg text-funded-text')}>
      <span className="tp-num">{amount} USDC</span>
      <span className="font-medium">Funded</span>
    </span>
  )
}

export function PaidBadge({ amount, label = 'Paid' }: { amount?: string; label?: string }) {
  return (
    <span className={clsx(pill, 'bg-paid-bg text-paid-text')}>
      <Check aria-hidden className="h-4 w-4" strokeWidth={3} />
      {amount ? <span className="tp-num">{amount} USDC</span> : null}
      <span className={amount ? 'font-medium' : undefined}>{label}</span>
    </span>
  )
}

export function PendingBadge({ label = 'Confirming' }: { label?: string }) {
  return (
    <span className={clsx(pill, 'bg-pending-bg text-pending-text')}>
      <Clock aria-hidden className="h-4 w-4" />
      {label}
    </span>
  )
}

export function RefundAvailableBadge() {
  return (
    <span className={clsx(pill, 'bg-pending-bg text-pending-text')}>
      <Undo2 aria-hidden className="h-4 w-4" />
      Refund available
    </span>
  )
}

export function RefundedBadge({ amount }: { amount?: string }) {
  return (
    <span className={clsx(pill, 'bg-neutral-bg text-neutral-text')}>
      <RotateCcw aria-hidden className="h-4 w-4" />
      {amount ? <span className="tp-num">{amount} USDC</span> : null}
      <span className={amount ? 'font-medium' : undefined}>Refunded</span>
    </span>
  )
}

export function OpenBadge() {
  return <span className={clsx(pill, 'border border-outline bg-porcelain text-espresso')}>Open</span>
}

export function Tag({ children }: { children: ReactNode }) {
  return <span className="inline-flex min-h-7 items-center rounded-md border border-line bg-porcelain px-2.5 text-sm text-espresso">{children}</span>
}

/** Plain-English failure with a recovery action. Announced to screen readers. */
export function ErrorNotice({ message, actionLabel, onAction, title = 'Something went wrong' }: { message: string; actionLabel?: string; onAction?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-lg bg-danger-bg p-4 text-danger-text">
      <AlertTriangle aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        <p>{message}</p>
        {actionLabel && onAction ? (
          <Button variant="secondary" className="mt-3 border-danger-text" onClick={onAction}>
            {actionLabel}
          </Button>
        ) : null}
      </div>
    </div>
  )
}

export function InfoNotice({ children, tone = 'pending' }: { children: ReactNode; tone?: 'pending' | 'neutral' }) {
  return (
    <div role="status" className={clsx('flex items-start gap-3 rounded-lg p-4', tone === 'pending' ? 'bg-pending-bg text-pending-text' : 'bg-neutral-bg text-neutral-text')}>
      <Clock aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}

export function Spinner() {
  return <span aria-hidden className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
}

export function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: ReactNode; error?: string | null; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block font-bold">
        {label}
      </label>
      {children}
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-cocoa">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm font-bold text-danger-text">
          {error}
        </p>
      ) : null}
    </div>
  )
}

/** Modal built on the native <dialog>: focus is trapped and Escape closes it. */
export function Dialog({ open, onClose, title, children, describedBy }: { open: boolean; onClose: () => void; title: string; children: ReactNode; describedBy?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (open && !el.open) el.showModal()
    if (!open && el.open) el.close()
  }, [open])
  return (
    <dialog
      ref={ref}
      aria-labelledby="tp-dialog-title"
      aria-describedby={describedBy}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-2xl border border-line bg-porcelain p-0 text-espresso shadow-xl backdrop:bg-espresso/50"
    >
      {open ? (
        <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 id="tp-dialog-title" className="text-xl font-bold">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="inline-flex min-h-tap min-w-tap items-center justify-center rounded-lg border border-outline bg-porcelain hover:bg-line/60">
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
          {children}
        </div>
      ) : null}
    </dialog>
  )
}

export function ReviewRow({ label, value, strong, mono }: { label: string; value: ReactNode; strong?: boolean; mono?: boolean }) {
  return (
    <div className={clsx('flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4', strong && 'border-t border-line pt-3')}>
      <dt className={clsx('text-cocoa', strong && 'font-bold text-espresso')}>{label}</dt>
      <dd className={clsx('min-w-0 sm:text-right', mono ? 'break-all font-mono text-sm' : 'tp-num', strong && 'font-bold')}>{value}</dd>
    </div>
  )
}

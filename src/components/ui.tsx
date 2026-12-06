import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { AlertTriangle, Check, Clock, Coffee, RotateCcw, Undo2, X } from 'lucide-react'
import { clsx } from 'clsx'
import { Link } from '@/lib/router'

type Variant = 'primary' | 'secondary' | 'ghost'

const base =
  'inline-flex min-h-tap min-w-tap items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm sm:text-base font-bold transition-all duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100'
const variants: Record<Variant, string> = {
  primary: 'bg-terracotta text-white shadow-cta hover:bg-terracotta-hover',
  secondary: 'border border-outline/80 bg-porcelain text-espresso shadow-sm hover:border-espresso/45 hover:bg-paper',
  ghost: 'text-espresso underline-offset-4 hover:bg-line/40 hover:underline',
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
    <a href={href} target="_blank" rel="noopener noreferrer" className={clsx('font-bold text-terracotta-hover underline decoration-terracotta/40 underline-offset-4 transition-colors hover:text-espresso hover:decoration-espresso', className)}>
      {children}
    </a>
  )
}

const pill = 'inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 py-0.5 text-xs sm:text-sm font-bold tracking-tight'

/** Funded reward: amount, the literal unit "USDC" and a "Funded" label. */
export function FundedBadge({ amount }: { amount: string }) {
  return (
    <span className={clsx(pill, 'border border-terracotta/15 bg-funded-bg text-funded-text')}>
      <Coffee aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} />
      <span className="tp-num">{amount} USDC</span>
      <span className="font-medium opacity-85">Funded</span>
    </span>
  )
}

export function PaidBadge({ amount, label = 'Paid' }: { amount?: string; label?: string }) {
  return (
    <span className={clsx(pill, 'border border-paid-text/15 bg-paid-bg text-paid-text')}>
      <Check aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
      {amount ? <span className="tp-num">{amount} USDC</span> : null}
      <span className={amount ? 'font-medium' : undefined}>{label}</span>
    </span>
  )
}

export function PendingBadge({ label = 'Confirming' }: { label?: string }) {
  return (
    <span className={clsx(pill, 'border border-pending-text/15 bg-pending-bg text-pending-text')}>
      <Clock aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {label}
    </span>
  )
}

export function RefundAvailableBadge() {
  return (
    <span className={clsx(pill, 'border border-pending-text/15 bg-pending-bg text-pending-text')}>
      <Undo2 aria-hidden className="h-3.5 w-3.5 shrink-0" />
      Refund available
    </span>
  )
}

export function RefundedBadge({ amount }: { amount?: string }) {
  return (
    <span className={clsx(pill, 'border border-neutral-text/10 bg-neutral-bg text-neutral-text')}>
      <RotateCcw aria-hidden className="h-3.5 w-3.5 shrink-0" />
      {amount ? <span className="tp-num">{amount} USDC</span> : null}
      <span className={amount ? 'font-medium' : undefined}>Refunded</span>
    </span>
  )
}

export function OpenBadge() {
  return (
    <span className={clsx(pill, 'border border-outline/60 bg-porcelain text-espresso')}>
      <span aria-hidden className="h-2 w-2 rounded-full bg-terracotta" />
      Open
    </span>
  )
}

export function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex min-h-7 items-center rounded-full border border-line bg-paper px-3 text-xs font-medium text-espresso sm:text-sm">
      {children}
    </span>
  )
}

/** Plain-English failure with a recovery action. Announced to screen readers. */
export function ErrorNotice({ message, actionLabel, onAction, title = 'Something went wrong' }: { message: string; actionLabel?: string; onAction?: () => void; title?: string }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl border border-danger-text/20 bg-danger-bg p-4 text-danger-text">
      <AlertTriangle aria-hidden className="mt-0.5 h-5 w-5 shrink-0" />
      <div className="min-w-0 flex-1">
        <p className="font-bold">{title}</p>
        <p className="mt-0.5 text-sm sm:text-base">{message}</p>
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
    <div
      role="status"
      className={clsx(
        'flex items-start gap-3 rounded-2xl border p-4 text-sm sm:text-base',
        tone === 'pending' ? 'border-pending-text/20 bg-pending-bg text-pending-text' : 'border-line bg-paper text-neutral-text',
      )}
    >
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
      <label htmlFor={id} className="block text-sm font-bold text-espresso sm:text-base">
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
      className="m-auto w-[calc(100%-1.5rem)] max-w-lg rounded-3xl border border-line bg-porcelain p-0 text-espresso shadow-2xl backdrop:bg-espresso/55 backdrop:backdrop-blur-xs"
    >
      {open ? (
        <div className="max-h-[90dvh] overflow-y-auto p-5 sm:p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <h2 id="tp-dialog-title" className="text-xl font-bold">
              {title}
            </h2>
            <button type="button" onClick={onClose} aria-label="Close" className="inline-flex min-h-tap min-w-tap items-center justify-center rounded-xl border border-line bg-paper text-espresso transition-colors hover:border-outline hover:bg-line/50">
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

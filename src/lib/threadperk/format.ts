import { Amount, gasTokenToUsdc, gasTokenDecimalsFor, usdcDecimalsFor } from '../../onchain-money'

function group(whole: string): string {
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/** Formats a raw integer with `decimals` as "1,234.50": at least two fraction digits, no more than needed. */
function formatFixedTrim(raw: bigint, decimals: number, minFraction = 2): string {
  const base = 10n ** BigInt(decimals)
  const whole = raw / base
  let fraction = (raw % base).toString().padStart(decimals, '0').replace(/0+$/, '')
  if (fraction.length < minFraction) fraction = fraction.padEnd(minFraction, '0')
  return `${group(whole.toString())}.${fraction}`
}

/** A native (18-decimal) reward or balance shown as exact USDC, e.g. "2.00". */
export function formatNativeAsUsdc(chainId: number, wei: bigint | string): string {
  const usdc = gasTokenToUsdc(chainId, Amount.fromRaw(BigInt(wei), gasTokenDecimalsFor(chainId)), 'trunc')
  return formatFixedTrim(usdc.raw, usdcDecimalsFor(chainId))
}

/** Network fees are far below one cent, so show them with up to six fraction digits. */
export function formatFeeUsdc(chainId: number, wei: bigint): string {
  const decimals = gasTokenDecimalsFor(chainId)
  const scale = 10n ** BigInt(decimals - 6)
  const micro = wei / scale
  if (wei > 0n && micro === 0n) return '< 0.000001'
  return formatFixedTrim(micro, 6, 2)
}

export function shortAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

export function formatDeadline(iso: string | null): string {
  if (!iso) return 'No deadline yet'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'UTC',
    timeZoneName: 'short',
  }).format(new Date(iso))
}

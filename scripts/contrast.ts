/**
 * WCAG 2.2 contrast check for the ThreadPerk color tokens.
 * Normal text needs 4.5:1 (SC 1.4.3). Meaningful controls and focus indicators need 3:1 (SC 1.4.11).
 */
import tokens from '../src/theme/tokens.json'

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const t = tokens
const text: [string, string, string][] = [
  ['Body text on warm paper', t.espresso, t.paper],
  ['Body text on porcelain', t.espresso, t.porcelain],
  ['Muted cocoa on paper', t.cocoa, t.paper],
  ['Muted cocoa on porcelain', t.cocoa, t.porcelain],
  ['Primary button: white on terracotta', t.white, t.terracotta],
  ['Primary button hover: white on dark terracotta', t.white, t.terracottaHover],
  ['Funded reward text on peach', t.funded.text, t.funded.bg],
  ['Paid / accepted text on sage', t.paid.text, t.paid.bg],
  ['Confirming text on amber', t.pending.text, t.pending.bg],
  ['Error text on blush', t.error.text, t.error.bg],
  ['Refunded text on neutral', t.neutral.text, t.neutral.bg],
  ['Link color on porcelain', t.terracottaHover, t.porcelain],
  ['Link color on paper', t.terracottaHover, t.paper],
  ['Code text on espresso', t.paper, t.espresso],
  ['Error text on porcelain (field messages)', t.error.text, t.porcelain],
]
const nonText: [string, string, string][] = [
  ['Input outline on porcelain', t.outline, t.porcelain],
  ['Input outline on paper', t.outline, t.paper],
  ['Focus ring (espresso) on paper', t.espresso, t.paper],
  ['Focus ring (espresso) on porcelain', t.espresso, t.porcelain],
  ['Filled button boundary: terracotta on paper', t.terracotta, t.paper],
  ['Filled button boundary: terracotta on porcelain', t.terracotta, t.porcelain],
  ['Status dot: paid green on porcelain', t.paid.text, t.porcelain],
]

let failed = 0
const row = (kind: string, min: number, [name, fg, bg]: [string, string, string]) => {
  const r = ratio(fg, bg)
  const ok = r >= min
  if (!ok) failed++
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  (need ${min}:1, ${kind})  ${name}  ${fg} on ${bg}`)
}
text.forEach((p) => row('text', 4.5, p))
nonText.forEach((p) => row('control', 3, p))
console.log(failed ? `\n${failed} pair(s) fail.` : '\nAll pairs pass.')
process.exit(failed ? 1 : 0)

import { readFileSync } from 'node:fs'

// Colors come from the shared token file so the theme lives in one place.
const t = JSON.parse(readFileSync(new URL('./src/theme/tokens.json', import.meta.url), 'utf8'))

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        terracotta: { DEFAULT: t.terracotta, hover: t.terracottaHover },
        caramel: t.caramel,
        espresso: { DEFAULT: t.espresso, mid: t.espressoMid },
        paper: t.paper,
        porcelain: t.porcelain,
        cocoa: t.cocoa,
        line: t.line,
        outline: t.outline,
        funded: { text: t.funded.text, bg: t.funded.bg },
        paid: { text: t.paid.text, bg: t.paid.bg },
        pending: { text: t.pending.text, bg: t.pending.bg },
        danger: { text: t.error.text, bg: t.error.bg },
        neutral: { text: t.neutral.text, bg: t.neutral.bg },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', '"DM Sans"', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(36, 23, 17, 0.04), 0 4px 16px -4px rgba(36, 23, 17, 0.06)',
        'card-hover': '0 4px 12px rgba(36, 23, 17, 0.06), 0 12px 28px -8px rgba(180, 71, 38, 0.14)',
        hero: '0 18px 40px -16px rgba(36, 23, 17, 0.38)',
        cta: '0 6px 18px -4px rgba(180, 71, 38, 0.45)',
      },
      maxWidth: { thread: '70ch' },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
    },
  },
  plugins: [],
}

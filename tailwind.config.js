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
        espresso: t.espresso,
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
        sans: ['"DM Sans"', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace'],
      },
      maxWidth: { thread: '70ch' },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
    },
  },
  plugins: [],
}

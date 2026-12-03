import tokens from './tokens.json'

/** Single source of truth for ThreadPerk colors. Tailwind reads the same JSON file. */
export const colors = tokens
export type ColorTokens = typeof tokens

/** ConnectKit takes hex values rather than CSS variables. */
export const connectKitTheme = {
  '--ck-font-family': "'DM Sans', ui-sans-serif, system-ui, sans-serif",
  '--ck-primary-button-background': tokens.terracotta,
  '--ck-primary-button-hover-background': tokens.terracottaHover,
  '--ck-primary-button-color': tokens.white,
  '--ck-body-background': tokens.porcelain,
  '--ck-body-color': tokens.espresso,
  '--ck-body-color-muted': tokens.cocoa,
  '--ck-focus-color': tokens.espresso,
} as const

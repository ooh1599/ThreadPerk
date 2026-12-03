import { useId } from 'react'
import { colors } from '@/theme/tokens'

/**
 * ThreadPerk logo: terracotta cup with a transparent checkmark, plus the espresso wordmark.
 * Rendered at 32px high with its aspect ratio intact. The accessible name is "ThreadPerk".
 */
export function Logo({ height = 32 }: { height?: number }) {
  const maskId = useId()
  return (
    <svg
      role="img"
      aria-label="ThreadPerk"
      viewBox="0 0 208 56"
      height={height}
      width={(height * 208) / 56}
      className="block shrink-0"
    >
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="56">
          <rect width="64" height="56" fill="#fff" />
          <path d="M13 22 L22 31 L37 14" fill="none" stroke="#000" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" />
        </mask>
      </defs>
      <g mask={`url(#${maskId})`} fill={colors.terracotta}>
        <rect x="2" y="3" width="46" height="38" rx="13" />
        <path d="M10 38 L5 53 Q4.6 54.4 6 54 L24 42 Z" />
      </g>
      <path d="M48 14 C58 12 62 17 61 24 C60 31 55 33 47 32" fill="none" stroke={colors.terracotta} strokeWidth="5.5" strokeLinecap="round" />
      <text
        x="68"
        y="39"
        fontFamily="'DM Sans', ui-sans-serif, system-ui, sans-serif"
        fontWeight="800"
        fontSize="34"
        fill={colors.espresso}
        textLength="138"
        lengthAdjust="spacingAndGlyphs"
        aria-hidden="true"
      >
        ThreadPerk
      </text>
    </svg>
  )
}

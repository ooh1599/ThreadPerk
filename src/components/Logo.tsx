import { useId } from 'react'
import { colors } from '@/theme/tokens'

/**
 * ThreadPerk full-color logo: warm cream speech bubble behind a terracotta coffee mug
 * with latte art and a cream checkmark, paired with a two-tone wordmark.
 */
export function Logo({ height = 36, inverted = false }: { height?: number; inverted?: boolean }) {
  const uid = useId().replace(/:/g, '')
  const mugGrad = `tp-mug-${uid}`
  const bubbleGrad = `tp-bubble-${uid}`
  const latteGrad = `tp-latte-${uid}`

  return (
    <svg
      role="img"
      aria-label="ThreadPerk"
      viewBox="0 0 232 56"
      height={height}
      width={(height * 232) / 56}
      className="block shrink-0"
    >
      <defs>
        <linearGradient id={bubbleGrad} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FCE9D5" />
          <stop offset="100%" stopColor="#EBC39B" />
        </linearGradient>
        <linearGradient id={mugGrad} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#CE5D37" />
          <stop offset="55%" stopColor={colors.terracotta} />
          <stop offset="100%" stopColor="#8E3217" />
        </linearGradient>
        <linearGradient id={latteGrad} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#A65E2E" />
          <stop offset="50%" stopColor="#D48B4B" />
          <stop offset="100%" stopColor="#A65E2E" />
        </linearGradient>
      </defs>

      {/* Warm cream speech bubble rising behind the mug */}
      <g>
        <path
          d="M14 4 H45 C51.5 4 56 8.5 56 15 V23 C56 29.5 51.5 34 45 34 H21 L12 40.5 C10.8 41.3 9.4 40.3 9.8 38.9 L12.2 31.5 C8.4 29.8 6 26.7 6 23 V15 C6 8.5 9.5 4 14 4 Z"
          fill={`url(#${bubbleGrad})`}
          stroke={inverted ? 'rgba(255,248,239,0.28)' : '#DFB48E'}
          strokeWidth="1.2"
        />
      </g>

      {/* Mug handle */}
      <path
        d="M49 27 C57.5 26.2 60.5 31 59.5 37.5 C58.5 43.2 54.5 45.8 47.5 44.5"
        fill="none"
        stroke={`url(#${mugGrad})`}
        strokeWidth="5.2"
        strokeLinecap="round"
      />

      {/* Terracotta coffee mug body */}
      <path
        d="M16 22 H50 V38 C50 46.8 43.2 52 33 52 C22.8 52 16 46.8 16 38 Z"
        fill={`url(#${mugGrad})`}
      />

      {/* Rim & latte foam */}
      <ellipse cx="33" cy="22" rx="17" ry="4.8" fill="#D9734B" />
      <ellipse cx="33" cy="22" rx="14.2" ry="3.4" fill={`url(#${latteGrad})`} />
      {/* Tiny cream latte heart */}
      <path
        d="M33 24.2 C30.5 22.8 29.5 21.4 30.8 20.6 C31.8 20 32.7 20.6 33 21.3 C33.3 20.6 34.2 20 35.2 20.6 C36.5 21.4 35.5 22.8 33 24.2 Z"
        fill="#FFF6EB"
      />

      {/* Crisp cream checkmark on the mug */}
      <path
        d="M25.5 36.2 L30.8 41.3 L41.2 30.8"
        fill="none"
        stroke="rgba(36,23,17,0.22)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(0, 1.3)"
      />
      <path
        d="M25.5 36.2 L30.8 41.3 L41.2 30.8"
        fill="none"
        stroke="#FFF7EE"
        strokeWidth="4.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Wordmark */}
      <text
        x="70"
        y="39"
        fontFamily="'Plus Jakarta Sans', 'DM Sans', ui-sans-serif, system-ui, sans-serif"
        fontWeight="800"
        fontSize="28"
        letterSpacing="-0.7"
        aria-hidden="true"
      >
        <tspan fill={inverted ? '#FFF8EF' : colors.espresso}>Thread</tspan>
        <tspan fill={inverted ? colors.caramel : colors.terracotta}>Perk</tspan>
      </text>
    </svg>
  )
}

/**
 * Stylized hero artwork echoing the ThreadPerk brand visual:
 * glowing cream speech bubble, matte terracotta mug with latte art, cream checkmark, and espresso plinth.
 */
export function HeroMugArt({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, '')
  const bubble = `tp-hb-${uid}`
  const mug = `tp-hm-${uid}`
  const rim = `tp-hr-${uid}`
  const crema = `tp-hc-${uid}`
  const plinth = `tp-hp-${uid}`
  const glow = `tp-hg-${uid}`

  return (
    <svg
      viewBox="0 0 280 230"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <radialGradient id={glow} cx="58%" cy="42%" r="52%">
          <stop offset="0%" stopColor="#E89B5A" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#E89B5A" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={bubble} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#FFF2E2" />
          <stop offset="55%" stopColor="#F2CEAB" />
          <stop offset="100%" stopColor="#D7A176" />
        </linearGradient>
        <linearGradient id={mug} x1="12%" y1="8%" x2="90%" y2="92%">
          <stop offset="0%" stopColor="#D6643C" />
          <stop offset="48%" stopColor="#B84925" />
          <stop offset="100%" stopColor="#7C2A12" />
        </linearGradient>
        <linearGradient id={rim} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#A94120" />
          <stop offset="50%" stopColor="#DE744C" />
          <stop offset="100%" stopColor="#923316" />
        </linearGradient>
        <radialGradient id={crema} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#E4A262" />
          <stop offset="68%" stopColor="#B66B33" />
          <stop offset="100%" stopColor="#7D4119" />
        </radialGradient>
        <linearGradient id={plinth} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#663925" />
          <stop offset="100%" stopColor="#2B150C" />
        </linearGradient>
      </defs>

      {/* Warm ambient glow */}
      <circle cx="155" cy="100" r="108" fill={`url(#${glow})`} />

      {/* Pedestal / tabletop plinth */}
      <path d="M52 190 L152 168 L256 188 L156 218 Z" fill={`url(#${plinth})`} />
      <path d="M52 190 L156 218 V228 L52 200 Z" fill="#2A140B" />
      <path d="M156 218 L256 188 V198 L156 228 Z" fill="#1C0C06" />

      {/* Soft shadow under mug */}
      <ellipse cx="164" cy="189" rx="54" ry="13" fill="rgba(18, 7, 3, 0.55)" />

      {/* Floating warm cream speech bubble */}
      <g>
        <path
          d="M78 24 H200 C222 24 236 40 236 62 V84 C236 106 222 122 200 122 H112 L84 141 C80 143.6 75.5 140 77 135.5 L83.5 116 C69.5 110 60 98.5 60 84 V62 C60 40 70 24 78 24 Z"
          fill={`url(#${bubble})`}
        />
        {/* Subtle inner specular highlight */}
        <path
          d="M84 32 H194 C210 32 222 42 224 56"
          stroke="rgba(255,255,255,0.55)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </g>

      {/* Mug handle */}
      <path
        d="M210 105 C239 103 250 118 247 141 C244 162 230 171 206 167"
        stroke={`url(#${mug})`}
        strokeWidth="16"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M214 108 C234 107 242 118 240 137"
        stroke="rgba(255,214,185,0.22)"
        strokeWidth="3.5"
        strokeLinecap="round"
        fill="none"
      />

      {/* Terracotta mug body */}
      <path
        d="M110 88 H216 L213 152 C211.5 176 193 190 163 190 C133 190 114.5 176 113 152 Z"
        fill={`url(#${mug})`}
      />
      {/* Rim & espresso latte art */}
      <ellipse cx="163" cy="88" rx="53" ry="14" fill={`url(#${rim})`} />
      <ellipse cx="163" cy="88" rx="45" ry="10.2" fill={`url(#${crema})`} />
      {/* Rosetta latte art */}
      <path
        d="M163 95 C154 91.5 151 87.5 155 85 C158.5 82.8 161.8 84.8 163 87.2 C164.2 84.8 167.5 82.8 171 85 C175 87.5 172 91.5 163 95 Z"
        fill="#FFF5E8"
      />
      <path
        d="M163 85 C158 83 157 80.5 160 79.4 C161.6 78.8 162.6 79.6 163 80.8 C163.4 79.6 164.4 78.8 166 79.4 C169 80.5 168 83 163 85 Z"
        fill="#FFF5E8"
        opacity="0.92"
      />

      {/* Cream checkmark on front of mug */}
      <path
        d="M141 140 L156 155 L186 124"
        stroke="rgba(36, 16, 8, 0.35)"
        strokeWidth="13"
        strokeLinecap="round"
        strokeLinejoin="round"
        transform="translate(0, 3.5)"
      />
      <path
        d="M141 140 L156 155 L186 124"
        stroke="#FFF4E5"
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

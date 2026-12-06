/**
 * Board game icon: a caro board with X and O, two playing cards (♥, ♠) and a chess knight.
 * Drawn inline so it needs no asset request and stays crisp at any size.
 */
export function GamesIcon({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block' }}
    >
      {/* Caro board */}
      <g transform="translate(-2 -3) rotate(-8 22 22)">
        <rect
          x="5"
          y="6"
          width="32"
          height="32"
          rx="4"
          fill="#ffffff"
          stroke="#1f2937"
          strokeWidth="2"
        />
        <path d="M15.7 6v32M26.3 6v32M5 16.7h32M5 27.3h32" stroke="#94a3b8" strokeWidth="1.5" />
        <path d="M8 9l5 5M13 9l-5 5" stroke="#e11d48" strokeWidth="2.6" strokeLinecap="round" />
        <circle cx="21" cy="22" r="3.2" fill="none" stroke="#0284c7" strokeWidth="2.4" />
        <path d="M29 30l5 5M34 30l-5 5" stroke="#e11d48" strokeWidth="2.6" strokeLinecap="round" />
      </g>
      {/* Playing cards */}
      <g transform="translate(-4 -4) rotate(-14 44 30)">
        <rect
          x="33"
          y="14"
          width="20"
          height="28"
          rx="3"
          fill="#ffffff"
          stroke="#1f2937"
          strokeWidth="2"
        />
        <path d="M43 33c-4-3-6-5-6-8a3 3 0 0 1 6-1a3 3 0 0 1 6 1c0 3-2 5-6 8z" fill="#e11d48" />
      </g>
      <g transform="rotate(10 50 34)">
        <rect
          x="40"
          y="18"
          width="20"
          height="28"
          rx="3"
          fill="#ffffff"
          stroke="#1f2937"
          strokeWidth="2"
        />
        <path
          d="M50 25c-4 4-6 6-6 9a3 3 0 0 0 5 2l-1 4h4l-1-4a3 3 0 0 0 5-2c0-3-2-5-6-9z"
          fill="#1f2937"
        />
      </g>
      {/* Chess knight */}
      <g transform="translate(-1 4) scale(0.92)">
        <path
          d="M17 60h22v-5h-3c-1-5 1-9 3-13c2-5 1-11-4-15c-3-2-6-3-9-3l-2-4l-2 5c-3 2-5 5-6 9l-1 5l4 2l3-3l4-1c0 3-2 5-4 7c-3 3-5 6-5 11h-0z"
          fill="#1f2937"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <circle cx="26" cy="31" r="1.4" fill="#ffffff" />
      </g>
    </svg>
  )
}

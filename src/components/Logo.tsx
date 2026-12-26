/** Bubble-letter title in the style of the printed sheets; colours follow the table theme. */
export function Logo({ subtitle, compact = false }: { subtitle?: string; compact?: boolean }) {
  const lines = compact ? ['Guess Who?'] : ['Aranda', 'Guess Who?']
  const height = compact ? 92 : 190
  return (
    <svg className={compact ? 'logo logo-compact' : 'logo'} viewBox={compact ? '72 0 376 92' : `0 0 520 ${height + (subtitle ? 34 : 0)}`} role="img" aria-label="Aranda Guess Who">
      <defs>
        <linearGradient id="logo-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--logo-hi)" />
          <stop offset="0.55" stopColor="var(--logo)" />
          <stop offset="1" stopColor="var(--logo-lo)" />
        </linearGradient>
      </defs>
      {!compact && (
        <g className="logo-deco" fill="var(--logo-hi)" stroke="#1d1b2b" strokeWidth="3" strokeLinejoin="round">
          <Star x={64} y={48} r={20} />
          <Star x={462} y={58} r={15} />
          <Star x={40} y={150} r={12} />
          <Star x={486} y={150} r={18} />
        </g>
      )}
      {lines.map((line, i) => {
        const y = compact ? 68 : i === 0 ? 76 : 160
        const size = compact ? 70 : i === 0 ? 74 : 88
        return (
          <g key={line} fontFamily="'Lilita One', 'Arial Black', sans-serif" fontSize={size} textAnchor="middle">
            <text x="260" y={y + 5} fill="#1d1b2b" stroke="#1d1b2b" strokeWidth="20" strokeLinejoin="round" opacity="0.35">
              {line}
            </text>
            <text x="260" y={y} fill="#1d1b2b" stroke="#1d1b2b" strokeWidth="18" strokeLinejoin="round">
              {line}
            </text>
            <text x="260" y={y} fill="#fff" stroke="#fff" strokeWidth="9" strokeLinejoin="round">
              {line}
            </text>
            <text x="260" y={y} fill="url(#logo-fill)">
              {line}
            </text>
          </g>
        )
      })}
      {subtitle && (
        <text x="260" y={height + 22} textAnchor="middle" className="logo-sub">
          {subtitle}
        </text>
      )}
    </svg>
  )
}

function Star({ x, y, r }: { x: number; y: number; r: number }) {
  const points = Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? r : r * 0.45
    const angle = (Math.PI / 5) * i - Math.PI / 2
    return `${(x + radius * Math.cos(angle)).toFixed(1)},${(y + radius * Math.sin(angle)).toFixed(1)}`
  })
  return <polygon points={points.join(' ')} />
}

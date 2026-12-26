import { useId, useLayoutEffect, useRef, useState } from 'react'

/*
 * The glossy bubble lettering, stars and question marks of the printed sheets, drawn as SVG.
 * Every colour is a theme token, so the same markup follows whichever generation is on the table.
 */

const SIZE = 100 // font size in SVG units; everything else is a fraction of it
const OUTLINE = 0.15 * SIZE
const RIM = 0.27 * SIZE

function starPoints(r: number) {
  return Array.from({ length: 10 }, (_, i) => {
    const radius = i % 2 === 0 ? r : r * 0.52
    const angle = (Math.PI / 5) * i - Math.PI / 2
    return `${(radius * Math.cos(angle)).toFixed(2)},${(radius * Math.sin(angle)).toFixed(2)}`
  }).join(' ')
}

/** A puffy five-point star. Draws inside an <svg>; `r` is its radius in the parent's units. */
export function StarShape({ x, y, r, rotate = 0 }: { x: number; y: number; r: number; rotate?: number }) {
  const points = starPoints(r * 0.8)
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate})`} strokeLinejoin="round">
      <polygon points={points} fill="var(--star-ink)" stroke="var(--star-ink)" strokeWidth={r * 0.62} />
      <polygon points={points} fill="var(--star)" stroke="var(--star)" strokeWidth={r * 0.26} />
      <ellipse cx={-r * 0.2} cy={-r * 0.24} rx={r * 0.2} ry={r * 0.11} transform="rotate(-35)" fill="var(--star-hi)" opacity="0.9" />
    </g>
  )
}

const HOOK = 'M-17,-18 C-17,-37 17,-37 17,-17 C17,-3 0,-4 0,11'
const DOT = 'M0,32 h0.01'

/** A bubble question mark built from fat round strokes, about 60 wide and 100 tall at scale 1. */
export function QuestionShape({ x, y, scale = 1, rotate = 0, gradient }: { x: number; y: number; scale?: number; rotate?: number; gradient: string }) {
  const both = `${HOOK} ${DOT}`
  return (
    <g transform={`translate(${x} ${y}) rotate(${rotate}) scale(${scale})`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={both} stroke="var(--logo-rim)" strokeWidth="32" />
      <path d={both} stroke="var(--logo-outline)" strokeWidth="26" />
      <path d={both} stroke={`url(#${gradient})`} strokeWidth="17" />
      <path d={HOOK} stroke="#fff" strokeWidth="4.5" opacity="0.9" pathLength="100" strokeDasharray="34 100" strokeDashoffset="-6" transform="translate(-2.5 -3)" />
      <circle cx="-2.6" cy="29.4" r="2.6" fill="#fff" opacity="0.9" />
    </g>
  )
}

function Fill({ id }: { id: string }) {
  // userSpaceOnUse so strokes without a bounding box (the question mark dot) still paint
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="-42" x2="0" y2="42">
      <stop offset="0" stopColor="var(--logo-hi)" />
      <stop offset="0.5" stopColor="var(--logo)" />
      <stop offset="1" stopColor="var(--logo-lo)" />
    </linearGradient>
  )
}

/** A standalone star, sized by CSS (`width`/`height`, or `font-size` since it is 1em wide by default). */
export function Star({ className = '' }: { className?: string }) {
  return (
    <svg className={`deco deco-star ${className}`} viewBox="-50 -50 100 100" aria-hidden>
      <StarShape x={0} y={2} r={42} />
    </svg>
  )
}

/** A standalone bubble question mark, sized by CSS. */
export function QuestionMark({ className = '' }: { className?: string }) {
  const id = useId()
  return (
    <svg className={`deco deco-question ${className}`} viewBox="-36 -52 72 104" aria-hidden>
      <defs>
        <Fill id={id} />
      </defs>
      <QuestionShape x={0} y={0} gradient={id} />
    </svg>
  )
}

interface Props {
  /** one entry per line of lettering */
  lines: string[]
  /** relative size of each line; defaults to 1 for all */
  scale?: number[]
  /** stars and question marks around the lettering, as on the sheets */
  decorated?: boolean
  className?: string
  label?: string
}

const LINE_GAP = 0.98

/** Glossy bubble lettering in the style of the sheet titles. Scales to the width or height CSS gives it. */
export function BubbleTitle({ lines, scale, decorated = true, className = '', label }: Props) {
  const uid = useId()
  const refs = useRef<(SVGTextElement | null)[]>([])
  const sizes = lines.map((_, i) => SIZE * (scale?.[i] ?? 1))
  const [widths, setWidths] = useState<number[]>(() => lines.map((line, i) => line.length * sizes[i] * 0.58))
  const key = lines.join('\n') + sizes.join(',')

  useLayoutEffect(() => {
    const measure = () => setWidths(refs.current.slice(0, lines.length).map((el, i) => el?.getComputedTextLength() || lines[i].length * sizes[i] * 0.58))
    measure()
    document.fonts?.ready.then(measure).catch(() => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  let y = 0
  const baselines = sizes.map((size, i) => {
    y += i === 0 ? size * 0.76 : size * LINE_GAP
    return y
  })
  const bottom = y + SIZE * 0.24
  const half = Math.max(...widths.map((w, i) => w ?? lines[i].length * sizes[i] * 0.58)) / 2
  const side = decorated ? SIZE * 0.78 : 0
  const pad = RIM / 2 + 4
  const left = -half - side - pad
  const top = -pad - (decorated ? SIZE * 0.16 : 0)
  const width = (half + side + pad) * 2
  const height = bottom + pad - top + (decorated ? SIZE * 0.06 : 0)
  const mid = bottom / 2
  const fill = `${uid}-fill`

  const text = (i: number, props: React.SVGProps<SVGTextElement>, dx = 0, dy = 0) => (
    <text x={dx} y={baselines[i] + dy} fontSize={sizes[i]} fontFamily="var(--display)" fontWeight="700" textAnchor="middle" strokeLinejoin="round" {...props}>
      {lines[i]}
    </text>
  )

  return (
    <svg className={`bubble-title ${className}`} viewBox={`${left} ${top} ${width} ${height}`} role="img" aria-label={label ?? lines.join(' ')}>
      <defs>
        <Fill id={fill} />
        {lines.map((_, i) => (
          <g key={i}>
            <linearGradient id={`${uid}-g${i}`} gradientUnits="userSpaceOnUse" x1="0" y1={baselines[i] - sizes[i] * 0.74} x2="0" y2={baselines[i] + sizes[i] * 0.06}>
              <stop offset="0" stopColor="var(--logo-hi)" />
              <stop offset="0.5" stopColor="var(--logo)" />
              <stop offset="1" stopColor="var(--logo-lo)" />
            </linearGradient>
            {/* a crescent along the top-left of each stroke: the letter, inset, minus a copy pushed down and right */}
            <mask id={`${uid}-gloss${i}`} maskUnits="userSpaceOnUse" x={left} y={top} width={width} height={height}>
              {text(i, { fill: '#fff', stroke: '#000', strokeWidth: sizes[i] * 0.075 })}
              {text(i, { fill: '#000', stroke: '#000', strokeWidth: sizes[i] * 0.02 }, sizes[i] * 0.035, sizes[i] * 0.085)}
            </mask>
            <mask id={`${uid}-shade${i}`} maskUnits="userSpaceOnUse" x={left} y={top} width={width} height={height}>
              {text(i, { fill: '#fff' })}
              {text(i, { fill: '#000', stroke: '#000', strokeWidth: sizes[i] * 0.02 }, -sizes[i] * 0.02, -sizes[i] * 0.07)}
            </mask>
            <linearGradient id={`${uid}-fade${i}`} gradientUnits="userSpaceOnUse" x1="0" y1={baselines[i] - sizes[i] * 0.74} x2="0" y2={baselines[i]}>
              <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
              <stop offset="0.55" stopColor="#fff" stopOpacity="0.85" />
              <stop offset="1" stopColor="#fff" stopOpacity="0.25" />
            </linearGradient>
          </g>
        ))}
      </defs>
      <g>
        {lines.map((_, i) => (
          <g key={`rim${i}`}>
            {text(i, { fill: 'rgba(0,0,0,0.28)', stroke: 'rgba(0,0,0,0.28)', strokeWidth: RIM * (sizes[i] / SIZE) }, 0, sizes[i] * 0.06)}
            {text(i, { fill: 'var(--logo-rim)', stroke: 'var(--logo-rim)', strokeWidth: RIM * (sizes[i] / SIZE) })}
          </g>
        ))}
        {decorated && (
          <g>
            <QuestionShape x={-half - SIZE * 0.42} y={mid - SIZE * 0.08} scale={0.78} rotate={-16} gradient={fill} />
            <QuestionShape x={half + SIZE * 0.42} y={mid - SIZE * 0.08} scale={0.78} rotate={16} gradient={fill} />
            <StarShape x={-half - SIZE * 0.06} y={-SIZE * 0.05} r={SIZE * 0.14} rotate={-12} />
            <StarShape x={half * 0.18} y={-SIZE * 0.1} r={SIZE * 0.1} rotate={8} />
            <StarShape x={half + SIZE * 0.1} y={-SIZE * 0.02} r={SIZE * 0.16} rotate={14} />
            <StarShape x={-half - SIZE * 0.5} y={bottom - SIZE * 0.1} r={SIZE * 0.11} rotate={10} />
            <StarShape x={half + SIZE * 0.52} y={bottom - SIZE * 0.08} r={SIZE * 0.12} rotate={-10} />
          </g>
        )}
        {lines.map((_, i) => (
          <g key={`face${i}`}>
            {text(i, { fill: 'var(--logo-outline)', stroke: 'var(--logo-outline)', strokeWidth: OUTLINE * (sizes[i] / SIZE) })}
            {text(i, { fill: `url(#${uid}-g${i})`, ref: (el: SVGTextElement | null) => void (refs.current[i] = el) })}
            {text(i, { fill: 'var(--logo-lo)', mask: `url(#${uid}-shade${i})`, opacity: 0.55 })}
            {text(i, { fill: `url(#${uid}-fade${i})`, mask: `url(#${uid}-gloss${i})` })}
          </g>
        ))}
      </g>
    </svg>
  )
}

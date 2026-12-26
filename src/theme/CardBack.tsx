import { useId } from 'react'
import { QuestionShape, StarShape } from './BubbleTitle'

/**
 * The back of every card: the generation's colour, the sheet's dashed cut line, a bubble question mark and stars.
 * Fills its parent (a 0.69 wide card). It is the same for wild cards, so a face-down card gives nothing away.
 */
export function CardBack({ className = '' }: { className?: string }) {
  const id = useId()
  return (
    <svg className={`card-back ${className}`} viewBox="0 0 69 100" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <radialGradient id={`${id}-bg`} cx="0.5" cy="0.4" r="0.75">
          <stop offset="0" stopColor="var(--table-hi)" />
          <stop offset="0.6" stopColor="var(--table)" />
          <stop offset="1" stopColor="var(--table-lo)" />
        </radialGradient>
        <linearGradient id={`${id}-q`} gradientUnits="userSpaceOnUse" x1="0" y1="-42" x2="0" y2="42">
          <stop offset="0" stopColor="var(--logo-hi)" />
          <stop offset="0.5" stopColor="var(--logo)" />
          <stop offset="1" stopColor="var(--logo-lo)" />
        </linearGradient>
        <pattern id={`${id}-p`} width="17.25" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(-12)">
          <g fill="none" stroke="var(--deco)" strokeWidth="1.5" strokeLinecap="round">
            <path d="M3,4.6 C3,2.2 7.4,2.2 7.4,4.7 C7.4,6.5 5.2,6.4 5.2,8.3 M5.2,11 h0.01" />
            <path d="M11.6,14.6 C11.6,12.2 16,12.2 16,14.7 C16,16.5 13.8,16.4 13.8,18.3 M13.8,21 h0.01" transform="translate(0 -3)" />
          </g>
        </pattern>
      </defs>
      <rect width="69" height="100" fill={`url(#${id}-bg)`} />
      <rect width="69" height="100" fill={`url(#${id}-p)`} />
      <rect x="4.5" y="4.5" width="60" height="91" rx="5" fill="none" stroke="var(--dash)" strokeWidth="0.9" strokeDasharray="3.2 2.4" strokeLinecap="round" />
      <ellipse cx="34.5" cy="50" rx="22" ry="26" fill="rgba(0,0,0,0.16)" />
      <QuestionShape x={34.5} y={49} scale={0.5} rotate={-6} gradient={`${id}-q`} />
      <StarShape x={14} y={16} r={5} rotate={-12} />
      <StarShape x={56} y={21} r={3.6} rotate={10} />
      <StarShape x={13} y={80} r={3.6} rotate={12} />
      <StarShape x={55} y={84} r={5} rotate={-8} />
    </svg>
  )
}

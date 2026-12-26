import { BubbleTitle } from '../theme'

/** The game title in the sheets' bubble lettering; colours follow the table theme. */
export function Logo({ subtitle, compact = false }: { subtitle?: string; compact?: boolean }) {
  if (compact) return <BubbleTitle className="logo logo-compact" lines={['Guess Who?']} decorated={false} label="Aranda Guess Who" />
  return (
    <div className="logo-wrap">
      <BubbleTitle className="logo" lines={['Aranda', 'Guess Who?']} scale={[0.82, 1]} label="Aranda Guess Who" />
      {subtitle && <p className="logo-sub">{subtitle}</p>}
    </div>
  )
}

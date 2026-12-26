import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { GENERATIONS, GENERATION_LABEL, type Generation } from '../../shared/cards'
import { play } from '../sound'

interface Props {
  generation: Generation
  wild: boolean
  disabled?: boolean
  onChange: (next: { generation: Generation; wild: boolean }) => void
}

export function GenerationPicker({ generation, wild, disabled = false, onChange }: Props) {
  // shown at once; in a lobby the confirmed value comes back from the server a moment later
  const [wildShown, setWildShown] = useState(wild)
  useEffect(() => setWildShown(wild), [wild])
  return (
    <div className="picker" role="group" aria-label="Deck">
      <div className="picker-gens">
        {GENERATIONS.map((g) => (
          <motion.button
            key={g}
            className={`gen-chip gen-${g}${g === generation ? ' is-active' : ''}`}
            whileTap={disabled ? undefined : { scale: 0.92 }}
            aria-pressed={g === generation}
            data-testid={`generation-${g}`}
            disabled={disabled}
            onClick={() => {
              if (g === generation) return
              play('click')
              onChange({ generation: g, wild })
            }}
          >
            {GENERATION_LABEL[g]}
          </motion.button>
        ))}
      </div>
      <label className={`switch${disabled ? ' is-disabled' : ''}`}>
        <input
          type="checkbox"
          data-testid="wild-toggle"
          checked={wildShown}
          disabled={disabled}
          onChange={(e) => {
            play('click')
            setWildShown(e.target.checked)
            onChange({ generation, wild: e.target.checked })
          }}
        />
        <span className="switch-track" aria-hidden />
        <span>Wild cards (Will &amp; Lenox)</span>
      </label>
    </div>
  )
}

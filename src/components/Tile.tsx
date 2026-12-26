import { memo } from 'react'
import { motion } from 'motion/react'
import { CARDS, isWild } from '../../shared/cards'

export const TILE_RATIO = 0.69 // width / height of a tile including its name plate

interface Props {
  id: string
  down: boolean
  /** seconds to wait before this tile moves, used for the deal-in and for ripples */
  delay: number
  dealt: boolean
  picking: boolean
  onPress: (id: string) => void
}

export const Tile = memo(function Tile({ id, down, delay, dealt, picking, onPress }: Props) {
  const card = CARDS[id]
  const lying = down || !dealt
  const spring = down
    ? { type: 'spring' as const, stiffness: 320, damping: 17, mass: 0.9, delay }
    : { type: 'spring' as const, stiffness: 260, damping: 13, mass: 0.8, delay }
  return (
    <button
      type="button"
      className={`tile${down ? ' is-down' : ''}${picking && !down ? ' is-pickable' : ''}${isWild(id) ? ' is-wild' : ''}`}
      style={{ width: 'var(--tile)', height: `calc(var(--tile) / ${TILE_RATIO})`, fontSize: 'var(--tile)' }}
      onClick={() => onPress(id)}
      aria-label={`${card.name}${down ? ', flipped down' : ''}`}
      aria-pressed={down}
      data-testid={`tile-${id}`}
      data-flipped={down}
    >
      <span className="tile-slot" aria-hidden>
        <span className="tile-slot-name">{card.name}</span>
      </span>
      <motion.span
        className="tile-shadow"
        aria-hidden
        initial={false}
        animate={{ opacity: lying ? 0.55 : 0, scaleY: lying ? 1 : 0.2 }}
        transition={{ duration: 0.25, delay }}
      />
      <motion.span
        className="tile-door"
        initial={{ rotateX: -96 }}
        animate={{ rotateX: lying ? (dealt ? -70 : -96) : 0 }}
        transition={spring}
      >
        <span className="tile-face">
          <motion.img layoutId={`portrait-${id}`} src={`/${card.img}`} alt="" draggable={false} loading="eager" />
          <span className="tile-name">{card.name}</span>
        </span>
        <motion.span className="tile-dim" initial={false} animate={{ opacity: lying ? 0.5 : 0 }} transition={{ duration: 0.2, delay }} />
      </motion.span>
    </button>
  )
})

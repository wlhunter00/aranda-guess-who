import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { CARDS } from '../../shared/cards'
import { MysteryCard } from './MysteryCard'
import { Confetti } from './Confetti'
import { play } from '../sound'

const pop = { type: 'spring' as const, stiffness: 260, damping: 20 }

/** Your secret card flips in large; a tap (or a short wait) sends it to its slot. */
export function RevealOverlay({ id, onDone }: { id: string; onDone: () => void }) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const flip = setTimeout(() => {
      setShown(true)
      play('reveal')
    }, 450)
    const done = setTimeout(onDone, 3200)
    return () => {
      clearTimeout(flip)
      clearTimeout(done)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    <motion.div className="overlay" onClick={onDone} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label="Your mystery card">
      <motion.p className="overlay-title" initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.1 }}>
        Your mystery card
      </motion.p>
      <motion.div layoutId="mystery-card" className="reveal-card" transition={pop}>
        <MysteryCard id={id} hidden={!shown} foil />
      </motion.div>
      <motion.p className="overlay-hint" initial={{ opacity: 0 }} animate={{ opacity: 0.85 }} transition={{ delay: 1.2 }}>
        Keep it secret. Tap to start.
      </motion.p>
    </motion.div>
  )
}

/** The picked tile zooms out of the grid into a confirm view. */
export function GuessOverlay({ id, onConfirm, onCancel }: { id: string; onConfirm: () => void; onCancel: () => void }) {
  const card = CARDS[id]
  return (
    <motion.div className="overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onCancel} role="dialog" aria-label={`Guess ${card.name}`}>
      <p className="overlay-title">Final guess</p>
      <div className="guess-card" onClick={(e) => e.stopPropagation()}>
        <motion.img layoutId={`portrait-${id}`} src={`/${card.img}`} alt={card.name} transition={pop} />
        <span className="mystery-name">{card.name}</span>
      </div>
      <p className="overlay-hint">Right wins the game. Wrong loses it.</p>
      <div className="overlay-actions" onClick={(e) => e.stopPropagation()}>
        <button className="btn btn-ghost" onClick={onCancel}>
          Back
        </button>
        <button className="btn btn-primary" onClick={onConfirm} onKeyDown={(e) => e.repeat && e.preventDefault()} autoFocus data-testid="confirm-guess">
          It's {card.name}!
        </button>
      </div>
    </motion.div>
  )
}

interface ResultProps {
  won: boolean
  title: string
  detail: string
  /** the opponent's card, flipped over after a beat */
  revealId: string | null
  revealLabel: string
  children: React.ReactNode
}

export function ResultOverlay({ won, title, detail, revealId, revealLabel, children }: ResultProps) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    play(won ? 'win' : 'lose')
    const t = setTimeout(() => setShown(true), 500)
    return () => clearTimeout(t)
  }, [won])
  return (
    <motion.div className={`overlay result ${won ? 'is-win' : 'is-lose'}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} role="dialog" aria-label={title} data-testid="result" data-result={won ? 'win' : 'lose'}>
      {won && <Confetti />}
      <motion.h2 className="result-title" initial={{ scale: 0.4, opacity: 0, rotate: -6 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 11 }}>
        {title}
      </motion.h2>
      <p className="overlay-hint">{detail}</p>
      <motion.div className="reveal-card" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ ...pop, delay: 0.15 }}>
        <MysteryCard id={revealId} hidden={!shown} foil label={revealLabel} testId="opponent-card" />
      </motion.div>
      <div className="overlay-foot">{children}</div>
    </motion.div>
  )
}

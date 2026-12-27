import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from 'motion/react'
import { TURN_TIMER_OPTIONS } from '../../shared/protocol'
import { play } from '../sound'

const HOT_SECONDS = 5
const WARN_SECONDS = 10

/** Milliseconds left until `endsAt` (on this device's clock), refreshed ten times a second. */
function useRemaining(endsAt: number): number {
  const [left, setLeft] = useState(() => Math.max(0, endsAt - Date.now()))
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, endsAt - Date.now()))
    tick()
    const id = setInterval(tick, 100)
    return () => clearInterval(id)
  }, [endsAt])
  return left
}

interface ClockProps {
  /** When the step runs out, on this device's clock. */
  endsAt: number
  /** Length of a full step in seconds. */
  total: number
  /** True when this player is the one who has to act: they get the ticks and the red edge. */
  mine: boolean
}

/** The countdown at the end of the turn pill: a ring that drains and the seconds left. */
export function TurnClock({ endsAt, total, mine }: ClockProps) {
  const left = useRemaining(endsAt)
  const seconds = Math.min(total, Math.ceil(left / 1000))
  const level = seconds <= HOT_SECONDS ? 'hot' : seconds <= WARN_SECONDS ? 'warn' : 'calm'
  const hurry = mine && level === 'hot'

  const last = useRef(seconds)
  useEffect(() => {
    if (seconds < last.current && hurry && seconds > 0) play('tick')
    last.current = seconds
  }, [seconds, hurry])

  return (
    <span className={`turn-clock is-${level}`} role="timer" aria-label={`${seconds} seconds left`} data-testid="turn-clock" data-seconds={seconds} data-level={level}>
      <svg viewBox="0 0 36 36" aria-hidden>
        <circle className="clock-track" cx="18" cy="18" r="15" />
        <circle className="clock-ring" cx="18" cy="18" r="15" pathLength={100} strokeDasharray={100} strokeDashoffset={100 * (1 - Math.min(1, left / (total * 1000)))} transform="rotate(-90 18 18)" />
      </svg>
      <AnimatePresence initial={false}>
        <motion.b
          key={seconds}
          initial={{ y: '-70%', opacity: 0, scale: level === 'hot' ? 1.7 : 1 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: '70%', opacity: 0 }}
          transition={level === 'hot' ? { type: 'spring', stiffness: 520, damping: 16 } : { duration: 0.22 }}
        >
          {seconds}
        </motion.b>
      </AnimatePresence>
      {hurry && createPortal(<span className="hurry-edge" aria-hidden />, document.body)}
    </span>
  )
}

/** Flashes over the table when a turn was passed on by the clock. */
export function TimeUpBanner({ mine, name }: { mine: boolean; name: string }) {
  return (
    <motion.div className="timeup" data-testid="time-up" role="status" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3 } }}>
      <motion.span className="timeup-wave" initial={{ scale: 0.2, opacity: 0.9 }} animate={{ scale: 2.6, opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut' }} />
      <motion.span className="timeup-wave" initial={{ scale: 0.2, opacity: 0.7 }} animate={{ scale: 2, opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut', delay: 0.14 }} />
      <motion.p
        className="timeup-title"
        initial={{ scale: 0.3, rotate: -14, y: 20 }}
        animate={{ scale: 1, rotate: -4, y: 0 }}
        exit={{ scale: 1.15, y: -24, opacity: 0, transition: { duration: 0.25 } }}
        transition={{ type: 'spring', stiffness: 420, damping: 13 }}
      >
        Time&rsquo;s up!
      </motion.p>
      <motion.p className="timeup-sub" initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.22, type: 'spring', stiffness: 300, damping: 20 }}>
        {mine ? `${name}\u2019s turn now` : 'Your turn!'}
      </motion.p>
    </motion.div>
  )
}

const DIAL_FULL = Math.max(...TURN_TIMER_OPTIONS)
const SPARKS = [0, 45, 90, 135, 180, 225, 270, 315]

/** A little stopwatch that winds to the chosen time. */
function TimerDial({ seconds }: { seconds: number }) {
  const shown = useMotionValue(seconds)
  const label = useTransform(shown, (v) => String(Math.round(v)))
  const offset = useTransform(shown, (v) => 100 * (1 - v / DIAL_FULL))
  const hand = useTransform(shown, (v) => (v / DIAL_FULL) * 360)
  const [burst, setBurst] = useState(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    setBurst((n) => n + 1)
    const controls = animate(shown, seconds, { type: 'spring', stiffness: 170, damping: 15 })
    return () => controls.stop()
  }, [seconds, shown])
  const off = seconds === 0

  return (
    <motion.span className={`timer-dial${off ? ' is-off' : ''}`} key={burst} initial={burst ? { scale: 0.82, rotate: -10 } : false} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 460, damping: 11 }} aria-hidden>
      <svg viewBox="0 0 48 48">
        <circle className="dial-track" cx="24" cy="24" r="20" />
        <motion.circle className="dial-ring" cx="24" cy="24" r="20" pathLength={100} strokeDasharray={100} style={{ strokeDashoffset: offset }} transform="rotate(-90 24 24)" />
        <motion.g style={{ rotate: hand, transformOrigin: '24px 24px' }}>
          <circle className="dial-knob" cx="24" cy="4" r="3.2" />
        </motion.g>
      </svg>
      <AnimatePresence mode="wait" initial={false}>
        {off ? (
          <motion.span key="off" className="dial-label dial-off" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ duration: 0.15 }}>
            &infin;
          </motion.span>
        ) : (
          <motion.span key="on" className="dial-label" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ duration: 0.15 }}>
            {label}
          </motion.span>
        )}
      </AnimatePresence>
      {burst > 0 &&
        SPARKS.map((deg) => (
          <span key={deg} className="dial-spark" style={{ rotate: `${deg}deg` }}>
            <motion.i initial={{ y: -22, scaleY: 1, opacity: 1 }} animate={{ y: -38, scaleY: 0.2, opacity: 0 }} transition={{ duration: 0.45, ease: 'easeOut' }} />
          </span>
        ))}
    </motion.span>
  )
}

interface PickerProps {
  seconds: number
  disabled?: boolean
  onChange: (seconds: number) => void
}

/** The host's turn timer control; the other player sees it move but cannot change it. */
export function TimerPicker({ seconds, disabled = false, onChange }: PickerProps) {
  // shown at once; the confirmed value comes back from the server a moment later
  const [shown, setShown] = useState(seconds)
  useEffect(() => setShown(seconds), [seconds])
  return (
    <div className="timer-picker">
      <div className="timer-row">
        <TimerDial seconds={shown} />
        <div className={`timer-options${disabled ? ' is-disabled' : ''}`} role="radiogroup" aria-label="Turn timer" data-testid="timer-picker" data-seconds={shown}>
          {TURN_TIMER_OPTIONS.map((s) => (
            <motion.button
              key={s}
              type="button"
              role="radio"
              aria-checked={s === shown}
              className={`timer-opt${s === shown ? ' is-active' : ''}`}
              data-testid={`timer-${s}`}
              disabled={disabled}
              whileTap={disabled ? undefined : { scale: 0.88 }}
              onClick={() => {
                if (s === shown) return
                play('select')
                setShown(s)
                onChange(s)
              }}
            >
              {s === shown && <motion.span layoutId="timer-thumb" className="timer-thumb" transition={{ type: 'spring', stiffness: 480, damping: 30 }} />}
              <span>{s === 0 ? 'Off' : `${s}s`}</span>
            </motion.button>
          ))}
        </div>
      </div>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p key={shown === 0 ? 'off' : 'on'} className="timer-note" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 0.8, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.15 }}>
          {shown === 0 ? 'No clock: take as long as you like.' : `Run out of time and your turn passes.`}
        </motion.p>
      </AnimatePresence>
    </div>
  )
}

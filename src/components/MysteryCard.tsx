import { useEffect, useRef } from 'react'
import { motion, useMotionTemplate, useMotionValue, useSpring, useTransform } from 'motion/react'
import { CARDS } from '../../shared/cards'
import { CardBack } from '../theme'

interface Props {
  id: string | null
  /** show the back of the card */
  hidden?: boolean
  /** foil shine that follows the pointer or the phone's tilt */
  foil?: boolean
  className?: string
  label?: string
  testId?: string
}

type OrientationCtor = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> }

/** A large card: portrait and name on the front, question mark on the back. */
export function MysteryCard({ id, hidden = false, foil = false, className = '', label, testId }: Props) {
  const card = id ? CARDS[id] : null
  const ref = useRef<HTMLDivElement>(null)
  const px = useMotionValue(0.5)
  const py = useMotionValue(0.5)
  const sx = useSpring(px, { stiffness: 180, damping: 18 })
  const sy = useSpring(py, { stiffness: 180, damping: 18 })
  const tiltX = useTransform(sy, [0, 1], [9, -9])
  const tiltY = useTransform(sx, [0, 1], [-11, 11])
  const shineX = useTransform(sx, [0, 1], [0, 100])
  const shineY = useTransform(sy, [0, 1], [0, 100])
  const shine = useMotionTemplate`${shineX}% ${shineY}%`
  const flip = hidden || !card ? 180 : 0

  useEffect(() => {
    if (!foil) return
    const onTilt = (e: DeviceOrientationEvent) => {
      if (e.gamma == null || e.beta == null) return
      px.set(Math.min(1, Math.max(0, 0.5 + e.gamma / 50)))
      py.set(Math.min(1, Math.max(0, 0.5 + (e.beta - 45) / 50)))
    }
    window.addEventListener('deviceorientation', onTilt)
    return () => window.removeEventListener('deviceorientation', onTilt)
  }, [foil, px, py])

  const onPointer = (e: React.PointerEvent) => {
    if (!foil || !ref.current) return
    const rect = ref.current.getBoundingClientRect()
    px.set((e.clientX - rect.left) / rect.width)
    py.set((e.clientY - rect.top) / rect.height)
  }
  const rest = () => {
    px.set(0.5)
    py.set(0.5)
  }
  const askTilt = () => {
    // iOS only reports tilt after a tap grants permission
    const ctor = window.DeviceOrientationEvent as OrientationCtor | undefined
    ctor?.requestPermission?.().catch(() => {})
  }

  return (
    <div
      ref={ref}
      className={`mystery ${className}`}
      data-testid={testId}
      data-card-id={hidden ? undefined : (id ?? undefined)}
      onPointerMove={onPointer}
      onPointerLeave={rest}
      onPointerUp={(e) => e.pointerType !== 'mouse' && rest()}
      onClick={foil ? askTilt : undefined}
    >
      <motion.div className="mystery-tilt" style={foil ? { rotateX: tiltX, rotateY: tiltY } : undefined}>
        <motion.div className="mystery-flip" initial={false} animate={{ rotateY: flip }} transition={{ type: 'spring', stiffness: 150, damping: 15 }}>
          <div className="mystery-front">
            {card && <img src={`/${card.img}`} alt={card.name} draggable={false} />}
            <span className="mystery-name">{card?.name}</span>
            {foil && <motion.span className="mystery-foil" style={{ backgroundPosition: shine }} />}
          </div>
          <div className="mystery-back" aria-hidden>
            <CardBack />
          </div>
        </motion.div>
      </motion.div>
      {label && <span className="mystery-label">{label}</span>}
    </div>
  )
}

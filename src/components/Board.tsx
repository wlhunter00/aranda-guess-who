import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Tile, TILE_RATIO } from './Tile'
import { play } from '../sound'

interface Props {
  cards: string[]
  flipped: ReadonlySet<string>
  /** changes when a new round is dealt, which replays the deal-in */
  round: number
  picking?: boolean
  onPress: (id: string) => void
}

const DEAL_STEP = 0.035
const RIPPLE_STEP = 0.045

function bestGrid(count: number, width: number, height: number, gap: number) {
  let best = { cols: 4, tile: 0 }
  for (let cols = 2; cols <= count; cols++) {
    const rows = Math.ceil(count / cols)
    const tile = Math.min((width - gap * (cols - 1)) / cols, ((height - gap * (rows - 1)) / rows) * TILE_RATIO)
    // prefer full rows when sizes are close
    const score = tile * (count % cols === 0 ? 1.04 : 1)
    if (score > best.tile * (count % best.cols === 0 ? 1.04 : 1)) best = { cols, tile }
  }
  return best
}

export function Board({ cards, flipped, round, picking = false, onPress }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => setBox({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    // iPhone Safari can change the page height (address bar, rotation) without the observer firing
    window.addEventListener('resize', measure)
    window.addEventListener('orientationchange', measure)
    window.visualViewport?.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
      window.removeEventListener('orientationchange', measure)
      window.visualViewport?.removeEventListener('resize', measure)
    }
  }, [])

  const gap = box.width < 520 ? 6 : 10
  const { cols, tile } = useMemo(() => bestGrid(cards.length, box.width, box.height, gap), [cards.length, box.width, box.height, gap])
  const width = Math.floor(Math.min(tile, 168))
  const rows = Math.ceil(cards.length / cols)
  // the measured size, capped by the board's size right now so a late measurement can never push tiles off the board
  const tileSize = `min(${width}px, calc((100cqw - ${(cols - 1) * gap}px) / ${cols}), calc((100cqh - ${(rows - 1) * gap}px) / ${rows} * ${TILE_RATIO}))`

  // deal-in: tiles start lying down and stand up one after another
  const [dealtRound, setDealtRound] = useState(-1)
  const dealing = useRef(false)
  useEffect(() => {
    if (width <= 0) return
    dealing.current = true
    const frame = requestAnimationFrame(() => setDealtRound(round))
    const ticks = cards.map((_, i) => setTimeout(() => i % 2 === 0 && play('deal', 0.9 + (i / cards.length) * 0.4), i * DEAL_STEP * 1000))
    const done = setTimeout(() => (dealing.current = false), cards.length * DEAL_STEP * 1000 + 300)
    return () => {
      cancelAnimationFrame(frame)
      ticks.forEach(clearTimeout)
      clearTimeout(done)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, width > 0])
  const dealt = dealtRound === round

  // when several tiles change in one update they move as a ripple
  const previous = useRef(flipped)
  const delays = useMemo(() => {
    const changed = cards.filter((id) => previous.current.has(id) !== flipped.has(id))
    previous.current = flipped
    return new Map(changed.length > 1 ? changed.map((id, i) => [id, i * RIPPLE_STEP] as const) : [])
  }, [cards, flipped])

  return (
    <div className="board" ref={ref} data-testid="board">
      {width > 0 && (
        <div className="board-grid" style={{ '--tile': tileSize, width: `calc(${cols} * var(--tile) + ${(cols - 1) * gap}px)`, gap } as CSSProperties} key={round}>
          {cards.map((id, i) => (
            <Tile
              key={id}
              id={id}
              down={flipped.has(id)}
              dealt={dealt}
              delay={dealing.current || !dealt ? i * DEAL_STEP : (delays.get(id) ?? 0)}
              picking={picking}
              onPress={onPress}
            />
          ))}
        </div>
      )}
    </div>
  )
}

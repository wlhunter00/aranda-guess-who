import { useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CARDS, deckFor, shuffle, type Generation } from '../../shared/cards'
import { Board } from '../components/Board'
import { TopBar } from '../components/TopBar'
import { MysteryCard } from '../components/MysteryCard'
import { GenerationPicker } from '../components/GenerationPicker'
import { GuessOverlay, ResultOverlay, RevealOverlay } from '../components/Overlays'
import { play } from '../sound'
import { useTheme } from '../theme'

interface Round {
  n: number
  board: string[]
  mine: string
  theirs: string
}

function deal(n: number, generation: Generation, wild: boolean): Round {
  const board = shuffle(deckFor(generation, wild))
  const pick = () => board[Math.floor(Math.random() * board.length)]
  return { n, board, mine: pick(), theirs: pick() }
}

/** Solo table: the full look and feel of the board without an opponent. */
export function Practice({ onHome }: { onHome?: () => void }) {
  const [deck, setDeck] = useState<{ generation: Generation; wild: boolean }>({ generation: 'blue', wild: false })
  const [round, setRound] = useState(() => deal(0, 'blue', false))
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const [revealing, setRevealing] = useState(true)
  const [picking, setPicking] = useState(false)
  const [guess, setGuess] = useState<string | null>(null)
  const [result, setResult] = useState<boolean | null>(null)
  useTheme(deck.generation)

  const redeal = useCallback(
    (next = deck) => {
      setDeck(next)
      setRound((r) => deal(r.n + 1, next.generation, next.wild))
      setFlipped(new Set())
      setPicking(false)
      setGuess(null)
      setResult(null)
      setRevealing(true)
    },
    [deck],
  )

  const press = useCallback(
    (id: string) => {
      if (picking) {
        if (!flipped.has(id)) {
          play('select')
          setGuess(id)
        }
        return
      }
      setFlipped((prev) => {
        const next = new Set(prev)
        if (next.delete(id)) play('unflip')
        else {
          next.add(id)
          play('flip')
        }
        return next
      })
    },
    [picking, flipped],
  )

  const up = round.board.length - flipped.size
  const hint = useMemo(() => (picking ? 'Tap the card you think it is.' : 'Tap a tile to flip it down. Tap again to stand it back up.'), [picking])

  return (
    <div className="screen game">
      <TopBar onHome={onHome}>
        <span className="pill">Practice table</span>
      </TopBar>
      <div className="game-body" inert={revealing || guess !== null || result !== null}>
      <Board cards={round.board} flipped={flipped} round={round.n} picking={picking} onPress={press} />
      <aside className="panel practice-panel">
        <div className="panel-secret">{!revealing && <motion.div layoutId="mystery-card" className="secret-slot"><MysteryCard id={round.mine} foil label="Your card" testId="mystery-card" /></motion.div>}</div>
        <div className="panel-main">
          <p className="panel-status">{hint}</p>
          <p className="panel-sub">{up} of {round.board.length} standing</p>
          <div className="panel-actions">
            <button
              className={`btn ${picking ? 'btn-ghost' : 'btn-primary'}`}
              onClick={() => {
                play('click')
                setPicking((p) => !p)
              }}
            >
              {picking ? 'Cancel guess' : 'Make a guess'}
            </button>
            <button
              className="btn"
              disabled={flipped.size === 0}
              onClick={() => {
                play('unflip')
                setFlipped(new Set())
              }}
            >
              Stand all up
            </button>
            <button className="btn" onClick={() => redeal()}>
              Deal again
            </button>
          </div>
          <GenerationPicker generation={deck.generation} wild={deck.wild} onChange={redeal} />
        </div>
      </aside>
      </div>
      <AnimatePresence>
        {revealing && <RevealOverlay key={`reveal-${round.n}`} id={round.mine} onDone={() => setRevealing(false)} />}
        {guess && result === null && (
          <GuessOverlay
            key="guess"
            id={guess}
            onCancel={() => setGuess(null)}
            onConfirm={() => {
              setResult(guess === round.theirs)
              setPicking(false)
            }}
          />
        )}
        {result !== null && (
          <ResultOverlay
            key="result"
            won={result}
            title={result ? 'You got it!' : 'Not this time'}
            detail={result ? `It was ${CARDS[round.theirs].name}.` : `You guessed ${CARDS[guess!].name}. It was ${CARDS[round.theirs].name}.`}
            revealId={round.theirs}
            revealLabel="The hidden card"
          >
            <div className="overlay-actions">
              <button className="btn btn-primary" onClick={() => redeal()}>
                Deal again
              </button>
            </div>
          </ResultOverlay>
        )}
      </AnimatePresence>
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { CARDS, GENERATION_LABEL } from '../../shared/cards'
import { MAX_QUESTION_LENGTH, otherSeat, type ClientMessage, type GameView, type LobbyView } from '../../shared/protocol'
import { Board } from '../components/Board'
import { TopBar } from '../components/TopBar'
import { MysteryCard } from '../components/MysteryCard'
import { GenerationPicker } from '../components/GenerationPicker'
import { GuessOverlay, ResultOverlay, RevealOverlay } from '../components/Overlays'
import { TimeUpBanner, TurnClock } from '../components/TurnTimer'
import { play } from '../sound'
import type { Link } from '../net'

interface Props {
  view: LobbyView
  game: GameView
  link: Link
  send: (msg: ClientMessage) => void
  onLeave: () => void
}

const swap = { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -8 }, transition: { duration: 0.18 } }

export function Game({ view, game, link, send, onLeave }: Props) {
  const me = view.you
  const them = otherSeat(me)
  const opponent = view.players[them]
  const theirName = opponent?.name ?? 'Your opponent'
  const themInline = opponent?.name ?? 'your opponent'
  const myTurn = game.turn === me
  const { step, result } = game

  // Flips are applied locally first and sent; the server copy is taken at the start of a round or a reconnect.
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(() => new Set(game.myFlipped))
  const [revealing, setRevealing] = useState(() => game.log.length === 0 && game.myFlipped.length === 0 && !result)
  const [picking, setPicking] = useState(false)
  const [guess, setGuess] = useState<string | null>(null)
  // Moves are not queued while the link is down, so the controls that send one wait for it.
  const online = link === 'open'
  const [question, setQuestion] = useState('')
  const [rematchAsked, setRematchAsked] = useState(false)

  const round = useRef(game.round)
  useEffect(() => {
    if (round.current === game.round) return
    round.current = game.round
    setFlipped(new Set(game.myFlipped))
    setRevealing(true)
    setPicking(false)
    setGuess(null)
    setQuestion('')
    setRematchAsked(false)
  }, [game.round, game.myFlipped])
  useEffect(() => {
    if (link === 'open') setFlipped(new Set(game.myFlipped))
    // only when the socket comes back
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [link])

  const canGuess = myTurn && step === 'ask' && !result
  useEffect(() => {
    if (!canGuess) {
      setPicking(false)
      setGuess(null)
    }
  }, [canGuess])

  // sounds for what the other player did
  const myMove = !result && ((myTurn && step === 'ask') || (!myTurn && step === 'answer'))
  const first = useRef(true)
  useEffect(() => {
    if (first.current) return
    if (myMove) play(myTurn ? 'turn' : 'question')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myMove])
  useEffect(() => {
    if (first.current) return
    if (game.answer !== null && myTurn) play(game.answer ? 'yes' : 'no')
  }, [game.answer, myTurn])
  useEffect(() => {
    first.current = false
  }, [])

  // The server's deadline, moved onto this device's clock.
  const endsAt = useMemo(() => (game.deadline === null ? null : Date.now() + game.deadline - view.now), [game.deadline, view.now])
  const timeouts = useRef(game.timeouts)
  const [timeUp, setTimeUp] = useState<{ id: string; mine: boolean } | null>(null)
  useEffect(() => {
    const ranOut = game.timeouts > timeouts.current
    timeouts.current = game.timeouts
    if (!ranOut) return
    // the turn has already passed, so the player it is not on now is the one who ran out
    setTimeUp({ id: `${game.round}-${game.timeouts}`, mine: !myTurn })
    if (!myTurn) play('timeup')
    const id = setTimeout(() => setTimeUp(null), 1900)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.timeouts])

  const press = useCallback(
    (id: string) => {
      if (picking) {
        if (!flipped.has(id)) {
          play('select')
          setGuess(id)
        }
        return
      }
      const down = !flipped.has(id)
      play(down ? 'flip' : 'unflip')
      setFlipped((prev) => {
        const next = new Set(prev)
        if (down) next.add(id)
        else next.delete(id)
        return next
      })
      send({ type: 'flip', cardId: id, down })
    },
    [picking, flipped, send],
  )

  const ask = () => {
    if (!online) return
    play('question')
    send({ type: 'ask', text: question.trim() || undefined })
    setQuestion('')
  }
  const asked = game.question?.text ? `“${game.question.text}”` : 'The question was asked out loud.'

  let body: React.ReactNode
  if (picking) {
    body = (
      <>
        <p className="panel-status">Tap the card you think it is.</p>
        <div className="panel-actions">
          <button className="btn btn-ghost" data-testid="guess-mode" aria-pressed onClick={() => setPicking(false)}>
            Cancel guess
          </button>
        </div>
      </>
    )
  } else if (myTurn && step === 'ask') {
    body = (
      <>
        <p className="panel-status">Ask {themInline} a yes or no question.</p>
        <form
          className="ask-row"
          onSubmit={(e) => {
            e.preventDefault()
            ask()
          }}
        >
          <input data-testid="question-input" value={question} maxLength={MAX_QUESTION_LENGTH} placeholder="Type it, or ask out loud" aria-label="Your question" enterKeyHint="send" autoComplete="off" onChange={(e) => setQuestion(e.target.value)} />
          <button className="btn btn-primary" data-testid="ask-question" disabled={!online}>
            Ask
          </button>
        </form>
        <div className="panel-actions">
          <button
            className="btn"
            data-testid="guess-mode"
            aria-pressed={false}
            onClick={() => {
              play('click')
              setPicking(true)
            }}
          >
            Make a guess
          </button>
        </div>
      </>
    )
  } else if (myTurn && step === 'answer') {
    body = (
      <>
        <p className="panel-status">Waiting for {themInline} to answer…</p>
        <p className="panel-sub">{asked}</p>
      </>
    )
  } else if (myTurn) {
    body = (
      <>
        <p className="panel-status">
          {theirName} says{' '}
          <motion.span className={`answer ${game.answer ? 'is-yes' : 'is-no'}`} data-testid="answer" data-answer={game.answer ? 'yes' : 'no'} initial={{ scale: 0.3 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 12 }}>
            {game.answer ? 'Yes' : 'No'}
          </motion.span>
        </p>
        <p className="panel-sub">{game.question?.text ? `${asked} ` : ''}Flip down everyone it rules out.</p>
        <div className="panel-actions">
          <button
            className="btn btn-primary"
            data-testid="end-turn"
            disabled={!online}
            onClick={() => {
              play('click')
              send({ type: 'endTurn' })
            }}
          >
            End my turn
          </button>
        </div>
      </>
    )
  } else if (step === 'ask') {
    body = <p className="panel-status">{theirName} is thinking of a question…</p>
  } else if (step === 'answer') {
    body = (
      <>
        <p className="panel-status">{game.question?.text ? asked : `${theirName} asked you out loud.`}</p>
        <p className="panel-sub">Answer for your mystery card.</p>
        <div className="panel-actions">
          <button className="btn btn-yes" data-testid="answer-yes" disabled={!online} onClick={() => send({ type: 'answer', yes: true })}>
            Yes
          </button>
          <button className="btn btn-no" data-testid="answer-no" disabled={!online} onClick={() => send({ type: 'answer', yes: false })}>
            No
          </button>
        </div>
      </>
    )
  } else {
    body = (
      <>
        <p className="panel-status">{theirName} is flipping tiles…</p>
        <p className="panel-sub">You answered {game.answer ? 'yes' : 'no'}.</p>
      </>
    )
  }

  const won = result?.winner === me
  const theirSecret = result?.secrets[them] ?? null
  const lastGuess = [...game.log].reverse().find((e) => e.kind === 'guess')
  let detail = ''
  if (result && theirSecret) {
    const secretName = CARDS[theirSecret].name
    if (result.reason === 'forfeit') detail = won ? `${theirName} left the game.` : 'You left the game.'
    else if (result.reason === 'correct_guess') detail = won ? `It was ${secretName}!` : `${theirName} guessed your card.`
    else detail = won ? `${theirName} guessed ${lastGuess?.kind === 'guess' ? CARDS[lastGuess.cardId].name : 'wrong'}, and that was wrong.` : `You guessed ${lastGuess?.kind === 'guess' ? CARDS[lastGuess.cardId].name : 'wrong'}. It was ${secretName}.`
  }
  const stateKey = picking ? 'pick' : `${game.turn}-${step}`
  const blocked = revealing || guess !== null || result !== null

  return (
    <div className="screen game">
      <TopBar onHome={onLeave}>
        <span className={`pill turn-pill${myTurn ? ' is-you' : ''}${endsAt !== null ? ' has-clock' : ''}`} data-testid="turn-indicator" data-turn={myTurn ? 'you' : 'opponent'} data-step={step}>
          <span className="turn-label">{myTurn ? 'Your turn' : `${theirName}'s turn`}</span>
          {endsAt !== null && <TurnClock endsAt={endsAt} total={view.settings.turnSeconds} mine={!revealing && (myTurn ? step !== 'answer' : step === 'answer')} />}
        </span>
        {link === 'reconnecting' ? <span className="pill status-pill">Reconnecting…</span> : opponent && !opponent.connected && <span className="pill status-pill">{theirName} is away</span>}
      </TopBar>
      <div className="game-body" inert={blocked}>
        <Board cards={game.cards} flipped={flipped} round={game.round} picking={picking} onPress={press} />
        <aside className="panel match-panel">
          <div className="panel-secret">
            {!revealing && (
              <motion.div layoutId="mystery-card" className="secret-slot">
                <MysteryCard id={game.mySecret} foil label="Your card" testId="mystery-card" />
              </motion.div>
            )}
          </div>
          <div className="panel-main">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={stateKey} className="panel-state" {...swap}>
                {body}
              </motion.div>
            </AnimatePresence>
            <p className="panel-sub panel-count">
              You: {game.cards.length - flipped.size} standing · {theirName}: <span data-testid="opponent-standing">{game.cards.length - (opponent?.flippedCount ?? 0)}</span>
            </p>
          </div>
        </aside>
      </div>
      <AnimatePresence>{timeUp && !result && <TimeUpBanner key={timeUp.id} mine={timeUp.mine} name={theirName} />}</AnimatePresence>
      <AnimatePresence>
        {revealing && !result && <RevealOverlay key={`reveal-${game.round}`} id={game.mySecret} onDone={() => setRevealing(false)} />}
        {guess && !result && (
          <GuessOverlay
            key="guess"
            id={guess}
            onCancel={() => setGuess(null)}
            onConfirm={() => {
              if (!online) return
              send({ type: 'guess', cardId: guess })
              setPicking(false)
            }}
          />
        )}
        {result && (
          <ResultOverlay key="result" won={won} title={won ? 'You win!' : 'You lose'} detail={detail} revealId={theirSecret} revealLabel={`${theirName}'s card`}>
            {me === 'host' ? (
              <GenerationPicker generation={view.settings.generation} wild={view.settings.wildCards} disabled={!online} onChange={(next) => send({ type: 'configure', settings: { generation: next.generation, wildCards: next.wild } })} />
            ) : (
              <p className="overlay-next">
                Next game: {GENERATION_LABEL[view.settings.generation]}
                {view.settings.wildCards ? ' with wild cards' : ''}
              </p>
            )}
            <div className="overlay-actions">
              <button className="btn btn-ghost" onClick={onLeave}>
                Leave
              </button>
              <button
                className="btn btn-primary"
                data-testid="rematch"
                disabled={rematchAsked || !opponent || !online}
                onClick={() => {
                  play('click')
                  setRematchAsked(true)
                  send({ type: 'rematch' })
                }}
              >
                {!opponent ? `${theirName} left` : rematchAsked ? `Waiting for ${theirName}…` : opponent.wantsRematch ? `${theirName} wants a rematch!` : 'Rematch'}
              </button>
            </div>
          </ResultOverlay>
        )}
      </AnimatePresence>
    </div>
  )
}

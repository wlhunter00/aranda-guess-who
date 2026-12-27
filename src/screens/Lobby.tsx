import { useState } from 'react'
import { motion } from 'motion/react'
import { otherSeat, type ClientMessage, type LobbyView, type Seat } from '../../shared/protocol'
import { TopBar } from '../components/TopBar'
import { GenerationPicker } from '../components/GenerationPicker'
import { TimerPicker } from '../components/TurnTimer'
import { play } from '../sound'
import type { Link } from '../net'

interface Props {
  view: LobbyView
  link: Link
  send: (msg: ClientMessage) => void
  onLeave: () => void
}

export function Lobby({ view, link, send, onLeave }: Props) {
  const [copied, setCopied] = useState(false)
  const host = view.you === 'host'
  const opponent = view.players[otherSeat(view.you)]
  const url = `${location.origin}${location.pathname}?lobby=${view.code}`

  const share = async () => {
    play('click')
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Aranda Guess Who', url })
      else {
        await navigator.clipboard.writeText(url)
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      }
    } catch {
      // sharing was dismissed or the clipboard is blocked: the link stays on screen
    }
  }

  const seat = (s: Seat) => {
    const p = view.players[s]
    return (
      <motion.li key={s} className={`seat${p ? '' : ' is-empty'}`} data-testid={`seat-${s}`} layout>
        <span className="seat-name">{p ? p.name : 'Waiting for a player…'}</span>
        <span className="seat-tag">{s === view.you ? 'You' : p && !p.connected ? 'Away' : s === 'host' ? 'Host' : ''}</span>
      </motion.li>
    )
  }

  return (
    <div className="screen lobby">
      <TopBar onHome={onLeave}>{link === 'reconnecting' && <span className="pill status-pill">Reconnecting…</span>}</TopBar>
      <motion.div className="card-panel" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 22 }}>
        <p className="eyebrow">Lobby code</p>
        <p className="lobby-code" data-testid="lobby-code">
          {view.code}
        </p>
        <div className="share-row">
          <a className="lobby-link" data-testid="lobby-link" href={url} onClick={(e) => e.preventDefault()}>
            {url.replace(/^https?:\/\//, '')}
          </a>
          <button className="btn" onClick={share} data-testid="copy-link">
            {copied ? 'Copied!' : 'Share link'}
          </button>
        </div>
        <ul className="seats">
          {seat('host')}
          {seat('guest')}
        </ul>
        <p className="eyebrow">{host ? 'Pick the deck' : 'Deck (the host picks)'}</p>
        <GenerationPicker
          generation={view.settings.generation}
          wild={view.settings.wildCards}
          disabled={!host || link !== 'open'}
          onChange={(next) => send({ type: 'configure', settings: { generation: next.generation, wildCards: next.wild } })}
        />
        <p className="eyebrow">{host ? 'Turn timer' : 'Turn timer (the host picks)'}</p>
        <TimerPicker seconds={view.settings.turnSeconds} disabled={!host || link !== 'open'} onChange={(turnSeconds) => send({ type: 'configure', settings: { turnSeconds } })} />
        {host ? (
          <button
            className="btn btn-primary btn-big"
            data-testid="start-game"
            disabled={!opponent?.connected || link !== 'open'}
            onClick={() => {
              play('click')
              send({ type: 'start' })
            }}
          >
            {!opponent ? 'Waiting for player 2' : opponent.connected ? 'Start the game' : `${opponent.name} is away`}
          </button>
        ) : (
          <p className="center-note">Waiting for {view.players.host?.name ?? 'the host'} to start…</p>
        )}
      </motion.div>
    </div>
  )
}

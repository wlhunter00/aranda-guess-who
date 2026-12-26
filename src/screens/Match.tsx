import type { ErrorCode } from '../../shared/protocol'
import { TopBar } from '../components/TopBar'
import { useLobby, type Session } from '../net'
import { useTheme } from '../theme'
import { Lobby } from './Lobby'
import { Game } from './Game'

interface Props {
  session: Session
  onHome: () => void
  onRefused: (code: ErrorCode | 'closed', message: string) => void
}

/** One lobby from waiting room to rematch; the server snapshot decides which screen shows. */
export function Match({ session, onHome, onRefused }: Props) {
  const { view, link, send } = useLobby(session, onRefused)
  useTheme(view?.settings.generation ?? 'blue')

  const leave = () => {
    if (view?.phase === 'playing' && !window.confirm('Leave the game? Your opponent wins.')) return
    send({ type: 'leave' })
    onHome()
  }

  if (!view) {
    return (
      <div className="screen game">
        <TopBar onHome={onHome} />
        <p className="center-note" data-testid="connecting">
          {session.create ? 'Setting up your lobby…' : `Joining ${session.code}…`}
        </p>
      </div>
    )
  }
  if (view.phase === 'lobby' || !view.game) return <Lobby view={view} link={link} send={send} onLeave={leave} />
  return <Game view={view} game={view.game} link={link} send={send} onLeave={leave} />
}

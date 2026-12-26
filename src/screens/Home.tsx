import { useState } from 'react'
import { motion } from 'motion/react'
import { CODE_LENGTH, MAX_NAME_LENGTH, isValidCode, normalizeCode } from '../../shared/protocol'
import { Logo } from '../components/Logo'
import { MusicButton, MuteButton } from '../components/TopBar'
import { play } from '../sound'
import { useTheme } from '../theme'

interface Props {
  name: string
  onName: (name: string) => void
  error?: string
  onCreate: () => void
  onJoin: (code: string) => void
  onPractice: () => void
}

const rise = (delay: number) => ({ initial: { y: 24, opacity: 0 }, animate: { y: 0, opacity: 1 }, transition: { type: 'spring' as const, stiffness: 240, damping: 22, delay } })

export function Home({ name, onName, error, onCreate, onJoin, onPractice }: Props) {
  const [code, setCode] = useState('')
  useTheme('blue')
  return (
    <div className="screen home">
      <div className="home-mute">
        <MusicButton />
        <MuteButton />
      </div>
      <motion.div className="home-logo" initial={{ scale: 0.7, opacity: 0, rotate: -4 }} animate={{ scale: 1, opacity: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 13 }}>
        <Logo />
      </motion.div>
      <motion.div className="card-panel" {...rise(0.12)}>
        <label className="field">
          <span>Your name</span>
          <input data-testid="name-input" value={name} maxLength={MAX_NAME_LENGTH} placeholder="Player" autoComplete="given-name" enterKeyHint="done" onChange={(e) => onName(e.target.value)} />
        </label>
        <button
          className="btn btn-primary btn-big"
          data-testid="create-lobby"
          onClick={() => {
            play('click')
            onCreate()
          }}
        >
          Create a lobby
        </button>
        <div className="divider">or join one</div>
        <form
          className="join-row"
          onSubmit={(e) => {
            e.preventDefault()
            if (!isValidCode(code)) return
            play('click')
            onJoin(code)
          }}
        >
          <input
            className="code-input"
            data-testid="join-code-input"
            value={code}
            placeholder="CODE"
            aria-label="Lobby code"
            maxLength={CODE_LENGTH}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(e) => setCode(normalizeCode(e.target.value).slice(0, CODE_LENGTH))}
          />
          <button className="btn" data-testid="join-lobby" disabled={!isValidCode(code)}>
            Join
          </button>
        </form>
        {error && (
          <p className="form-error" role="alert" data-testid="home-error">
            {error}
          </p>
        )}
      </motion.div>
      <motion.button className="link-btn" data-testid="practice" onClick={onPractice} {...rise(0.22)}>
        Try the board on your own
      </motion.button>
    </div>
  )
}

import { Logo } from './Logo'
import { play, setMusic, setMuted, useMusic, useMuted } from '../sound'

export function MuteButton() {
  const muted = useMuted()
  return (
    <button
      className="icon-btn"
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      aria-pressed={muted}
      onClick={() => {
        setMuted(!muted)
        if (muted) play('click')
      }}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z" fill="currentColor" />
        {muted ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11" />}
      </svg>
    </button>
  )
}

export function MusicButton() {
  const on = useMusic()
  return (
    <button className={`icon-btn${on ? ' is-on' : ''}`} data-testid="music-toggle" aria-label={on ? 'Turn music off' : 'Turn music on'} aria-pressed={on} onClick={() => setMusic(!on)}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M9 17.5V6l10-2v11.5" />
        <circle cx="6.5" cy="17.5" r="2.5" fill="currentColor" />
        <circle cx="16.5" cy="15.5" r="2.5" fill="currentColor" />
      </svg>
    </button>
  )
}

export function TopBar({ onHome, children }: { onHome?: () => void; children?: React.ReactNode }) {
  return (
    <header className="topbar">
      <button className="topbar-logo" onClick={onHome} aria-label="Home" disabled={!onHome}>
        <Logo compact />
      </button>
      <div className="topbar-mid">{children}</div>
      <MusicButton />
      <MuteButton />
    </header>
  )
}

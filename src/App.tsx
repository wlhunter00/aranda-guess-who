import { useCallback, useEffect, useState } from 'react'
import { isValidCode, normalizeCode, randomCode } from '../shared/protocol'
import { Practice } from './screens/Practice'
import { Home } from './screens/Home'
import { Match } from './screens/Match'
import { preloadSounds } from './sound'
import type { Session } from './net'

const NAME_KEY = 'agw:name'
function storedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

function codeFromUrl(): string | null {
  const code = normalizeCode(new URLSearchParams(location.search).get('lobby') ?? '')
  return isValidCode(code) ? code : null
}

function setUrl(code: string | null) {
  history.replaceState(null, '', code ? `?lobby=${code}` : location.pathname)
}

type Route = { at: 'home'; error?: string } | { at: 'practice' } | { at: 'match'; session: Session }

export function App() {
  useEffect(preloadSounds, [])
  const [name, setName] = useState(storedName)
  const [route, setRoute] = useState<Route>(() => {
    const code = codeFromUrl()
    return code ? { at: 'match', session: { code, create: false, name: storedName() || 'Player' } } : { at: 'home' }
  })

  const enter = useCallback(
    (code: string | null) => {
      const clean = name.trim()
      try {
        localStorage.setItem(NAME_KEY, clean)
      } catch {
        // ignore
      }
      const session = { code: code ?? randomCode(), create: code === null, name: clean || 'Player' }
      setUrl(session.code)
      setRoute({ at: 'match', session })
    },
    [name],
  )

  const home = useCallback((error?: string) => {
    setUrl(null)
    setRoute({ at: 'home', error })
  }, [])

  if (route.at === 'practice') return <Practice onHome={() => home()} />
  if (route.at === 'match') {
    const { session } = route
    return (
      <Match
        key={session.code}
        session={session}
        onHome={() => home()}
        onRefused={(code, message) => {
          if (code === 'lobby_exists' && session.create) {
            const next = { ...session, code: randomCode() }
            setUrl(next.code)
            setRoute({ at: 'match', session: next })
          } else home(code === 'lobby_not_found' ? `No lobby with the code ${session.code}.` : code === 'lobby_full' ? `Lobby ${session.code} already has two players.` : message)
        }}
      />
    )
  }
  return <Home name={name} onName={setName} error={route.error} onCreate={() => enter(null)} onJoin={enter} onPractice={() => setRoute({ at: 'practice' })} />
}

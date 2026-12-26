import { useCallback, useEffect, useRef, useState } from 'react'
import PartySocket from 'partysocket'
import { PARTY, PROTOCOL_VERSION, isFinalClose, type ClientMessage, type ErrorCode, type LobbyView, type ServerMessage } from '../shared/protocol'
import { lobbyHost } from './lobbyHost'
import { onForeground } from './foreground'

export interface Session {
  code: string
  create: boolean
  name: string
}

/** `crypto.randomUUID` only exists on https and localhost; a phone on the home network gets plain http. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Per tab, so two tabs of one browser are two players; survives a reload. */
function playerId(): string {
  const KEY = 'agw:playerId'
  try {
    let id = sessionStorage.getItem(KEY)
    if (!id) {
      id = newId()
      sessionStorage.setItem(KEY, id)
    }
    return id
  } catch {
    return newId()
  }
}

const LEAVE = JSON.stringify({ type: 'leave' } satisfies ClientMessage)

/** Leaves still waiting for their link, by lobby code; coming back to that lobby cancels the leave. */
const pendingLeaves = new Map<string, () => void>()

export type Link = 'connecting' | 'open' | 'reconnecting'

/** One socket for the lobby; the server pushes a full snapshot after every change. */
export function useLobby(session: Session, onRefused: (code: ErrorCode | 'closed', message: string) => void) {
  const [view, setView] = useState<LobbyView | null>(null)
  const [link, setLink] = useState<Link>('connecting')
  const socket = useRef<PartySocket | null>(null)
  const leaving = useRef(false)
  const refused = useRef(onRefused)
  refused.current = onRefused

  useEffect(() => {
    pendingLeaves.get(session.code)?.()
    const query: Record<string, string> = { playerId: playerId(), name: session.name, v: String(PROTOCOL_VERSION) }
    if (session.create) query.create = '1'
    const ws = new PartySocket({ host: lobbyHost, party: PARTY, room: session.code, query })
    socket.current = ws
    leaving.current = false
    let left = false
    const refuse = (code: ErrorCode | 'closed', message: string) => {
      if (left) return
      left = true
      ws.close()
      refused.current(code, message)
    }
    ws.addEventListener('open', () => setLink('open'))
    ws.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data as string) as ServerMessage
      if (msg.type === 'state') setView(msg.state)
      else if (msg.fatal) refuse(msg.code, msg.message)
    })
    ws.addEventListener('close', (e) => {
      if (left) return
      if (isFinalClose(e.code)) refuse('closed', 'The connection was closed.')
      else setLink('reconnecting')
    })
    // Back from the background with the link down: drop a stalled attempt and reset the retry backoff.
    // A retry already waiting on its timer (10s at most) still runs on that timer.
    const stopForeground = onForeground(() => {
      if (!left && ws.readyState !== WebSocket.OPEN) ws.reconnect()
    })
    return () => {
      stopForeground()
      left = true
      if (!leaving.current || ws.readyState === WebSocket.OPEN) return ws.close()
      // Leaving while the link is down: hold the socket until it is back so the server hears it.
      const stop = () => {
        clearTimeout(giveUp)
        ws.close()
        pendingLeaves.delete(session.code)
      }
      const giveUp = setTimeout(stop, 20_000)
      pendingLeaves.set(session.code, stop)
      ws.addEventListener('open', () => {
        ws.send(LEAVE)
        stop()
      })
    }
  }, [session.code, session.create, session.name])

  const send = useCallback((msg: ClientMessage) => {
    const ws = socket.current
    // Nothing is queued while the link is down: a move sent late could land after the table has changed.
    const open = ws?.readyState === WebSocket.OPEN
    if (msg.type === 'leave') leaving.current = true
    if (open) ws.send(JSON.stringify(msg))
  }, [])
  return { view, link, send }
}

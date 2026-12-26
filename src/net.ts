import { useCallback, useEffect, useRef, useState } from 'react'
import PartySocket from 'partysocket'
import { PARTY, isFinalClose, type ClientMessage, type ErrorCode, type LobbyView, type ServerMessage } from '../shared/protocol'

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
    const query: Record<string, string> = { playerId: playerId(), name: session.name }
    if (session.create) query.create = '1'
    const ws = new PartySocket({ host: location.host, party: PARTY, room: session.code, query })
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
    return () => {
      left = true
      if (!leaving.current || ws.readyState === WebSocket.OPEN) return ws.close()
      // Leaving while the link is down: hold the socket until it is back so the server hears it.
      const giveUp = setTimeout(() => ws.close(), 20_000)
      ws.addEventListener('open', () => {
        clearTimeout(giveUp)
        ws.send(LEAVE)
        ws.close()
      })
    }
  }, [session.code, session.create, session.name])

  const send = useCallback((msg: ClientMessage) => {
    const ws = socket.current
    if (msg.type !== 'leave') return ws?.send(JSON.stringify(msg))
    leaving.current = true
    if (ws?.readyState === WebSocket.OPEN) ws.send(LEAVE)
  }, [])
  return { view, link, send }
}

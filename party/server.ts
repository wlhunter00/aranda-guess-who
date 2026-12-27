import { Server, routePartykitRequest, type Connection, type ConnectionContext } from 'partyserver'
import {
  CLOSE_BAD_REQUEST,
  CLOSE_LEFT,
  CLOSE_LOBBY_EXISTS,
  CLOSE_LOBBY_FULL,
  CLOSE_LOBBY_NOT_FOUND,
  CLOSE_REPLACED,
  CLOSE_UPDATE_REQUIRED,
  MAX_PLAYER_ID_LENGTH,
  MIN_PLAYER_ID_LENGTH,
  isSupportedClient,
  isValidCode,
  type ClientMessage,
  type ErrorCode,
  type Seat,
  type ServerMessage,
} from '../shared/protocol'
import { RuleError, createLobby, expire, join, pauseClock, reduce, resumeClock, seatOf, setConnected, viewFor, type LobbyState } from './game'

interface Env {
  /** Absent when the worker is deployed as the lobby server only (the client is on Vercel). */
  ASSETS?: { fetch(request: Request): Promise<Response> }
  Lobby: DurableObjectNamespace
}

/** Sockets carry the player id; the seat is looked up, since seats can move. */
type PlayerConnection = Connection<{ playerId: string }>

const STATE_KEY = 'lobby'
const IDLE_KEY = 'idleAt'
/** The turn passes this long after the clock shows zero, so a move made at the buzzer still counts. */
const TIMEOUT_SLACK_MS = 400
/** An untouched lobby is deleted after this long. */
const IDLE_MS = 24 * 60 * 60 * 1000
const MAX_MESSAGE_BYTES = 2048

const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32

/** One room per lobby code. Owns the game state; clients only ever get `viewFor` their seat. */
export class Lobby extends Server<Env> {
  static options = { hibernate: true }

  private lobby: LobbyState | null = null

  async onStart() {
    this.lobby = (await this.ctx.storage.get<LobbyState>(STATE_KEY)) ?? null
  }

  async onConnect(conn: PlayerConnection, ctx: ConnectionContext) {
    const params = new URL(ctx.request.url).searchParams
    const playerId = params.get('playerId') ?? ''
    const wantsCreate = params.get('create') === '1'

    if (!isSupportedClient(params.get('v'))) {
      return this.refuse(conn, 'update_required', 'This version of the game is out of date. Reload or update to keep playing.', CLOSE_UPDATE_REQUIRED)
    }
    if (!isValidCode(this.name)) return this.refuse(conn, 'bad_request', 'That is not a lobby code.', CLOSE_BAD_REQUEST)
    if (playerId.length < MIN_PLAYER_ID_LENGTH || playerId.length > MAX_PLAYER_ID_LENGTH) {
      return this.refuse(conn, 'bad_request', 'Missing playerId.', CLOSE_BAD_REQUEST)
    }

    let lobby = this.lobby
    const seated = lobby ? seatOf(lobby, playerId) : null
    if (!lobby) {
      if (!wantsCreate) return this.refuse(conn, 'lobby_not_found', 'No lobby with that code.', CLOSE_LOBBY_NOT_FOUND)
      lobby = createLobby(this.name)
    } else if (wantsCreate && !seated) {
      return this.refuse(conn, 'lobby_exists', 'That code is already in use.', CLOSE_LOBBY_EXISTS)
    }

    const next = structuredClone(lobby)
    try {
      join(next, playerId, params.get('name'))
    } catch (err) {
      if (err instanceof RuleError) return this.refuse(conn, err.code, err.message, CLOSE_LOBBY_FULL)
      throw err
    }

    // A second tab or a fast reconnect replaces the older socket for the seat.
    for (const other of this.getConnections<{ playerId: string }>()) {
      if (other.id !== conn.id && other.state?.playerId === playerId) {
        this.refuse(other, 'replaced', 'Connected from somewhere else.', CLOSE_REPLACED)
      }
    }
    conn.setState({ playerId })
    resumeClock(next, Date.now())
    await this.commit(next)
  }

  async onMessage(conn: PlayerConnection, raw: string | ArrayBuffer | ArrayBufferView) {
    const seat = this.seatOfConnection(conn)
    // A socket that was refused or replaced gets nothing more.
    if (!this.lobby || !seat) return conn.close(CLOSE_BAD_REQUEST, 'Not seated in this lobby.')
    let msg: ClientMessage
    try {
      if (typeof raw !== 'string' || raw.length > MAX_MESSAGE_BYTES) throw new Error('bad frame')
      msg = JSON.parse(raw)
    } catch {
      return this.sendError(conn, 'bad_request', 'Messages must be small JSON text.')
    }

    let next: LobbyState
    try {
      // A move that arrives after its step ran out, but before the alarm did, is too late.
      const current = structuredClone(this.lobby)
      const now = Date.now()
      if (expire(current, now, TIMEOUT_SLACK_MS)) await this.commit(current)
      next = reduce(current, seat, msg, secureRandom, now)
    } catch (err) {
      if (err instanceof RuleError) return this.sendError(conn, err.code, err.message)
      throw err
    }

    if (msg.type === 'leave') {
      conn.setState(null)
      conn.close(CLOSE_LEFT, 'Left the lobby.')
    }
    await this.commit(next)
  }

  async onClose(conn: PlayerConnection) {
    const seat = this.seatOfConnection(conn)
    if (!this.lobby || !seat) return
    const playerId = conn.state!.playerId
    const stillHere = [...this.getConnections<{ playerId: string }>()].some(
      (other) => other.id !== conn.id && other.state?.playerId === playerId,
    )
    if (stillHere || !this.lobby.players[seat]?.connected) return
    const next = structuredClone(this.lobby)
    setConnected(next, seat, false)
    // nobody left at the table: the clock stops now, so time away is not taken off the step
    if (![...this.getConnections()].some((other) => other.id !== conn.id)) pauseClock(next)
    await this.commit(next)
  }

  onError(conn: PlayerConnection) {
    return this.onClose(conn)
  }

  /** One alarm serves both the turn timer and the cleanup of an untouched lobby. */
  async onAlarm() {
    const now = Date.now()
    const idleAt = (await this.ctx.storage.get<number>(IDLE_KEY)) ?? 0
    const connected = [...this.getConnections()].length > 0
    if (now >= idleAt && !connected) {
      this.lobby = null
      await this.ctx.storage.deleteAll()
      return
    }
    if (!this.lobby) return
    const next = structuredClone(this.lobby)
    // With nobody at the table the clock stops, and starts again when a player is back.
    const changed = connected ? expire(next, now, TIMEOUT_SLACK_MS) : pauseClock(next)
    if (changed || now >= idleAt) await this.commit(next)
    else await this.schedule(next, idleAt)
  }

  private async schedule(lobby: LobbyState, idleAt: number) {
    const game = lobby.game
    const timed = lobby.phase === 'playing' && game?.deadline != null && game.step !== 'answer'
    await this.ctx.storage.setAlarm(timed ? Math.min(idleAt, game!.deadline! + TIMEOUT_SLACK_MS) : idleAt)
  }

  private seatOfConnection(conn: PlayerConnection, lobby = this.lobby): Seat | null {
    const playerId = conn.state?.playerId
    return lobby && playerId ? seatOf(lobby, playerId) : null
  }

  /** Persists the new state, then sends every socket the view for its own seat. */
  private async commit(next: LobbyState) {
    const empty = !next.players.host && !next.players.guest
    this.lobby = empty ? null : next
    if (empty) {
      await this.ctx.storage.deleteAll()
      return
    }
    const now = Date.now()
    await this.ctx.storage.put({ [STATE_KEY]: next, [IDLE_KEY]: now + IDLE_MS })
    await this.schedule(next, now + IDLE_MS)
    for (const conn of this.getConnections<{ playerId: string }>()) {
      const seat = this.seatOfConnection(conn, next)
      if (seat) this.send(conn, { type: 'state', state: viewFor(next, seat, now) })
    }
  }

  private send(conn: Connection, msg: ServerMessage) {
    conn.send(JSON.stringify(msg))
  }

  private sendError(conn: Connection, code: ErrorCode, message: string) {
    this.send(conn, { type: 'error', code, message })
  }

  /**
   * Ends a socket for good. The fatal error tells the client to close; the
   * server-side close is best effort, because under hibernation a close issued
   * while a socket is being accepted does not reach the client.
   */
  private refuse(conn: PlayerConnection, code: ErrorCode, message: string, closeCode: number) {
    conn.setState(null)
    this.send(conn, { type: 'error', code, message, fatal: true })
    try {
      conn.close(closeCode, message)
    } catch {
      // already closing
    }
  }
}

export default {
  async fetch(request: Request, env: Env) {
    return (
      (await routePartykitRequest(request, env as never)) ??
      (await env.ASSETS?.fetch(request)) ??
      new Response('Aranda Guess Who lobby server', { status: 404 })
    )
  },
}

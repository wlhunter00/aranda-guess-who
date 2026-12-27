// Wire contract between the lobby server (party/) and the client.
// Types and tiny pure helpers only: safe to import from either side.

import type { Generation } from './cards'

/** Card ids are the ids in cards/cards.json, e.g. "grey:rachel" or "wild:will". */
export type CardId = string

export type Seat = 'host' | 'guest'
export const otherSeat = (seat: Seat): Seat => (seat === 'host' ? 'guest' : 'host')

export type Phase = 'lobby' | 'playing' | 'finished'

/**
 * A turn: `ask` (the turn player asks or makes a final guess), `answer` (the
 * opponent answers yes or no), `review` (the turn player flips tiles, then
 * ends the turn).
 */
export type TurnStep = 'ask' | 'answer' | 'review'

export interface LobbySettings {
  generation: Generation
  /** Adds Will and Lenox to the board (26 cards instead of 24). */
  wildCards: boolean
  /** Seconds each step of a turn may take; 0 turns the timer off. One of TURN_TIMER_OPTIONS. */
  turnSeconds: number
}

export interface PlayerView {
  name: string
  connected: boolean
  /** How many tiles this player has flipped down. Which ones stays private. */
  flippedCount: number
  wantsRematch: boolean
}

export interface Question {
  by: Seat
  /** Empty when the question was asked out loud. */
  text: string
}

export type LogEntry =
  | { kind: 'question'; by: Seat; text: string; answer: boolean }
  | { kind: 'guess'; by: Seat; cardId: CardId; correct: boolean }

export type EndReason = 'correct_guess' | 'wrong_guess' | 'forfeit'

export interface GameResult {
  winner: Seat
  reason: EndReason
  /** Both mystery cards, revealed only once the game is over. */
  secrets: Record<Seat, CardId>
}

export interface GameView {
  /** 1 for the first game in a lobby, +1 per rematch. */
  round: number
  /** Board card ids in display order, the same for both players. */
  cards: CardId[]
  turn: Seat
  step: TurnStep
  /** The question waiting for an answer or just answered; null in `ask`. */
  question: Question | null
  /** Answer to `question`; null until answered. */
  answer: boolean | null
  /** Your own mystery card. The opponent's is never sent before the result. */
  mySecret: CardId
  /** Tiles you have flipped down. */
  myFlipped: CardId[]
  log: LogEntry[]
  result: GameResult | null
  /**
   * When the current step runs out, in ms on the server clock (compare with `LobbyView.now`); null
   * with the timer off or stopped. Out of time in `ask` the turn passes with no question, in
   * `review` the turn ends. In `answer` nothing is forced: only the opponent knows the answer.
   */
  deadline: number | null
  /** How many turns in this game were passed on by the clock. */
  timeouts: number
}

/** Full snapshot for one player, sent after every change. */
export interface LobbyView {
  code: string
  phase: Phase
  settings: LobbySettings
  you: Seat
  /** Server clock (ms) when this snapshot was made. */
  now: number
  players: Record<Seat, PlayerView | null>
  /** null while in the `lobby` phase. */
  game: GameView | null
}

export type ErrorCode =
  | 'lobby_not_found'
  | 'lobby_exists'
  | 'lobby_full'
  | 'replaced'
  | 'bad_request'
  | 'not_host'
  | 'not_your_turn'
  | 'wrong_phase'
  | 'wrong_step'
  | 'need_two_players'
  | 'unknown_card'
  | 'update_required'

export type ClientMessage =
  /** Host, lobby or finished phase: change the next game's board. */
  | { type: 'configure'; settings: Partial<LobbySettings> }
  /** Host, lobby phase, both seats filled: deal and begin. */
  | { type: 'start' }
  /** Turn player, `ask` step. `text` is optional (max MAX_QUESTION_LENGTH). */
  | { type: 'ask'; text?: string }
  /** Opponent of the turn player, `answer` step. */
  | { type: 'answer'; yes: boolean }
  /** Either player, any time while playing: flip one of your own tiles. */
  | { type: 'flip'; cardId: CardId; down: boolean }
  /** Turn player, `review` step: pass the turn. */
  | { type: 'endTurn' }
  /** Turn player, `ask` step: final guess. Right wins, wrong loses. */
  | { type: 'guess'; cardId: CardId }
  /** Finished phase: a new game is dealt once both players have asked. */
  | { type: 'rematch' }
  /** Give up the seat. While playing this forfeits the game. */
  | { type: 'leave' }

export type ServerMessage =
  | { type: 'state'; state: LobbyView }
  /**
   * `fatal`: the server is done with this socket (bad code, lobby full, seat
   * taken over by a newer socket). Close it and do not reconnect.
   */
  | { type: 'error'; code: ErrorCode; message: string; fatal?: boolean }

// --- Connecting -----------------------------------------------------------
//
// One socket per player, no HTTP calls:
//   {ws origin}/parties/lobby/{code}?playerId=...&name=...&v=...[&create=1]
//   partysocket: { party: PARTY, room: code, query: { playerId, name, create? } }
//
// Create: pick `randomCode()` and connect with `create=1`. If that code is
//   taken the server answers `lobby_exists` and closes: pick another code.
// Join: connect without `create`. An unknown code answers `lobby_not_found`.
//
// `playerId` is a random id the client makes once and keeps (localStorage). It
// is the reconnect key and is never sent to the other player. The first
// player in a lobby is the host, the second the guest. Reconnecting with the
// same playerId takes the same seat back (`create=1` is ignored for a player
// who is already seated, so a creator's socket can reconnect unchanged).
//
// A refusal arrives as one `error` message with `fatal: true`. The client
// must then close the socket itself and stop auto-reconnect: the server also
// tries to close with one of the codes below, but that close is not
// guaranteed to arrive.

export const PARTY = 'lobby'
export const lobbySocketPath = (code: string) => `/parties/${PARTY}/${code}`

/** Close codes the server uses when it refuses or replaces a socket. */
export const CLOSE_LOBBY_NOT_FOUND = 4004
export const CLOSE_LOBBY_FULL = 4003
export const CLOSE_BAD_REQUEST = 4000
export const CLOSE_REPLACED = 4001
export const CLOSE_LEFT = 4002
export const CLOSE_LOBBY_EXISTS = 4009
export const CLOSE_UPDATE_REQUIRED = 4010

/**
 * Sent by the client as `v`. Raise it with any change an older client cannot play with, and raise
 * MIN_CLIENT_VERSION once the server stops accepting those clients (an open tab or an installed
 * app can be older than the server). A client that sends no `v` predates the check.
 */
// 2: the turn timer. A version 1 client shows no clock and cannot change the setting.
export const PROTOCOL_VERSION = 2
export const MIN_CLIENT_VERSION = 2
export function isSupportedClient(v: string | null): boolean {
  if (v === null) return true
  const n = Number(v)
  return Number.isInteger(n) && n >= MIN_CLIENT_VERSION
}
/** True for closes the client should not reconnect after. */
export const isFinalClose = (code: number) => code >= 4000 && code < 4100

export const CODE_LENGTH = 4
/** No I, L, O or U: easy to read aloud and no accidental words. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTVWXYZ'
export const MAX_NAME_LENGTH = 20
export const MAX_QUESTION_LENGTH = 200
export const MIN_PLAYER_ID_LENGTH = 8
export const MAX_PLAYER_ID_LENGTH = 64

export const TURN_TIMER_OPTIONS = [0, 15, 30, 60, 90] as const
export const DEFAULT_TURN_SECONDS = 30
/** Added to the first step of a game, while each player's mystery card is being shown. */
export const REVEAL_GRACE_MS = 4000

export const DEFAULT_SETTINGS: LobbySettings = { generation: 'grey', wildCards: false, turnSeconds: DEFAULT_TURN_SECONDS }

/** Upper-cases and strips anything that is not a code letter. */
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z]/g, '')
}

export function randomCode(random: () => number = Math.random): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[Math.floor(random() * CODE_ALPHABET.length)]
  return code
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c))
}

// Pure lobby rules. No I/O: the room in server.ts feeds messages in and
// persists/broadcasts the state that comes out.
import {
  DEFAULT_SETTINGS,
  MAX_NAME_LENGTH,
  MAX_QUESTION_LENGTH,
  REVEAL_GRACE_MS,
  TURN_TIMER_OPTIONS,
  otherSeat,
  type CardId,
  type ClientMessage,
  type EndReason,
  type ErrorCode,
  type GameResult,
  type LobbySettings,
  type LobbyView,
  type LogEntry,
  type Phase,
  type PlayerView,
  type Question,
  type Seat,
  type TurnStep,
} from '../shared/protocol'
import { GENERATIONS, deckFor } from '../shared/cards'

/** Returns a float in [0, 1). */
export type Rng = () => number

export interface PlayerState {
  /** Secret reconnect key. Never leaves the server. */
  id: string
  name: string
  connected: boolean
  wantsRematch: boolean
}

export interface GameState {
  round: number
  cards: CardId[]
  secrets: Record<Seat, CardId>
  flipped: Record<Seat, CardId[]>
  starter: Seat
  turn: Seat
  step: TurnStep
  question: Question | null
  answer: boolean | null
  log: LogEntry[]
  result: GameResult | null
  /** See GameView.deadline. Absent in games stored before the timer existed. */
  deadline?: number | null
  timeouts?: number
}

export interface LobbyState {
  code: string
  phase: Phase
  settings: LobbySettings
  players: Record<Seat, PlayerState | null>
  game: GameState | null
}

export class RuleError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
  ) {
    super(message)
  }
}

const fail = (code: ErrorCode, message: string): never => {
  throw new RuleError(code, message)
}

export function createLobby(code: string): LobbyState {
  return {
    code,
    phase: 'lobby',
    settings: { ...DEFAULT_SETTINGS },
    players: { host: null, guest: null },
    game: null,
  }
}

export function cleanName(name: unknown, seat: Seat): string {
  const cleaned = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH) : ''
  return cleaned || (seat === 'host' ? 'Host' : 'Guest')
}

export function seatOf(state: LobbyState, playerId: string): Seat | null {
  if (state.players.host?.id === playerId) return 'host'
  if (state.players.guest?.id === playerId) return 'guest'
  return null
}

/** Seats a new player or re-seats a returning one. Mutates `state`. */
export function join(state: LobbyState, playerId: string, name: unknown): Seat {
  const existing = seatOf(state, playerId)
  if (existing) {
    const player = state.players[existing]!
    player.connected = true
    if (typeof name === 'string' && name.trim()) player.name = cleanName(name, existing)
    return existing
  }
  // A newcomer cannot rematch a game they were not in: back to the lobby.
  if (state.phase === 'finished' && (!state.players.host || !state.players.guest)) resetToLobby(state)
  const seat: Seat | null = !state.players.host ? 'host' : !state.players.guest ? 'guest' : null
  if (!seat) return fail('lobby_full', 'This lobby already has two players.')
  state.players[seat] = { id: playerId, name: cleanName(name, seat), connected: true, wantsRematch: false }
  return seat
}

function resetToLobby(state: LobbyState): void {
  state.phase = 'lobby'
  state.game = null
  if (!state.players.host && state.players.guest) {
    state.players.host = state.players.guest
    state.players.guest = null
  }
  for (const seat of ['host', 'guest'] as const) {
    const player = state.players[seat]
    if (player) player.wantsRematch = false
  }
}

export function setConnected(state: LobbyState, seat: Seat, connected: boolean): void {
  const player = state.players[seat]
  if (player) player.connected = connected
}

export function boardFor(settings: LobbySettings): CardId[] {
  return deckFor(settings.generation, settings.wildCards)
}

/** Starts the clock for the step the game is now in. */
function startClock(state: LobbyState, now: number, grace = 0): void {
  const game = state.game!
  const seconds = state.settings.turnSeconds ?? 0
  game.deadline = seconds > 0 ? now + seconds * 1000 + grace : null
}

function passTurn(state: LobbyState, now: number): void {
  const game = state.game!
  game.turn = otherSeat(game.turn)
  game.step = 'ask'
  game.question = null
  game.answer = null
  startClock(state, now)
}

/**
 * Applies a step running out of time, `slack` ms after its deadline. Mutates `state`; returns
 * whether anything changed. Out of
 * time in `ask` or `review` the turn passes; in `answer` the question waits for its answer.
 */
export function expire(state: LobbyState, now: number, slack = 0): boolean {
  const game = state.game
  if (state.phase !== 'playing' || !game || game.deadline == null || now < game.deadline + slack) return false
  if (game.step === 'answer') return false
  game.timeouts = (game.timeouts ?? 0) + 1
  passTurn(state, now)
  return true
}

/** Stops the clock while nobody is at the table. Returns whether anything changed. */
export function pauseClock(state: LobbyState): boolean {
  if (state.phase !== 'playing' || !state.game || state.game.deadline == null) return false
  state.game.deadline = null
  return true
}

/** Starts a stopped clock again with a full step. Returns whether anything changed. */
export function resumeClock(state: LobbyState, now: number): boolean {
  if (state.phase !== 'playing' || !state.game || state.game.deadline != null) return false
  startClock(state, now)
  return state.game.deadline != null
}

function deal(state: LobbyState, rng: Rng, now: number): void {
  const cards = boardFor(state.settings)
  const pick = () => Math.min(cards.length - 1, Math.floor(rng() * cards.length))
  const hostSecret = cards[pick()]
  // One mystery deck, as in the box: the two secrets are always different.
  const rest = cards.filter((c) => c !== hostSecret)
  const guestSecret = rest[Math.min(rest.length - 1, Math.floor(rng() * rest.length))]
  const previous = state.game
  const starter: Seat = previous ? otherSeat(previous.starter) : rng() < 0.5 ? 'host' : 'guest'
  state.game = {
    round: (previous?.round ?? 0) + 1,
    cards,
    secrets: { host: hostSecret, guest: guestSecret },
    flipped: { host: [], guest: [] },
    starter,
    turn: starter,
    step: 'ask',
    question: null,
    answer: null,
    log: [],
    result: null,
    deadline: null,
    timeouts: 0,
  }
  state.phase = 'playing'
  startClock(state, now, REVEAL_GRACE_MS)
  for (const seat of ['host', 'guest'] as const) state.players[seat]!.wantsRematch = false
}

function finish(state: LobbyState, winner: Seat, reason: EndReason): void {
  const game = state.game!
  game.result = { winner, reason, secrets: { ...game.secrets } }
  game.deadline = null
  state.phase = 'finished'
}

function playing(state: LobbyState): GameState {
  if (state.phase !== 'playing' || !state.game) return fail('wrong_phase', 'No game is being played.')
  return state.game
}

function myTurn(game: GameState, seat: Seat, step: TurnStep): void {
  if (game.turn !== seat) fail('not_your_turn', 'It is not your turn.')
  if (game.step !== step) fail('wrong_step', `You cannot do that during the ${game.step} step.`)
}

function onBoard(game: GameState, cardId: unknown): CardId {
  if (typeof cardId !== 'string' || !game.cards.includes(cardId))
    return fail('unknown_card', 'That card is not on the board.')
  return cardId
}

/**
 * Applies one client message from `seat`. Mutates `state`; throws RuleError
 * (leaving `state` untouched) when the move is not allowed.
 */
export function applyMessage(state: LobbyState, seat: Seat, msg: ClientMessage, rng: Rng = Math.random, now: number = Date.now()): void {
  if (!state.players[seat]) fail('bad_request', 'You are not seated in this lobby.')
  switch (msg?.type) {
    case 'configure': {
      if (seat !== 'host') fail('not_host', 'Only the host can change the settings.')
      if (state.phase === 'playing') fail('wrong_phase', 'Settings cannot change during a game.')
      const next = { ...state.settings }
      const s = msg.settings
      if (!s || typeof s !== 'object') return fail('bad_request', 'Missing settings.')
      if (s.generation !== undefined) {
        if (!GENERATIONS.includes(s.generation)) fail('bad_request', 'Unknown generation.')
        next.generation = s.generation
      }
      if (s.wildCards !== undefined) {
        if (typeof s.wildCards !== 'boolean') fail('bad_request', 'wildCards must be true or false.')
        next.wildCards = s.wildCards
      }
      if (s.turnSeconds !== undefined) {
        if (!(TURN_TIMER_OPTIONS as readonly number[]).includes(s.turnSeconds)) fail('bad_request', 'Unknown turn timer.')
        next.turnSeconds = s.turnSeconds
      }
      state.settings = next
      return
    }
    case 'start': {
      if (seat !== 'host') fail('not_host', 'Only the host can start the game.')
      if (state.phase !== 'lobby') fail('wrong_phase', 'The game has already started.')
      if (!state.players.host || !state.players.guest) fail('need_two_players', 'Waiting for a second player.')
      deal(state, rng, now)
      return
    }
    case 'ask': {
      const game = playing(state)
      myTurn(game, seat, 'ask')
      if (msg.text !== undefined && typeof msg.text !== 'string') fail('bad_request', 'Question text must be a string.')
      game.question = { by: seat, text: (msg.text ?? '').trim().slice(0, MAX_QUESTION_LENGTH) }
      game.answer = null
      game.step = 'answer'
      startClock(state, now)
      return
    }
    case 'answer': {
      const game = playing(state)
      if (game.step !== 'answer') fail('wrong_step', 'There is no question to answer.')
      if (game.turn === seat) fail('not_your_turn', 'Your opponent answers your question.')
      if (typeof msg.yes !== 'boolean') fail('bad_request', 'Answer must be yes or no.')
      game.answer = msg.yes
      game.log.push({ kind: 'question', by: game.turn, text: game.question!.text, answer: msg.yes })
      game.step = 'review'
      startClock(state, now)
      return
    }
    case 'flip': {
      const game = playing(state)
      const cardId = onBoard(game, msg.cardId)
      if (typeof msg.down !== 'boolean') fail('bad_request', 'down must be true or false.')
      const mine = game.flipped[seat].filter((c) => c !== cardId)
      if (msg.down) mine.push(cardId)
      game.flipped[seat] = mine
      return
    }
    case 'endTurn': {
      const game = playing(state)
      myTurn(game, seat, 'review')
      passTurn(state, now)
      return
    }
    case 'guess': {
      const game = playing(state)
      myTurn(game, seat, 'ask')
      const cardId = onBoard(game, msg.cardId)
      const correct = cardId === game.secrets[otherSeat(seat)]
      game.log.push({ kind: 'guess', by: seat, cardId, correct })
      finish(state, correct ? seat : otherSeat(seat), correct ? 'correct_guess' : 'wrong_guess')
      return
    }
    case 'rematch': {
      if (state.phase !== 'finished') fail('wrong_phase', 'The game is not over.')
      state.players[seat]!.wantsRematch = true
      const other = state.players[otherSeat(seat)]
      if (other?.wantsRematch) deal(state, rng, now)
      return
    }
    case 'leave': {
      if (state.phase === 'playing') {
        // The winner keeps the result on screen; their seat does not move.
        finish(state, otherSeat(seat), 'forfeit')
        state.players[seat] = null
      } else {
        state.players[seat] = null
        resetToLobby(state)
      }
      const remaining = state.players.host ?? state.players.guest
      if (remaining) remaining.wantsRematch = false
      return
    }
    default:
      fail('bad_request', 'Unknown message type.')
  }
}

/** Runs a message against a copy so a rejected move cannot half-apply. */
export function reduce(state: LobbyState, seat: Seat, msg: ClientMessage, rng: Rng = Math.random, now: number = Date.now()): LobbyState {
  const next = structuredClone(state)
  applyMessage(next, seat, msg, rng, now)
  return next
}

function playerView(state: LobbyState, seat: Seat): PlayerView | null {
  const player = state.players[seat]
  if (!player) return null
  return {
    name: player.name,
    connected: player.connected,
    flippedCount: state.game?.flipped[seat].length ?? 0,
    wantsRematch: player.wantsRematch,
  }
}

/** What `seat` is allowed to see. The opponent's secret, flips and id stay out. */
export function viewFor(state: LobbyState, seat: Seat, now: number = Date.now()): LobbyView {
  const game = state.game
  return {
    code: state.code,
    phase: state.phase,
    settings: { ...state.settings, turnSeconds: state.settings.turnSeconds ?? 0 },
    you: seat,
    now,
    players: { host: playerView(state, 'host'), guest: playerView(state, 'guest') },
    game: game && {
      round: game.round,
      cards: [...game.cards],
      turn: game.turn,
      step: game.step,
      question: game.question && { ...game.question },
      answer: game.answer,
      mySecret: game.secrets[seat],
      myFlipped: [...game.flipped[seat]],
      log: game.log.map((entry) => ({ ...entry })),
      result: game.result && { ...game.result, secrets: { ...game.result.secrets } },
      deadline: game.deadline ?? null,
      timeouts: game.timeouts ?? 0,
    },
  }
}

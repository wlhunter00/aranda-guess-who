import { describe, expect, it } from 'vitest'
import type { ClientMessage, Seat } from '../shared/protocol'
import { DEFAULT_TURN_SECONDS, REVEAL_GRACE_MS, MIN_CLIENT_VERSION, PROTOCOL_VERSION, isSupportedClient, isValidCode, normalizeCode, otherSeat } from '../shared/protocol'
import {
  applyMessage,
  boardFor,
  createLobby,
  join,
  reduce,
  RuleError,
  seatOf,
  setConnected,
  viewFor,
  expire,
  pauseClock,
  resumeClock,
  type LobbyState,
  type Rng,
} from './game'

/** Deterministic rng that replays the given values, then 0. */
const seq = (...values: number[]): Rng => {
  let i = 0
  return () => values[i++] ?? 0
}

const HOST_ID = 'host-player-id'
const GUEST_ID = 'guest-player-id'

function twoPlayers(): LobbyState {
  const state = createLobby('ABCD')
  join(state, HOST_ID, 'Will')
  join(state, GUEST_ID, 'Lenox')
  return state
}

/** Host secret = cards[0], guest secret = cards[1], host starts. */
function started(): LobbyState {
  const state = twoPlayers()
  applyMessage(state, 'host', { type: 'start' }, seq(0, 0, 0))
  return state
}

const send = (state: LobbyState, seat: Seat, msg: ClientMessage, rng?: Rng) => applyMessage(state, seat, msg, rng)

function expectError(fn: () => void, code: string) {
  try {
    fn()
  } catch (err) {
    expect(err).toBeInstanceOf(RuleError)
    expect((err as RuleError).code).toBe(code)
    return
  }
  throw new Error(`expected ${code}`)
}

describe('lobby codes', () => {
  it('normalizes and validates', () => {
    expect(normalizeCode(' ab-cd ')).toBe('ABCD')
    expect(isValidCode('ABCD')).toBe(true)
    expect(isValidCode('ABC')).toBe(false)
    expect(isValidCode('ABCO')).toBe(false)
  })
})

describe('joining', () => {
  it('seats the first player as host and the second as guest', () => {
    const state = createLobby('ABCD')
    expect(join(state, HOST_ID, '  Will  ')).toBe('host')
    expect(join(state, GUEST_ID, '')).toBe('guest')
    expect(state.players.host!.name).toBe('Will')
    expect(state.players.guest!.name).toBe('Guest')
  })

  it('refuses a third player', () => {
    const state = twoPlayers()
    expectError(() => join(state, 'someone-else', 'X'), 'lobby_full')
  })

  it('gives a returning player the same seat back', () => {
    const state = started()
    setConnected(state, 'guest', false)
    expect(viewFor(state, 'host').players.guest!.connected).toBe(false)
    expect(join(state, GUEST_ID, 'Lenox')).toBe('guest')
    expect(state.players.guest!.connected).toBe(true)
    expect(state.phase).toBe('playing')
  })

  it('truncates long names', () => {
    const state = createLobby('ABCD')
    join(state, HOST_ID, 'x'.repeat(100))
    expect(state.players.host!.name).toHaveLength(20)
  })
})

describe('settings and start', () => {
  it('only the host configures and starts', () => {
    const state = twoPlayers()
    expectError(() => send(state, 'guest', { type: 'configure', settings: { generation: 'red' } }), 'not_host')
    expectError(() => send(state, 'guest', { type: 'start' }), 'not_host')
    send(state, 'host', { type: 'configure', settings: { generation: 'blue', wildCards: true } })
    expect(state.settings).toEqual({ generation: 'blue', wildCards: true, turnSeconds: 30 })
  })

  it('rejects unknown generations', () => {
    const state = twoPlayers()
    expectError(
      () => send(state, 'host', { type: 'configure', settings: { generation: 'green' as never } }),
      'bad_request',
    )
  })

  it('needs two players to start', () => {
    const state = createLobby('ABCD')
    join(state, HOST_ID, 'Will')
    expectError(() => send(state, 'host', { type: 'start' }), 'need_two_players')
  })

  it('deals 24 cards of one generation, 26 with wild cards', () => {
    for (const generation of ['grey', 'red', 'yellow', 'blue'] as const) {
      expect(boardFor({ generation, wildCards: false, turnSeconds: 0 })).toHaveLength(24)
      const withWild = boardFor({ generation, wildCards: true, turnSeconds: 0 })
      expect(withWild).toHaveLength(26)
      expect(withWild).toContain('wild:will')
      expect(withWild).toContain('wild:lenox')
      expect(withWild.filter((c) => !c.startsWith('wild:')).every((c) => c.startsWith(`${generation}:`))).toBe(true)
    }
  })

  it('deals two different secrets from the board', () => {
    for (let i = 0; i < 200; i++) {
      const state = twoPlayers()
      send(state, 'host', { type: 'configure', settings: { generation: 'yellow', wildCards: i % 2 === 0 } })
      send(state, 'host', { type: 'start' })
      const game = state.game!
      expect(game.cards).toContain(game.secrets.host)
      expect(game.cards).toContain(game.secrets.guest)
      expect(game.secrets.host).not.toBe(game.secrets.guest)
    }
  })

  it('cannot change settings or start again mid-game', () => {
    const state = started()
    expectError(() => send(state, 'host', { type: 'configure', settings: { wildCards: true } }), 'wrong_phase')
    expectError(() => send(state, 'host', { type: 'start' }), 'wrong_phase')
  })
})

describe('secrets stay private', () => {
  it("never puts the opponent's secret, flips or id in a view", () => {
    const state = started()
    send(state, 'guest', { type: 'flip', cardId: state.game!.cards[5], down: true })
    send(state, 'host', { type: 'ask', text: 'Glasses?' })
    send(state, 'guest', { type: 'answer', yes: true })

    const hostView = viewFor(state, 'host')
    expect(hostView.game!.mySecret).toBe(state.game!.secrets.host)
    const wire = JSON.stringify(hostView)
    expect(wire).not.toContain(GUEST_ID)
    expect(wire).not.toContain(HOST_ID)
    expect(hostView.game).not.toHaveProperty('secrets')
    expect(hostView.game).not.toHaveProperty('flipped')
    expect(hostView.game!.result).toBeNull()
    expect(hostView.game!.myFlipped).toEqual([])
    expect(hostView.players.guest!.flippedCount).toBe(1)

    // The only place the guest's secret id may appear is as a board card.
    const occurrences = wire.split(`"${state.game!.secrets.guest}"`).length - 1
    expect(occurrences).toBe(1)
  })

  it('reveals both secrets once the game is over', () => {
    const state = started()
    send(state, 'host', { type: 'guess', cardId: state.game!.secrets.guest })
    expect(viewFor(state, 'guest').game!.result!.secrets).toEqual(state.game!.secrets)
  })
})

describe('turns', () => {
  it('runs ask, answer, review, end turn', () => {
    const state = started()
    expect(state.game!.turn).toBe('host')
    expect(state.game!.step).toBe('ask')

    send(state, 'host', { type: 'ask', text: '  Is it a kid?  ' })
    expect(state.game!.step).toBe('answer')
    expect(state.game!.question).toEqual({ by: 'host', text: 'Is it a kid?' })

    send(state, 'guest', { type: 'answer', yes: false })
    expect(state.game!.step).toBe('review')
    expect(state.game!.answer).toBe(false)
    expect(state.game!.log).toEqual([{ kind: 'question', by: 'host', text: 'Is it a kid?', answer: false }])

    send(state, 'host', { type: 'endTurn' })
    expect(state.game!.turn).toBe('guest')
    expect(state.game!.step).toBe('ask')
    expect(state.game!.question).toBeNull()
  })

  it('allows a question asked out loud (no text)', () => {
    const state = started()
    send(state, 'host', { type: 'ask' })
    expect(state.game!.question).toEqual({ by: 'host', text: '' })
  })

  it('rejects moves out of turn or out of step', () => {
    const state = started()
    expectError(() => send(state, 'guest', { type: 'ask', text: '?' }), 'not_your_turn')
    expectError(() => send(state, 'guest', { type: 'guess', cardId: state.game!.cards[0] }), 'not_your_turn')
    expectError(() => send(state, 'guest', { type: 'answer', yes: true }), 'wrong_step')
    expectError(() => send(state, 'host', { type: 'endTurn' }), 'wrong_step')

    send(state, 'host', { type: 'ask' })
    expectError(() => send(state, 'host', { type: 'answer', yes: true }), 'not_your_turn')
    expectError(() => send(state, 'host', { type: 'ask' }), 'wrong_step')
    expectError(() => send(state, 'host', { type: 'guess', cardId: state.game!.cards[0] }), 'wrong_step')
    expectError(() => send(state, 'host', { type: 'endTurn' }), 'wrong_step')

    send(state, 'guest', { type: 'answer', yes: true })
    expectError(() => send(state, 'guest', { type: 'endTurn' }), 'not_your_turn')
    expectError(() => send(state, 'host', { type: 'guess', cardId: state.game!.cards[0] }), 'wrong_step')
  })

  it('leaves the state untouched when a move is rejected', () => {
    const state = started()
    const before = structuredClone(state)
    expect(() => reduce(state, 'guest', { type: 'ask' })).toThrow(RuleError)
    expect(() => reduce(state, 'host', { type: 'bogus' } as never)).toThrow(RuleError)
    expect(state).toEqual(before)
  })

  it("tracks each player's flipped tiles separately", () => {
    const state = started()
    const [a, b] = state.game!.cards
    send(state, 'host', { type: 'flip', cardId: a, down: true })
    send(state, 'host', { type: 'flip', cardId: a, down: true })
    send(state, 'host', { type: 'flip', cardId: b, down: true })
    send(state, 'guest', { type: 'flip', cardId: b, down: true })
    send(state, 'host', { type: 'flip', cardId: b, down: false })
    expect(viewFor(state, 'host').game!.myFlipped).toEqual([a])
    expect(viewFor(state, 'guest').game!.myFlipped).toEqual([b])
    expectError(() => send(state, 'host', { type: 'flip', cardId: 'red:nobody', down: true }), 'unknown_card')
  })
})

describe('final guess', () => {
  it('a right guess wins', () => {
    const state = started()
    send(state, 'host', { type: 'guess', cardId: state.game!.secrets.guest })
    expect(state.phase).toBe('finished')
    expect(state.game!.result).toMatchObject({ winner: 'host', reason: 'correct_guess' })
  })

  it('a wrong guess loses', () => {
    const state = started()
    const wrong = state.game!.cards.find((c) => c !== state.game!.secrets.guest)!
    send(state, 'host', { type: 'guess', cardId: wrong })
    expect(state.game!.result).toMatchObject({ winner: 'guest', reason: 'wrong_guess' })
    expect(state.game!.log.at(-1)).toEqual({ kind: 'guess', by: 'host', cardId: wrong, correct: false })
  })

  it('rejects a card that is not on the board, and any move after the end', () => {
    const state = started()
    expectError(() => send(state, 'host', { type: 'guess', cardId: 'blue:amica' }), 'unknown_card')
    send(state, 'host', { type: 'guess', cardId: state.game!.secrets.guest })
    expectError(() => send(state, 'guest', { type: 'ask' }), 'wrong_phase')
    expectError(() => send(state, 'guest', { type: 'flip', cardId: state.game!.cards[0], down: true }), 'wrong_phase')
  })
})

describe('rematch', () => {
  it('deals a new game once both players ask, and swaps who starts', () => {
    const state = started()
    expectError(() => send(state, 'host', { type: 'rematch' }), 'wrong_phase')
    send(state, 'host', { type: 'flip', cardId: state.game!.cards[3], down: true })
    send(state, 'host', { type: 'guess', cardId: state.game!.secrets.guest })

    send(state, 'guest', { type: 'rematch' })
    expect(state.phase).toBe('finished')
    expect(viewFor(state, 'host').players.guest!.wantsRematch).toBe(true)

    send(state, 'host', { type: 'rematch' }, seq(0.5, 0.5))
    expect(state.phase).toBe('playing')
    const game = state.game!
    expect(game.round).toBe(2)
    expect(game.turn).toBe('guest')
    expect(game.step).toBe('ask')
    expect(game.result).toBeNull()
    expect(game.log).toEqual([])
    expect(game.flipped).toEqual({ host: [], guest: [] })
    expect(state.players.host!.wantsRematch).toBe(false)
    expect(state.players.guest!.wantsRematch).toBe(false)
  })

  it('lets the host change the board between games', () => {
    const state = started()
    send(state, 'host', { type: 'guess', cardId: state.game!.secrets.guest })
    send(state, 'host', { type: 'configure', settings: { generation: 'red', wildCards: true } })
    send(state, 'host', { type: 'rematch' })
    send(state, 'guest', { type: 'rematch' })
    expect(state.game!.cards).toHaveLength(26)
    expect(state.game!.cards[0].startsWith('red:')).toBe(true)
  })
})

describe('leaving', () => {
  it('forfeits a game in progress', () => {
    const state = started()
    send(state, 'guest', { type: 'leave' })
    expect(state.phase).toBe('finished')
    expect(state.game!.result).toMatchObject({ winner: 'host', reason: 'forfeit' })
    expect(state.players.guest).toBeNull()
    expect(seatOf(state, GUEST_ID)).toBeNull()
  })

  it('frees the seat for someone new, who starts from the lobby', () => {
    const state = started()
    send(state, 'host', { type: 'leave' })
    expect(state.game!.result!.winner).toBe('guest')
    expect(join(state, 'new-player-id', 'Ana')).toBe('guest')
    expect(state.phase).toBe('lobby')
    expect(state.game).toBeNull()
    expect(state.players.host!.id).toBe(GUEST_ID)
    send(state, 'host', { type: 'start' })
    expect(state.phase).toBe('playing')
  })

  it('makes the guest host when the host leaves the lobby', () => {
    const state = twoPlayers()
    send(state, 'host', { type: 'leave' })
    expect(state.players.host!.id).toBe(GUEST_ID)
    expect(state.players.guest).toBeNull()
  })

  it('a disconnect alone never ends the game', () => {
    const state = started()
    setConnected(state, 'host', false)
    expect(state.phase).toBe('playing')
    expect(otherSeat('host')).toBe('guest')
  })
})

describe('client version check', () => {
  it('accepts the current client and one that sends no version', () => {
    expect(isSupportedClient(String(PROTOCOL_VERSION))).toBe(true)
    expect(isSupportedClient(null)).toBe(true)
  })
  it('refuses an older or malformed version', () => {
    expect(isSupportedClient(String(MIN_CLIENT_VERSION - 1))).toBe(false)
    expect(isSupportedClient('abc')).toBe(false)
    expect(isSupportedClient('')).toBe(false)
  })
})

describe('turn timer', () => {
  const T0 = 1_000_000
  /** Host starts at T0; the first step also gets the reveal grace. */
  function timed(seconds?: number): LobbyState {
    const state = twoPlayers()
    if (seconds !== undefined) send(state, 'host', { type: 'configure', settings: { turnSeconds: seconds } })
    applyMessage(state, 'host', { type: 'start' }, seq(0, 0, 0), T0)
    return state
  }

  it('is 30 seconds unless the host changes it, and only to a listed value', () => {
    const state = twoPlayers()
    expect(state.settings.turnSeconds).toBe(DEFAULT_TURN_SECONDS)
    expect(DEFAULT_TURN_SECONDS).toBe(30)
    send(state, 'host', { type: 'configure', settings: { turnSeconds: 60 } })
    expect(viewFor(state, 'guest').settings.turnSeconds).toBe(60)
    expectError(() => send(state, 'host', { type: 'configure', settings: { turnSeconds: 7 } }), 'bad_request')
    expectError(() => send(state, 'guest', { type: 'configure', settings: { turnSeconds: 15 } }), 'not_host')
  })

  it('gives every step a deadline, with extra time for the first', () => {
    const state = timed()
    expect(state.game!.deadline).toBe(T0 + 30_000 + REVEAL_GRACE_MS)
    applyMessage(state, 'host', { type: 'ask', text: 'Glasses?' }, undefined, T0 + 5000)
    expect(viewFor(state, 'guest', T0 + 5000)).toMatchObject({ now: T0 + 5000, game: { deadline: T0 + 35_000 } })
    applyMessage(state, 'guest', { type: 'answer', yes: true }, undefined, T0 + 6000)
    expect(state.game!.deadline).toBe(T0 + 36_000)
    applyMessage(state, 'host', { type: 'endTurn' }, undefined, T0 + 7000)
    expect(state.game!.deadline).toBe(T0 + 37_000)
  })

  it('passes the turn when the asker runs out of time', () => {
    const state = timed(15)
    const deadline = state.game!.deadline!
    expect(expire(state, deadline - 1)).toBe(false)
    expect(state.game!.turn).toBe('host')
    expect(expire(state, deadline)).toBe(true)
    expect(state.game).toMatchObject({ turn: 'guest', step: 'ask', question: null, timeouts: 1, deadline: deadline + 15_000 })
    expect(state.game!.log).toEqual([])
    expectError(() => send(state, 'host', { type: 'ask' }), 'not_your_turn')
  })

  it('ends the turn when the review runs out, and waits for an answer however long it takes', () => {
    const state = timed()
    applyMessage(state, 'host', { type: 'ask' }, undefined, T0)
    expect(expire(state, T0 + 999_000)).toBe(false)
    expect(state.game).toMatchObject({ turn: 'host', step: 'answer' })
    applyMessage(state, 'guest', { type: 'answer', yes: false }, undefined, T0 + 999_000)
    expect(expire(state, T0 + 999_000 + 30_000)).toBe(true)
    expect(state.game).toMatchObject({ turn: 'guest', step: 'ask', timeouts: 1 })
    expect(state.game!.log).toHaveLength(1)
  })

  it('has no deadline when off, or once the game is over', () => {
    const off = timed(0)
    expect(off.game!.deadline).toBeNull()
    expect(expire(off, T0 + 999_000)).toBe(false)
    const state = timed()
    send(state, 'host', { type: 'guess', cardId: state.game!.cards[1] })
    expect(state.game!.deadline).toBeNull()
    expect(expire(state, T0 + 999_000)).toBe(false)
  })

  it('stops while nobody is connected and restarts with a full step', () => {
    const state = timed()
    expect(pauseClock(state)).toBe(true)
    expect(expire(state, T0 + 999_000)).toBe(false)
    expect(resumeClock(state, T0 + 500_000)).toBe(true)
    expect(state.game!.deadline).toBe(T0 + 530_000)
    expect(resumeClock(state, T0 + 600_000)).toBe(false)
  })

  it('plays a lobby stored before the timer existed with no timer', () => {
    const state = started()
    delete (state.settings as Partial<typeof state.settings>).turnSeconds
    delete state.game!.deadline
    delete state.game!.timeouts
    send(state, 'host', { type: 'ask' })
    expect(viewFor(state, 'host')).toMatchObject({ settings: { turnSeconds: 0 }, game: { deadline: null, timeouts: 0 } })
  })
})

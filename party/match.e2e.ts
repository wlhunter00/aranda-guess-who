// Two scripted clients play full matches against a local `wrangler dev`.
// Run with `npm run test:match`. Set LOBBY_SERVER to use a running server.
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { CARDS } from '../shared/cards'
import {
  DEFAULT_TURN_SECONDS,
  MIN_CLIENT_VERSION,
  REVEAL_GRACE_MS,
  PROTOCOL_VERSION,
  lobbySocketPath,
  otherSeat,
  randomCode,
  type CardId,
  type ClientMessage,
  type LobbyView,
  type ServerMessage,
} from '../shared/protocol'

const PORT = 8799
const SERVER = process.env.LOBBY_SERVER ?? `ws://127.0.0.1:${PORT}`
let wrangler: ChildProcess | undefined

const log = (line: string) => console.log(line)
const cardName = (id: CardId) => CARDS[id].name

beforeAll(async () => {
  if (process.env.LOBBY_SERVER) return
  mkdirSync('dist', { recursive: true })
  wrangler = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1'], {
    stdio: 'ignore',
    detached: true,
    env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' },
  })
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/parties/lobby/ping`)
      return
    } catch {
      await new Promise((r) => setTimeout(r, 250))
    }
  }
  throw new Error('wrangler dev did not start')
}, 70_000)

afterAll(() => {
  if (wrangler?.pid) process.kill(-wrangler.pid, 'SIGTERM')
})

/** A scripted player: one socket, the latest view, and what the server said. */
class Client {
  view!: LobbyView
  errors: string[] = []
  fatal: string | null = null
  /** True once the current socket has received its first snapshot. */
  synced = false
  /** Every raw frame received, to check nothing secret was ever sent. */
  frames: string[] = []
  private ws!: WebSocket
  private waiters: (() => void)[] = []

  constructor(
    readonly label: string,
    readonly code: string,
    readonly playerId: string,
    /** null plays a client from before the version check. */
    readonly version: number | null = PROTOCOL_VERSION,
  ) {}

  connect(create = false): this {
    const query = new URLSearchParams({ playerId: this.playerId, name: this.label, ...(create ? { create: '1' } : {}), ...(this.version === null ? {} : { v: String(this.version) }) })
    this.synced = false
    this.ws = new WebSocket(`${SERVER}${lobbySocketPath(this.code)}?${query}`)
    const ws = this.ws
    ws.addEventListener('message', (event) => {
      if (ws !== this.ws) return
      this.frames.push(String(event.data))
      const msg = JSON.parse(String(event.data)) as ServerMessage
      if (msg.type === 'state') {
        this.view = msg.state
        this.synced = true
      } else {
        this.errors.push(msg.code)
        if (msg.fatal) {
          this.fatal = msg.code
          this.ws.close()
        }
      }
      this.wake()
    })
    return this
  }

  private wake() {
    for (const waiter of this.waiters.splice(0)) waiter()
  }

  async until(what: string, done: () => boolean, timeout = 5000): Promise<void> {
    const deadline = Date.now() + timeout
    while (!done()) {
      const left = deadline - Date.now()
      if (left <= 0) throw new Error(`${this.label}: timed out waiting for ${what}`)
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, left)
        this.waiters.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
    }
  }

  send(msg: ClientMessage) {
    this.ws.send(JSON.stringify(msg))
  }

  drop() {
    this.ws.close()
  }

  get game() {
    return this.view.game!
  }

  get standing(): CardId[] {
    return this.game.cards.filter((id) => !this.game.myFlipped.includes(id))
  }
}

const QUESTION_PREFIX = 'Is it one of: '

/**
 * Plays one game to the end the way two honest people would: ask about half
 * of the tiles still standing, flip down what the answer rules out, and guess
 * once a single tile is left. `blunder` makes that seat guess wrong at once.
 */
async function playGame(host: Client, guest: Client, blunder?: 'host' | 'guest') {
  const bySeat = { host, guest }
  await host.until('game to start', () => host.view?.phase === 'playing' && host.game.step === 'ask')
  await guest.until('game to start', () => guest.view?.phase === 'playing' && guest.game.round === host.game.round)
  log(`  round ${host.game.round}: ${host.game.cards.length} cards, ${bySeat[host.game.turn].label} goes first`)
  log(
    `  ${host.label}'s mystery card: ${cardName(host.game.mySecret)}; ${guest.label}'s: ${cardName(guest.game.mySecret)}`,
  )

  for (let turns = 0; turns < 40; turns++) {
    const asker = bySeat[host.game.turn]
    const answerer = bySeat[otherSeat(host.game.turn)]
    const standing = asker.standing

    if (asker.view.you === blunder || standing.length === 1) {
      const pick = asker.view.you === blunder ? standing.find((id) => id !== answerer.game.mySecret)! : standing[0]
      asker.send({ type: 'guess', cardId: pick })
      await asker.until('result', () => asker.view.phase === 'finished')
      await answerer.until('result', () => answerer.view.phase === 'finished')
      const result = asker.game.result!
      log(`  ${asker.label} guesses ${cardName(pick)}: ${result.reason}, ${bySeat[result.winner].label} wins`)
      return result
    }

    const half = standing.slice(0, Math.ceil(standing.length / 2))
    asker.send({ type: 'ask', text: QUESTION_PREFIX + half.map(cardName).join(', ').slice(0, 150) })
    await answerer.until('question', () => answerer.game.step === 'answer')
    // The answerer only knows their own card; the names come from the question's tiles.
    const yes = half.includes(answerer.game.mySecret)
    answerer.send({ type: 'answer', yes })
    await asker.until('answer', () => asker.game.step === 'review')
    for (const id of standing) {
      if (half.includes(id) !== yes) asker.send({ type: 'flip', cardId: id, down: true })
    }
    const expected = yes ? half.length : standing.length - half.length
    await asker.until('flips', () => asker.standing.length === expected)
    log(
      `  ${asker.label} asks about ${half.length} of ${standing.length} tiles, ${answerer.label} says ${yes ? 'yes' : 'no'}, ${expected} left standing`,
    )
    asker.send({ type: 'endTurn' })
    const next = otherSeat(asker.view.you)
    await host.until('turn change', () => host.game.turn === next && host.game.step === 'ask')
    await guest.until('turn change', () => guest.game.turn === next && guest.game.step === 'ask')
  }
  throw new Error('game did not finish')
}

test('a client older than the server accepts is told to update', async () => {
  const code = randomCode()
  const old = new Client('Old', code, 'old-player-0001', MIN_CLIENT_VERSION - 1).connect(true)
  await old.until('refusal', () => old.fatal !== null)
  expect(old.errors).toEqual(['update_required'])

  // A client from before the check still gets in.
  const unversioned = new Client('Legacy', code, 'legacy-player-0001', null).connect(true)
  await unversioned.until('first snapshot', () => unversioned.synced)
  expect(unversioned.fatal).toBeNull()
  unversioned.send({ type: 'leave' })
})

test('two scripted clients play a full match, reconnect, and rematch', async () => {
  const code = randomCode()
  log(`lobby ${code} on ${SERVER}`)

  // Joining a code nobody created is refused.
  const early = new Client('Early', code, 'early-player-0001').connect()
  await early.until('refusal', () => early.fatal !== null)
  expect(early.errors).toEqual(['lobby_not_found'])
  log('  join before create: refused (lobby_not_found)')

  const host = new Client('Will', code, 'host-player-0001').connect(true)
  await host.until('host seat', () => host.view?.you === 'host')
  expect(host.view.phase).toBe('lobby')
  expect(host.view.players.guest).toBeNull()

  // Creating a code that is taken is refused.
  const clash = new Client('Clash', code, 'clash-player-0001').connect(true)
  await clash.until('refusal', () => clash.fatal !== null)
  expect(clash.errors).toEqual(['lobby_exists'])
  log('  create with a taken code: refused (lobby_exists)')

  // Starting alone is refused.
  host.send({ type: 'start' })
  await host.until('error', () => host.errors.length === 1)
  expect(host.errors).toEqual(['need_two_players'])

  let guest = new Client('Lenox', code, 'guest-player-0001').connect()
  await guest.until('guest seat', () => guest.view?.you === 'guest')
  await host.until('guest to show', () => host.view.players.guest?.name === 'Lenox')
  log('  Will created the lobby, Lenox joined by code')

  // A third player is refused.
  const third = new Client('Third', code, 'third-player-0001').connect()
  await third.until('refusal', () => third.fatal !== null)
  expect(third.errors).toEqual(['lobby_full'])
  log('  third player: refused (lobby_full)')

  // Only the host sets up the board.
  guest.send({ type: 'start' })
  await guest.until('error', () => guest.errors.length === 1)
  expect(guest.errors).toEqual(['not_host'])
  host.send({ type: 'configure', settings: { generation: 'red', wildCards: true } })
  await guest.until('settings', () => guest.view.settings.generation === 'red' && guest.view.settings.wildCards)
  host.send({ type: 'start' })

  // --- Game 1: played honestly to a correct guess, with a reconnect in the middle.
  await host.until('deal', () => host.view.phase === 'playing')
  await guest.until('deal', () => guest.view.phase === 'playing')
  expect(host.game.cards).toHaveLength(26)
  expect(host.game.cards).toEqual(guest.game.cards)
  expect(host.game.mySecret).not.toBe(guest.game.mySecret)

  // Out-of-turn moves are refused.
  const waiting = host.game.turn === 'host' ? guest : host
  waiting.errors = []
  waiting.send({ type: 'ask', text: 'sneaky' })
  waiting.send({ type: 'guess', cardId: waiting.game.cards[0] })
  await waiting.until('errors', () => waiting.errors.length === 2)
  expect(waiting.errors).toEqual(['not_your_turn', 'not_your_turn'])
  log('  out-of-turn ask and guess: refused (not_your_turn)')

  // The guest's phone locks mid-game and comes back.
  const secretBefore = guest.game.mySecret
  // not the host's mystery card: the leak check below would find it in the guest's own flips
  const tile = guest.game.cards.find((id) => id !== host.game.mySecret)!
  guest.send({ type: 'flip', cardId: tile, down: true })
  await guest.until('flip', () => guest.game.myFlipped.length === 1)
  guest.drop()
  await host.until('guest offline', () => host.view.players.guest?.connected === false)
  guest.connect()
  await guest.until('guest back', () => guest.synced && guest.view.players.guest?.connected === true)
  await host.until('guest online', () => host.view.players.guest?.connected === true)
  expect(guest.view.you).toBe('guest')
  expect(guest.view.phase).toBe('playing')
  expect(guest.game.mySecret).toBe(secretBefore)
  expect(guest.game.myFlipped).toEqual([tile])
  guest.send({ type: 'flip', cardId: tile, down: false })
  await guest.until('unflip', () => guest.game.myFlipped.length === 0)
  // A second tab for the same player takes the seat over; the old socket is told to stop.
  const oldTab = guest
  const newTab = new Client('Lenox', code, guest.playerId).connect()
  await newTab.until('seat', () => newTab.view?.you === 'guest')
  await oldTab.until('replaced', () => oldTab.fatal === 'replaced')
  expect(newTab.game.mySecret).toBe(secretBefore)
  newTab.frames.unshift(...oldTab.frames)
  guest = newTab
  log('  Lenox dropped and reconnected: same seat, same mystery card, flipped tiles kept')

  const secrets = { host: host.game.mySecret, guest: guest.game.mySecret }
  const first = await playGame(host, guest)
  expect(first.reason).toBe('correct_guess')
  expect(first.secrets).toEqual(secrets)

  // Until the result, no frame sent to a player held the other's mystery card
  // anywhere except the shared board list.
  for (const [me, other] of [
    [host, guest],
    [guest, host],
  ] as const) {
    const otherSecret = secrets[other.view.you]
    for (const frame of me.frames) {
      const msg = JSON.parse(frame) as ServerMessage
      if (msg.type !== 'state' || !msg.state.game || msg.state.game.result) continue
      const withoutBoard = JSON.stringify({ ...msg.state, game: { ...msg.state.game, cards: [] } })
      expect(withoutBoard).not.toContain(otherSecret)
      expect(withoutBoard).not.toContain(other.playerId)
    }
  }
  log("  checked every pre-result frame: the opponent's mystery card and player id were never sent")

  // --- Rematch: needs both players, deals new cards, the other player starts.
  host.send({ type: 'rematch' })
  await guest.until('rematch vote', () => guest.view.players.host?.wantsRematch === true)
  expect(guest.view.phase).toBe('finished')
  guest.send({ type: 'rematch' })

  // --- Game 2: ends on a wrong guess.
  await host.until('round 2', () => host.view.phase === 'playing' && host.game.round === 2)
  await guest.until('round 2', () => guest.view.phase === 'playing' && guest.game.round === 2)
  expect(host.game.myFlipped).toEqual([])
  expect(host.game.log).toEqual([])
  const blunderer = host.game.turn
  const second = await playGame(host, guest, blunderer)
  expect(second.reason).toBe('wrong_guess')
  expect(second.winner).toBe(otherSeat(blunderer))

  // --- Game 3: a player leaves mid-game and forfeits.
  guest.send({ type: 'rematch' })
  host.send({ type: 'rematch' })
  await host.until('round 3', () => host.view.phase === 'playing' && host.game.round === 3)
  await guest.until('round 3', () => guest.view.phase === 'playing' && guest.game.round === 3)
  guest.send({ type: 'leave' })
  await host.until('forfeit', () => host.view.phase === 'finished')
  expect(host.game.result).toMatchObject({ winner: 'host', reason: 'forfeit' })
  expect(host.view.players.guest).toBeNull()
  log('  round 3: Lenox left mid-game, Will wins by forfeit')

  host.drop()
}, 60_000)

test('a turn that runs out of time passes to the other player', async () => {
  const code = randomCode()
  const host = new Client('Will', code, 'host-timer-0001').connect(true)
  await host.until('host seat', () => host.view?.you === 'host')
  expect(host.view.settings.turnSeconds).toBe(DEFAULT_TURN_SECONDS)
  const guest = new Client('Lenox', code, 'guest-timer-0001').connect()
  await guest.until('guest seat', () => guest.view?.you === 'guest')
  host.send({ type: 'configure', settings: { turnSeconds: 15 } })
  await guest.until('timer setting', () => guest.view.settings.turnSeconds === 15)
  host.send({ type: 'start' })
  await guest.until('deal', () => guest.view.phase === 'playing')

  const first = guest.game.turn
  const allowed = guest.game.deadline! - guest.view.now
  expect(allowed).toBeGreaterThan(15_000)
  expect(allowed).toBeLessThanOrEqual(15_000 + REVEAL_GRACE_MS)
  const startedAt = Date.now()
  await guest.until('the turn to pass', () => guest.game.turn !== first, allowed + 5000)
  expect(Date.now() - startedAt).toBeGreaterThanOrEqual(allowed - 1000)
  expect(guest.game).toMatchObject({ turn: otherSeat(first), step: 'ask', question: null, timeouts: 1 })
  // the view is stamped a moment after the deadline is set, so a full step can read a few ms short
  const fresh = guest.game.deadline! - guest.view.now
  expect(fresh).toBeLessThanOrEqual(15_000)
  expect(fresh).toBeGreaterThan(14_900)
  log(`  ${first} let the clock run out after ${Math.round((Date.now() - startedAt) / 1000)}s: turn passed`)

  // The player who ran out cannot ask any more; the other one can.
  const [late, next] = first === 'host' ? [host, guest] : [guest, host]
  late.errors = []
  late.send({ type: 'ask', text: 'too late' })
  await late.until('refusal', () => late.errors.length === 1)
  expect(late.errors).toEqual(['not_your_turn'])
  next.send({ type: 'ask', text: 'in time' })
  await late.until('question', () => late.game.step === 'answer')
  host.send({ type: 'leave' })
  guest.drop()
}, 40_000)

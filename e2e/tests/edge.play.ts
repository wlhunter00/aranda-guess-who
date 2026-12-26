import { expectSecretHidden, flippedIds, setPhase, shots, startMatch } from '../lib/checks';
import { expect, test, type Player } from '../lib/players';
import { boardIds, expectFitsScreen, expectHeaderFits, finalGuess, flip, ownSecret, press, questionTurn, ui, waitForTurn } from '../lib/ui';

const WILD = ['wild:will', 'wild:lenox'];
const noErrors = (...players: Player[]) => players.forEach((p) => expect(p.errors, `${p.who} browser errors`).toEqual([]));

test('wild cards: Will and Lenox join the board and can be guessed', async ({ host, guest }, info) => {
  const deal = await startMatch(host, guest, { generation: 'yellow', wild: true });
  expect(deal.board).toHaveLength(26);
  for (const w of WILD) expect(deal.board).toContain(w);
  expect(deal.board.filter((c) => !WILD.includes(c)).every((c) => c.startsWith('yellow:'))).toBe(true);
  await expectFitsScreen(guest.page);
  await shots(info, 'wild-01-dealt', host, guest);

  const [first, second] = await waitForTurn(host, guest);
  const secretOf = (p: Player) => (p === host ? deal.hostSecret : deal.guestSecret);
  // Wild tiles flip like any other.
  const flips = WILD.filter((w) => deal.safe.includes(w));
  await questionTurn(first, second, 'Is it one of the wild cards?', false, flips.length ? flips : deal.safe.slice(0, 1));
  await host.rec.snapshot('wild-after-turn-1');
  await guest.rec.snapshot('wild-after-turn-1');
  await shots(info, 'wild-02-after-first-turn', host, guest);

  // The second player guesses a wild card: right only if that is the first player's card.
  setPhase('r1:over', host, guest);
  await finalGuess(second, 'wild:will');
  const right = secretOf(first) === 'wild:will';
  await expect(ui.result(second.page)).toHaveAttribute('data-result', right ? 'win' : 'lose');
  await expect(ui.result(first.page)).toHaveAttribute('data-result', right ? 'lose' : 'win');
  await expect(ui.opponentCard(second.page)).toHaveAttribute('data-card-id', secretOf(first));
  await shots(info, 'wild-03-result', host, guest);

  await expectSecretHidden(host, 1, deal.guestSecret, deal.hostSecret, deal.board);
  await expectSecretHidden(guest, 1, deal.hostSecret, deal.guestSecret, deal.board);
  noErrors(host, guest);
});

test('reload mid-game: each player comes back to the same seat, card, flips and turn', async ({ host, guest }, info) => {
  const deal = await startMatch(host, guest, { generation: 'grey' });
  const [first, second] = await waitForTurn(host, guest);
  const secretOf = (p: Player) => (p === host ? deal.hostSecret : deal.guestSecret);

  await questionTurn(first, second, 'Does your person have a beard?', false, deal.safe.slice(0, 3));
  await flip(second, deal.safe[5]);
  // Leave a question hanging: `second` has asked, `first` has not answered yet.
  const pending = 'Is your person smiling?';
  await ui.questionInput(second.page).fill(pending);
  await press(second, ui.askQuestion(second.page));
  await expect(ui.answerYes(first.page)).toBeVisible();

  for (const p of [first, second]) {
    const before = { flipped: await flippedIds(p), turn: await ui.turnIndicator(p.page).getAttribute('data-turn') };
    await p.page.reload();
    expect(await ownSecret(p.page), `${p.who} keeps the same mystery card`).toBe(secretOf(p));
    expect(new URL(p.page.url()).searchParams.get('lobby')).toBe(deal.code);
    await expect.poll(() => flippedIds(p), { message: `${p.who} keeps the same flipped tiles` }).toEqual(before.flipped);
    await expect(ui.turnIndicator(p.page)).toHaveAttribute('data-turn', before.turn!);
    await p.rec.snapshot(`reload-${p.who}`);
  }
  expect(await flippedIds(first)).toEqual(deal.safe.slice(0, 3).sort());
  expect(await flippedIds(second)).toEqual([deal.safe[5]]);
  // Nobody is shown as away once both are back.
  for (const p of [first, second]) await expect(p.page.getByText(/is away|Reconnecting/)).toHaveCount(0);
  await shots(info, 'reload-01-both-back', host, guest);

  // The hanging question survived both reloads and the game plays on to a result.
  await expect(first.page.getByText(pending).first()).toBeVisible();
  await press(first, ui.answerYes(first.page));
  await press(second, ui.endTurn(second.page));
  await expect(ui.turnIndicator(first.page)).toHaveAttribute('data-turn', 'you');

  setPhase('r1:over', host, guest);
  await finalGuess(first, secretOf(second));
  await expect(ui.result(first.page)).toHaveAttribute('data-result', 'win');
  await expect(ui.result(second.page)).toHaveAttribute('data-result', 'lose');
  await shots(info, 'reload-02-result', host, guest);

  await expectSecretHidden(host, 1, deal.guestSecret, deal.hostSecret, deal.board);
  await expectSecretHidden(guest, 1, deal.hostSecret, deal.guestSecret, deal.board);
  noErrors(host, guest);
});

test('dropped connection: the game waits, then picks up where it stopped', async ({ host, guest }, info) => {
  const deal = await startMatch(host, guest, { generation: 'blue' });
  const [first, second] = await waitForTurn(host, guest);
  const secretOf = (p: Player) => (p === host ? deal.hostSecret : deal.guestSecret);
  await questionTurn(first, second, 'Does your person wear a hat?', true, deal.safe.slice(0, 2));
  // It is now `second`'s turn. Drop each player's connection in turn, the phone first.
  for (const [dropped, other] of [
    [guest, host],
    [host, guest],
  ] as const) {
    const before = { flipped: await flippedIds(dropped), turn: await ui.turnIndicator(dropped.page).getAttribute('data-turn') };
    await dropped.drop();
    await expect(dropped.page.getByText('Reconnecting…')).toBeVisible();
    await expect(other.page.getByText(/is away/)).toBeVisible();
    // Nothing can be sent while the link is down.
    if (dropped === second) await expect(ui.askQuestion(dropped.page)).toBeDisabled();
    for (const p of [host, guest]) {
      await expectHeaderFits(p.page);
      await expectFitsScreen(p.page);
    }
    await shots(info, `drop-01-${dropped.who}-offline`, host, guest);

    await dropped.restore();
    await expect(dropped.page.getByText('Reconnecting…')).toHaveCount(0, { timeout: 30_000 });
    await expect(other.page.getByText(/is away/)).toHaveCount(0);
    expect(await ownSecret(dropped.page)).toBe(secretOf(dropped));
    expect(await flippedIds(dropped)).toEqual(before.flipped);
    await expect(ui.turnIndicator(dropped.page)).toHaveAttribute('data-turn', before.turn!);
    await dropped.rec.snapshot(`reconnected-${dropped.who}`);
  }
  await shots(info, 'drop-02-both-back', host, guest);

  // Play on: a full turn, then a correct guess.
  await questionTurn(second, first, 'Is your person outdoors?', false, deal.safe.slice(2, 4));
  setPhase('r1:over', host, guest);
  await finalGuess(first, secretOf(second));
  await expect(ui.result(first.page)).toHaveAttribute('data-result', 'win');
  await expect(ui.result(second.page)).toHaveAttribute('data-result', 'lose');
  await shots(info, 'drop-03-result', host, guest);

  await expectSecretHidden(host, 1, deal.guestSecret, deal.hostSecret, deal.board);
  await expectSecretHidden(guest, 1, deal.hostSecret, deal.guestSecret, deal.board);
  // The failed reconnect attempts are logged by the browser; anything else is a real error.
  const real = (p: Player) => p.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED|WebSocket connection to/.test(e));
  expect(real(host), 'host browser errors').toEqual([]);
  expect(real(guest), 'guest browser errors').toEqual([]);
});

test('forfeit: a player who leaves mid-game loses and the other is told', async ({ host, guest }, info) => {
  const deal = await startMatch(host, guest, { generation: 'red' });
  const [first, second] = await waitForTurn(host, guest);
  await questionTurn(first, second, 'Is your person a child?', false, deal.safe.slice(0, 2));

  // Backing out of the "are you sure" prompt keeps the game going.
  guest.page.once('dialog', (d) => d.dismiss());
  await press(guest, ui.home(guest.page));
  await expect(ui.board(guest.page)).toBeVisible();
  await expect(ui.result(host.page)).toHaveCount(0);

  setPhase('r1:over', host, guest);
  let prompt = '';
  guest.page.once('dialog', (d) => {
    prompt = d.message();
    return d.accept();
  });
  await press(guest, ui.home(guest.page));
  expect(prompt).toMatch(/opponent wins/i);

  // The leaver is back on the home screen; the other player wins and sees the leaver's card.
  await expect(ui.createLobby(guest.page)).toBeVisible();
  expect(new URL(guest.page.url()).searchParams.get('lobby')).toBeNull();
  await expect(ui.result(host.page)).toHaveAttribute('data-result', 'win');
  await expect(ui.result(host.page)).toContainText('left the game');
  await expect(ui.opponentCard(host.page)).toHaveAttribute('data-card-id', deal.guestSecret);
  await expect(ui.rematch(host.page)).toBeDisabled();
  await shots(info, 'forfeit-01-result', host, guest);

  await expectSecretHidden(host, 1, deal.guestSecret, deal.hostSecret, deal.board);
  await expectSecretHidden(guest, 1, deal.hostSecret, deal.guestSecret, deal.board);

  // The seat is free again: when someone joins by the link, the lobby reopens and a new game can start.
  setPhase('r2:hidden', host, guest);
  await guest.page.goto(`/?lobby=${deal.code}`);
  for (const p of [host, guest]) await expect(ui.lobbyCode(p.page)).toHaveText(deal.code);
  await shots(info, 'forfeit-02-rejoined', host, guest);
  await press(host, ui.startGame(host.page));
  await ownSecret(host.page);
  await ownSecret(guest.page);
  expect(await boardIds(guest.page)).toHaveLength(24);
  for (const p of [host, guest]) expect(await flippedIds(p)).toEqual([]);
  noErrors(host, guest);
});

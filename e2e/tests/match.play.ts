import type { TestInfo } from '@playwright/test';
import { describeLeaks, findLeaks } from '../lib/leak';
import { expect, test, type Player } from '../lib/players';
import { boardIds, cardRef, expectFitsScreen, finalGuess, flip, ownSecret, press, questionTurn, ui, waitForTurn } from '../lib/ui';

const count = (text: string, token: string) => text.split(token).length - 1;

/** Nothing `viewer` received or rendered during `phase` may identify `secret`. */
async function expectSecretHidden(viewer: Player, round: number, secret: string, viewerSecret: string, board: string[]) {
  const phase = `r${round}:hidden`;
  await viewer.rec.settle();
  const records = viewer.rec.during(phase);
  expect(records.filter((r) => r.kind === 'ws').length, `${viewer.who} received server messages during ${phase}`).toBeGreaterThan(0);
  if (secret === viewerSecret) return; // both dealt the same card: it is on the viewer's screen anyway

  const wire = records.filter((r) => r.kind !== 'dom');
  const leaks = findLeaks(wire, {
    secret: cardRef(secret),
    board: board.map(cardRef),
    // A late snapshot of an earlier, finished round carries that round's revealed cards.
    allow: (r) => r.kind === 'ws' && roundOf(r.text) !== null && roundOf(r.text) !== round,
  });
  expect(leaks, `opponent's secret reached ${viewer.who}:\n${describeLeaks(leaks)}`).toEqual([]);

  // Rendered page: the secret card may appear as a board tile, but no more often than any
  // other tile does.
  const others = board.filter((c) => c !== secret && c !== viewerSecret);
  for (const dom of records.filter((r) => r.kind === 'dom')) {
    const usual = Math.max(...others.map((c) => count(dom.text, c)));
    expect(count(dom.text, secret), `${viewer.who} page at ${dom.source} shows the opponent's card`).toBeLessThanOrEqual(usual);
  }
}

function roundOf(text: string): number | null {
  try {
    const round = JSON.parse(text)?.state?.game?.round;
    return typeof round === 'number' ? round : null;
  } catch {
    return null;
  }
}

async function shots(info: TestInfo, label: string, ...players: Player[]) {
  for (const p of players) {
    const path = info.outputPath('screenshots', `${label}-${p.who}.png`);
    await p.page.screenshot({ path });
    await info.attach(`${label}-${p.who}`, { path, contentType: 'image/png' });
  }
}

const setPhase = (phase: string, ...players: Player[]) => players.forEach((p) => (p.rec.phase = phase));

test('host and guest play a full match, then a rematch', async ({ host, guest }, info) => {
  // --- Lobby: host creates, guest joins by link --------------------------------------
  await host.page.goto('/');
  await press(host, ui.createLobby(host.page));
  await expect(ui.lobbyCode(host.page)).toHaveText(/^[A-Z]{4}$/);
  const code = (await ui.lobbyCode(host.page).innerText()).trim();
  const link = (await ui.lobbyLink(host.page).getAttribute('href')) ?? (await ui.lobbyLink(host.page).innerText());
  expect(link).toContain(code);

  await guest.page.goto(link);
  await expect(ui.lobbyCode(guest.page)).toHaveText(code);
  await shots(info, '01-lobby', host, guest);

  await press(host, ui.generation(host.page, 'red'));
  setPhase('r1:hidden', host, guest);
  await press(host, ui.startGame(host.page));

  // --- Round 1: two question turns, then a correct final guess -----------------------
  const hostSecret = await ownSecret(host.page);
  const guestSecret = await ownSecret(guest.page);
  const board = await boardIds(host.page);
  expect(board).toHaveLength(24);
  expect(board.every((c) => c.startsWith('red:'))).toBe(true);
  expect(await boardIds(guest.page), 'both players see the same board').toEqual(board);
  expect(board).toContain(hostSecret);
  expect(board).toContain(guestSecret);
  await expectFitsScreen(guest.page);
  await shots(info, '02-dealt', host, guest);

  const [first, second] = await waitForTurn(host, guest);
  const secretOf = (p: Player) => (p === host ? hostSecret : guestSecret);
  const safe = board.filter((c) => c !== hostSecret && c !== guestSecret);

  await questionTurn(first, second, 'Is your person wearing glasses?', false, safe.slice(0, 3));
  // Flips are private: the other board is untouched.
  for (const c of safe.slice(0, 3)) await expect(ui.tile(second.page, c)).toHaveAttribute('data-flipped', 'false');
  await host.rec.snapshot('r1-after-turn-1');
  await guest.rec.snapshot('r1-after-turn-1');
  await shots(info, '03-after-first-turn', host, guest);

  await questionTurn(second, first, 'Does your person have a hat?', true, safe.slice(3, 5));
  await host.rec.snapshot('r1-after-turn-2');
  await guest.rec.snapshot('r1-after-turn-2');

  // Out of turn there is no guess control.
  await expect(ui.guessMode(second.page)).toHaveCount(0);

  setPhase('r1:over', host, guest);
  await finalGuess(first, secretOf(second));
  await expect(ui.result(first.page)).toHaveAttribute('data-result', 'win');
  await expect(ui.result(second.page)).toHaveAttribute('data-result', 'lose');
  await expect(ui.opponentCard(first.page)).toHaveAttribute('data-card-id', secretOf(second));
  await expect(ui.opponentCard(second.page)).toHaveAttribute('data-card-id', secretOf(first));
  await shots(info, '04-round-1-result', host, guest);

  await expectSecretHidden(host, 1, guestSecret, hostSecret, board);
  await expectSecretHidden(guest, 1, hostSecret, guestSecret, board);

  // --- Rematch: same lobby, new deal; a wrong final guess loses ----------------------
  await press(first, ui.rematch(first.page));
  // One vote is not enough to start.
  await expect(ui.result(second.page)).toBeVisible();
  setPhase('r2:hidden', host, guest);
  await press(second, ui.rematch(second.page));
  await expect(ui.result(host.page)).toBeHidden();
  await expect(ui.result(guest.page)).toBeHidden();

  const hostSecret2 = await ownSecret(host.page);
  const guestSecret2 = await ownSecret(guest.page);
  const board2 = await boardIds(host.page);
  expect(board2).toHaveLength(24);
  expect(await boardIds(guest.page)).toEqual(board2);
  for (const p of [host, guest]) await expect(p.page.locator('[data-testid="board"] [data-flipped="true"]')).toHaveCount(0);
  for (const p of [host, guest]) expect(new URL(p.page.url()).searchParams.get('lobby')).toBe(code);

  const [mover, waiter] = await waitForTurn(host, guest);
  const waiterSecret = waiter === host ? hostSecret2 : guestSecret2;
  const [flipped, wrong] = board2.filter((c) => c !== hostSecret2 && c !== guestSecret2);
  await flip(mover, flipped);
  await host.rec.snapshot('r2-playing');
  await guest.rec.snapshot('r2-playing');
  await shots(info, '05-rematch-dealt', host, guest);

  setPhase('r2:over', host, guest);
  await finalGuess(mover, wrong);
  await expect(ui.result(mover.page)).toHaveAttribute('data-result', 'lose');
  await expect(ui.result(waiter.page)).toHaveAttribute('data-result', 'win');
  await expect(ui.opponentCard(mover.page)).toHaveAttribute('data-card-id', waiterSecret);
  await shots(info, '06-round-2-result', host, guest);

  await expectSecretHidden(host, 2, guestSecret2, hostSecret2, board2);
  await expectSecretHidden(guest, 2, hostSecret2, guestSecret2, board2);

  expect(host.errors, 'host browser errors').toEqual([]);
  expect(guest.errors, 'guest browser errors').toEqual([]);
});

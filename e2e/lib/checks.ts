import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, type TestInfo } from '@playwright/test';
import { describeLeaks, findLeaks } from './leak';
import type { Player } from './players';
import { boardIds, cardRef, ownSecret, press, ui } from './ui';

const count = (text: string, token: string) => text.split(token).length - 1;

/** Nothing `viewer` received or rendered during `phase` may identify `secret`. */
export async function expectSecretHidden(viewer: Player, round: number, secret: string, viewerSecret: string, board: string[]) {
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

/** A screenshot of the page at rest: waits until two captures in a row match, so fades and flips have finished. */
async function atRest(p: Player, timeout = 4000): Promise<Buffer> {
  const deadline = Date.now() + timeout;
  let last = await p.page.screenshot();
  while (Date.now() < deadline) {
    await p.page.waitForTimeout(300);
    const next = await p.page.screenshot();
    if (next.equals(last)) return next;
    last = next;
  }
  return last; // something loops forever (confetti): the latest frame will do
}

export async function shots(info: TestInfo, label: string, ...players: Player[]) {
  for (const p of players) {
    const path = info.outputPath('screenshots', `${label}-${p.who}.png`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, await atRest(p));
    await info.attach(`${label}-${p.who}`, { path, contentType: 'image/png' });
  }
}

export const setPhase = (phase: string, ...players: Player[]) => players.forEach((p) => (p.rec.phase = phase));


export type Deal = { code: string; board: string[]; hostSecret: string; guestSecret: string; safe: string[] };

/**
 * Host creates a lobby, guest joins by link, host picks the deck and starts. Recording phase becomes `r1:hidden`.
 * The turn timer is off unless `timer` gives its seconds, so a slow step in a test never loses the turn.
 */
export async function startMatch(host: Player, guest: Player, deck: { generation: string; wild?: boolean; timer?: number }): Promise<Deal> {
  await host.page.goto('/');
  await press(host, ui.createLobby(host.page));
  await expect(ui.lobbyCode(host.page)).toHaveText(/^[A-Z]{4}$/);
  const code = (await ui.lobbyCode(host.page).innerText()).trim();
  await guest.page.goto(`/?lobby=${code}`);
  await expect(ui.lobbyCode(guest.page)).toHaveText(code);

  await press(host, ui.generation(host.page, deck.generation));
  await expect(ui.generation(guest.page, deck.generation)).toHaveAttribute('aria-pressed', 'true');
  if (deck.wild) {
    await ui.wildToggle(host.page).check();
    await expect(ui.wildToggle(guest.page)).toBeChecked();
  }
  const timer = deck.timer ?? 0;
  await expect(ui.timerPicker(guest.page)).toHaveAttribute('data-seconds', '30');
  await press(host, ui.timerOption(host.page, timer));
  await expect(ui.timerPicker(guest.page)).toHaveAttribute('data-seconds', String(timer));
  setPhase('r1:hidden', host, guest);
  await press(host, ui.startGame(host.page));

  const hostSecret = await ownSecret(host.page);
  const guestSecret = await ownSecret(guest.page);
  const board = await boardIds(host.page);
  expect(await boardIds(guest.page), 'both players see the same board').toEqual(board);
  expect(board).toContain(hostSecret);
  expect(board).toContain(guestSecret);
  return { code, board, hostSecret, guestSecret, safe: board.filter((c) => c !== hostSecret && c !== guestSecret) };
}

export async function flippedIds(p: Player): Promise<string[]> {
  const ids = await p.page
    .locator('[data-testid="board"] [data-testid^="tile-"][data-flipped="true"]')
    .evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('tile-'.length)));
  return ids.sort();
}

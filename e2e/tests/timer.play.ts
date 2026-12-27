import { startMatch } from '../lib/checks';
import { expect, test, type Player } from '../lib/players';
import { expectGameLaidOut, press, ui, waitForTurn } from '../lib/ui';

test('turn timer: the host sets it, both players see it count down, and a turn that runs out passes', async ({ host, guest }, info) => {
  await startMatch(host, guest, { generation: 'blue', timer: 15 });
  const [mover, waiter] = await waitForTurn(host, guest);

  // Both screens show the same countdown, in the top bar, on desktop and on a phone.
  for (const p of [host, guest] as Player[]) {
    await expect(ui.turnClock(p.page)).toBeVisible();
    await expectGameLaidOut(p.page);
  }
  const seconds = async (p: Player) => Number(await ui.turnClock(p.page).getAttribute('data-seconds'));
  expect(Math.abs((await seconds(host)) - (await seconds(guest)))).toBeLessThanOrEqual(1);
  // the clock never holds still, so these are single frames rather than `shots`
  const snap = async (label: string) => {
    for (const p of [host, guest] as Player[]) await info.attach(`${label}-${p.who}`, { body: await p.page.screenshot(), contentType: 'image/png' });
  };
  await snap('timer-counting');

  // The last seconds turn red.
  await expect(ui.turnClock(mover.page)).toHaveAttribute('data-level', 'hot', { timeout: 20_000 });
  await expectGameLaidOut(guest.page);
  await snap('timer-last-seconds');

  // Nobody asks: the turn passes, and both players are told why.
  await expect(ui.timeUp(mover.page)).toBeVisible({ timeout: 10_000 });
  await expect(ui.timeUp(waiter.page)).toBeVisible();
  await snap('timer-time-up');
  await expect(ui.turnIndicator(waiter.page)).toHaveAttribute('data-turn', 'you');
  await expect(ui.turnIndicator(mover.page)).toHaveAttribute('data-turn', 'opponent');
  await expect(ui.timeUp(mover.page)).toBeHidden();
  await expect(ui.turnClock(waiter.page)).toHaveAttribute('data-level', 'calm');

  // The game goes on: the new mover asks, the answer comes back, and the clock is still running.
  await ui.questionInput(waiter.page).fill('Does your person wear glasses?');
  await press(waiter, ui.askQuestion(waiter.page));
  await press(mover, ui.answerYes(mover.page));
  await expect(ui.endTurn(waiter.page)).toBeVisible();
  await expect(ui.turnClock(waiter.page)).toBeVisible();
  for (const p of [host, guest] as Player[]) expect(p.errors, `${p.who} browser errors`).toEqual([]);
});

test('turn timer off: no clock is shown', async ({ host, guest }) => {
  await startMatch(host, guest, { generation: 'grey', timer: 0 });
  await waitForTurn(host, guest);
  await expect(ui.turnIndicator(host.page)).toBeVisible();
  await expect(ui.turnClock(host.page)).toHaveCount(0);
  await expect(ui.turnClock(guest.page)).toHaveCount(0);
});

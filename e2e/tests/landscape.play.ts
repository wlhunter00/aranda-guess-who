import { shots, startMatch } from '../lib/checks';
import { expect, test, type Player } from '../lib/players';
import { expectGameLaidOut, expectResultReachable, finalGuess, press, ui, waitForTurn } from '../lib/ui';

// iPhone Safari on its side, with the browser bars showing.
const LANDSCAPE = [
  { width: 874, height: 402 },
  { width: 844, height: 390 },
  // what is left of those once Safari's address bar and the notch insets are taken out
  { width: 750, height: 338 },
  { width: 720, height: 326 },
  // and the strip above the home bar, which Playwright has no inset for
  { width: 720, height: 313 },
];
const QUESTION = 'Does your person have brown hair and wear glasses most days?';

test.use({ guestViewport: LANDSCAPE[0], guestEngine: 'webkit' });

for (const generation of ['blue', 'red'] as const) {
  test(`landscape phone, ${generation} deck: board, panel and result screen all fit`, async ({ host, guest }, info) => {
    // Every size is checked on the same game, at each step where the panel is at its fullest.
    const atEachSize = async (label: string, check: () => Promise<void>) => {
      for (const size of LANDSCAPE) {
        // the phone is turned on its side mid-game, as a player would
        await guest.page.setViewportSize({ width: size.height, height: size.width });
        await expect(ui.board(guest.page)).toBeVisible();
        await guest.page.setViewportSize(size);
        await shots(info, `landscape-${generation}-${label}-${size.width}x${size.height}`, guest);
        await check();
      }
    };
    const game = () => expectGameLaidOut(guest.page);

    const deal = await startMatch(host, guest, { generation });
    let [mover] = await waitForTurn(host, guest);
    if (mover === guest) {
      // The guest's ask prompt, then hand the turn to the host so the guest gets a question to answer.
      await atEachSize('ask', game);
      await ui.questionInput(guest.page).fill(QUESTION);
      await press(guest, ui.askQuestion(guest.page));
      await press(host, ui.answerNo(host.page));
      await expect(ui.endTurn(guest.page)).toBeVisible();
      await atEachSize('answered', game);
      await press(guest, ui.endTurn(guest.page));
      await expect(ui.turnIndicator(host.page)).toHaveAttribute('data-turn', 'you');
    }
    await ui.questionInput(host.page).fill(QUESTION);
    await press(host, ui.askQuestion(host.page));
    await expect(ui.answerYes(guest.page)).toBeVisible();
    await atEachSize('question', game);
    await press(guest, ui.answerYes(guest.page));
    await press(host, ui.endTurn(host.page));
    await expect(ui.turnIndicator(guest.page)).toHaveAttribute('data-turn', 'you');
    await atEachSize('ask-turn', game);

    // A wrong guess: the guest loses and sees the result screen with Leave and Rematch.
    const wrong = deal.safe[0];
    await finalGuess(guest, wrong);
    await expect(ui.result(guest.page)).toHaveAttribute('data-result', 'lose');
    await atEachSize('result', () => expectResultReachable(guest.page));

    // Rematch from the landscape result screen starts a new round.
    await press(guest, ui.rematch(guest.page));
    await press(host, ui.rematch(host.page));
    await expect(ui.result(guest.page)).toBeHidden();
    for (const p of [host, guest] as Player[]) expect(p.errors, `${p.who} browser errors`).toEqual([]);
  });
}

test('landscape phone, turn timer on: the countdown fits the top bar at every size', async ({ host, guest }, info) => {
  await startMatch(host, guest, { generation: 'blue', timer: 90 });
  await waitForTurn(host, guest);
  for (const size of LANDSCAPE) {
    await guest.page.setViewportSize(size);
    await expect(ui.turnClock(guest.page)).toBeVisible();
    await expectGameLaidOut(guest.page);
    // the clock never holds still, so a single frame rather than `shots`
    await info.attach(`landscape-timer-${size.width}x${size.height}`, { body: await guest.page.screenshot(), contentType: 'image/png' });
  }
  for (const p of [host, guest] as Player[]) expect(p.errors, `${p.who} browser errors`).toEqual([]);
});

test('landscape phone, practice table: the buttons fit in the panel without a scroll', async ({ guest }, info) => {
  await guest.page.goto('/');
  await guest.page.getByTestId('practice').click();
  await expect(guest.page.getByTestId('mystery-card')).toBeVisible({ timeout: 15_000 });
  for (const size of LANDSCAPE) {
    await guest.page.setViewportSize(size);
    await shots(info, `landscape-practice-${size.width}x${size.height}`, guest);
    await expect(async () => {
      const spilled = await guest.page.evaluate(() => {
        const panel = document.querySelector('.panel')!.getBoundingClientRect();
        const wide = [...document.querySelectorAll('.panel .panel-status, .panel .panel-sub, .panel button')]
          .filter((e) => e.getBoundingClientRect().left < panel.left - 0.5 || e.getBoundingClientRect().right > panel.right + 0.5);
        const low = [...document.querySelectorAll('.panel .panel-actions button')]
          .filter((e) => e.getBoundingClientRect().bottom > Math.min(panel.bottom, innerHeight) + 0.5);
        const card = document.querySelector('.panel-secret')!.getBoundingClientRect();
        const onCard = [...document.querySelectorAll('.panel .panel-status, .panel .panel-sub, .panel button')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.top < card.bottom - 0.5 && r.bottom > card.top + 0.5 && r.left < card.right - 0.5 && r.right > card.left + 0.5;
        });
        return [...new Set([...wide, ...low, ...onCard])].map((e) => (e.textContent ?? '').trim());
      });
      expect(spilled).toEqual([]);
    }).toPass({ timeout: 5000 });
  }
});

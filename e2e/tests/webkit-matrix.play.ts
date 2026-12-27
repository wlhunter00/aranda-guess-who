import { shots, startMatch } from '../lib/checks';
import { expect, test } from '../lib/players';
import {
  expectFitsScreen,
  expectGameLaidOut,
  expectHeaderFits,
  expectPracticePanelFits,
  expectResultReachable,
  finalGuess,
  press,
  ui,
  waitForTurn,
} from '../lib/ui';

const VIEWPORTS = {
  portrait: { width: 390, height: 844 },
  landscape: { width: 844, height: 390 },
};
const QUESTION = 'Does your person have brown hair and wear glasses most days?';

test.use({ guestEngine: 'webkit' });

test.describe('webkit viewport matrix', () => {
  for (const [name, viewport] of Object.entries(VIEWPORTS)) {
    test.describe(`${name} (${viewport.width}x${viewport.height})`, () => {
      test.use({ guestViewport: viewport });

      test('Match: the board, question panel and result fit', async ({ host, guest }, info) => {
        const deal = await startMatch(host, guest, { generation: 'blue' });
        const [first, second] = await waitForTurn(host, guest);
        await expectHeaderFits(guest.page);
        await expectFitsScreen(guest.page);
        await expectGameLaidOut(guest.page);

        if (first === guest) {
          await ui.questionInput(first.page).fill(QUESTION);
          await press(first, ui.askQuestion(first.page));
          await press(second, ui.answerNo(second.page));
          await press(first, ui.endTurn(first.page));
        }
        await expect(ui.turnIndicator(host.page)).toHaveAttribute('data-turn', 'you');
        await ui.questionInput(host.page).fill(QUESTION);
        await press(host, ui.askQuestion(host.page));
        await expect(ui.answerYes(guest.page)).toBeVisible();
        await shots(info, 'match-question', guest);
        await expectGameLaidOut(guest.page);
        await press(guest, ui.answerYes(guest.page));
        await press(host, ui.endTurn(host.page));
        await expect(ui.turnIndicator(guest.page)).toHaveAttribute('data-turn', 'you');

        await finalGuess(guest, deal.safe[0]);
        await expect(ui.result(guest.page)).toHaveAttribute('data-result', 'lose');
        await expectResultReachable(guest.page);
        await shots(info, 'match-result', guest);
        expect(host.errors, 'host browser errors').toEqual([]);
        expect(guest.errors, 'guest browser errors').toEqual([]);
      });

      test('Practice: the board and panel controls fit', async ({ guest }, info) => {
        await guest.page.goto('/');
        await press(guest, guest.page.getByTestId('practice'));
        await expect(ui.mysteryCard(guest.page)).toBeVisible();
        await expectHeaderFits(guest.page);
        await expectFitsScreen(guest.page);
        await expectPracticePanelFits(guest.page);
        await shots(info, 'practice', guest);
        expect(guest.errors, 'guest browser errors').toEqual([]);
      });

      test('Reconnecting: the board and header fit during and after a drop', async ({ host, guest }, info) => {
        await startMatch(host, guest, { generation: 'blue' });
        const reconnecting = guest.page.getByText('Reconnecting…');
        const away = host.page.getByText(/is away/);
        expect(guest.errors, 'guest browser errors before disconnect').toEqual([]);
        await guest.drop();
        await expect(reconnecting).toBeVisible();
        await expect(away).toBeVisible();
        await shots(info, 'reconnecting', guest);
        await expectHeaderFits(guest.page);
        await expectFitsScreen(guest.page);
        await expectGameLaidOut(guest.page);

        await guest.restore();
        await expect(reconnecting).toHaveCount(0, { timeout: 30_000 });
        await expect(away).toHaveCount(0);
        await expectHeaderFits(guest.page);
        await expectGameLaidOut(guest.page);
        await shots(info, 'reconnected', guest);
        expect(host.errors, 'host browser errors').toEqual([]);
        expect(guest.errors.filter((error) => !/^console: WebSocket connection to .+ failed:/.test(error)),
          'guest browser errors other than failed WebSocket reconnect attempts').toEqual([]);
      });
    });
  }
});

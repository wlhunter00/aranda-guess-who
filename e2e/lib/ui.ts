import { expect, type Locator, type Page } from '@playwright/test';
import type { Player } from './players';
import type { CardRef } from './leak';
import cardsJson from '../../public/cards/cards.json' with { type: 'json' };

// Every hook the rig uses, in one place. They are `data-testid` attributes in the client.
const id = (page: Page, testId: string) => page.getByTestId(testId);

export const ui = {
  createLobby: (p: Page) => id(p, 'create-lobby'),
  joinCodeInput: (p: Page) => id(p, 'join-code-input'),
  joinLobby: (p: Page) => id(p, 'join-lobby'),
  lobbyCode: (p: Page) => id(p, 'lobby-code'),
  lobbyLink: (p: Page) => id(p, 'lobby-link'),
  generation: (p: Page, gen: string) => id(p, `generation-${gen}`),
  wildToggle: (p: Page) => id(p, 'wild-toggle'),
  timerPicker: (p: Page) => id(p, 'timer-picker'),
  timerOption: (p: Page, seconds: number) => id(p, `timer-${seconds}`),
  turnClock: (p: Page) => id(p, 'turn-clock'),
  timeUp: (p: Page) => id(p, 'time-up'),
  startGame: (p: Page) => id(p, 'start-game'),
  board: (p: Page) => id(p, 'board'),
  tiles: (p: Page) => p.locator('[data-testid="board"] [data-testid^="tile-"]'),
  tile: (p: Page, cardId: string) => id(p, `tile-${cardId}`),
  mysteryCard: (p: Page) => id(p, 'mystery-card'),
  turnIndicator: (p: Page) => id(p, 'turn-indicator'),
  questionInput: (p: Page) => id(p, 'question-input'),
  askQuestion: (p: Page) => id(p, 'ask-question'),
  answerYes: (p: Page) => id(p, 'answer-yes'),
  answerNo: (p: Page) => id(p, 'answer-no'),
  endTurn: (p: Page) => id(p, 'end-turn'),
  guessMode: (p: Page) => id(p, 'guess-mode'),
  confirmGuess: (p: Page) => id(p, 'confirm-guess'),
  result: (p: Page) => id(p, 'result'),
  opponentCard: (p: Page) => id(p, 'opponent-card'),
  rematch: (p: Page) => id(p, 'rematch'),
  home: (p: Page) => p.getByRole('button', { name: 'Home' }),
};

const imgById = new Map<string, string>(
  Object.values(cardsJson as Record<string, { id: string; img: string }[]>)
    .flat()
    .map((c) => [c.id, c.img]),
);
export const cardRef = (cardId: string): CardRef => ({ id: cardId, aliases: [imgById.get(cardId) ?? ''].filter(Boolean) });

export async function boardIds(page: Page): Promise<string[]> {
  const ids = await ui.tiles(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('tile-'.length)));
  return ids;
}

/** The player's own mystery card, read from their own screen (after the reveal settles). */
export async function ownSecret(page: Page): Promise<string> {
  const card = ui.mysteryCard(page);
  // The reveal overlay dismisses on a tap or by itself after a few seconds.
  await expect(async () => {
    if (!(await card.isVisible())) await page.mouse.click(5, 5).catch(() => {});
    await expect(card).toHaveAttribute('data-card-id', /.+/, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  return (await card.getAttribute('data-card-id'))!;
}

export async function waitForTurn(a: Player, b: Player): Promise<[Player, Player]> {
  await expect(ui.turnIndicator(a.page)).toHaveAttribute('data-turn', /you|opponent/);
  const turn = await ui.turnIndicator(a.page).getAttribute('data-turn');
  const [mover, other] = turn === 'you' ? [a, b] : [b, a];
  await expect(ui.turnIndicator(mover.page)).toHaveAttribute('data-turn', 'you');
  await expect(ui.turnIndicator(other.page)).toHaveAttribute('data-turn', 'opponent');
  return [mover, other];
}

/** Tap on a touch screen, click otherwise. */
export async function press(p: Player, target: Locator) {
  await target.scrollIntoViewIfNeeded();
  if (p.who === 'guest') await target.tap();
  else await target.click();
}

export async function flip(p: Player, cardId: string) {
  const t = ui.tile(p.page, cardId);
  await press(p, t);
  await expect(t).toHaveAttribute('data-flipped', 'true');
}

/** One full question turn: ask, answer, flip some tiles, pass the turn. */
export async function questionTurn(asker: Player, answerer: Player, text: string, yes: boolean, flips: string[]) {
  await ui.questionInput(asker.page).fill(text);
  await press(asker, ui.askQuestion(asker.page));
  await expect(answerer.page.getByText(text).first()).toBeVisible();
  await press(answerer, yes ? ui.answerYes(answerer.page) : ui.answerNo(answerer.page));
  for (const c of flips) await flip(asker, c);
  await press(asker, ui.endTurn(asker.page));
  await expect(ui.turnIndicator(answerer.page)).toHaveAttribute('data-turn', 'you');
  await expect(ui.turnIndicator(asker.page)).toHaveAttribute('data-turn', 'opponent');
}

export async function finalGuess(guesser: Player, cardId: string) {
  await press(guesser, ui.guessMode(guesser.page));
  await press(guesser, ui.tile(guesser.page, cardId));
  await press(guesser, ui.confirmGuess(guesser.page));
}

/** Phone layout, once the deal animation settles: nothing spills sideways and every tile is big enough to tap. */
export async function expectFitsScreen(page: Page, minTile = 40) {
  await expect(() => fitsScreen(page, minTile)).toPass({ timeout: 5000 });
}

async function fitsScreen(page: Page, minTile: number) {
  const m = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid="board"] [data-testid^="tile-"]')].map((e) => e.getBoundingClientRect());
    return {
      vw: document.documentElement.clientWidth,
      sw: document.documentElement.scrollWidth,
      minW: Math.min(...tiles.map((r) => r.width)),
      minH: Math.min(...tiles.map((r) => r.height)),
      left: Math.min(...tiles.map((r) => r.left)),
      right: Math.max(...tiles.map((r) => r.right)),
    };
  });
  expect(m.sw, 'page scrolls sideways').toBeLessThanOrEqual(m.vw + 1);
  expect(m.left, 'tile off the left edge').toBeGreaterThanOrEqual(-1);
  expect(m.right, 'tile off the right edge').toBeLessThanOrEqual(m.vw + 1);
  expect(Math.min(m.minW, m.minH), 'tile too small to tap').toBeGreaterThanOrEqual(minTile);
}

/** The top bar's logo, pills and buttons sit side by side or stacked, never on top of each other, and no pill is cut off by the bar. */
export async function expectHeaderFits(page: Page) {
  await expect(async () => {
    const m = await page.evaluate(() => {
      const bar = document.querySelector('.topbar')!;
      const parts = [...bar.querySelectorAll('.topbar-logo, .pill, .icon-btn')].map((e) => ({ name: (e.textContent || e.getAttribute('aria-label') || '').trim(), r: e.getBoundingClientRect() }));
      const overlaps: string[] = [];
      for (let i = 0; i < parts.length; i++)
        for (let j = i + 1; j < parts.length; j++) {
          const [a, b] = [parts[i].r, parts[j].r];
          if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlaps.push(`${parts[i].name} / ${parts[j].name}`);
        }
      const outside = parts.filter((p) => p.r.left < -0.5 || p.r.right > document.documentElement.clientWidth + 0.5).map((p) => p.name);
      return { overlaps, outside };
    });
    expect(m.overlaps, 'top bar items overlap').toEqual([]);
    expect(m.outside, 'top bar items off screen').toEqual([]);
  }).toPass({ timeout: 5000 });
}

/** The game screen in any layout: the top bar, the board and the panel do not cover each other, every tile is whole and
 *  on screen, and inside the panel the player's card does not cover the text and controls, which can all be reached. */
export async function expectGameLaidOut(page: Page) {
  await expect(async () => {
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const box = (e: Element) => e.getBoundingClientRect();
      const hit = (a: DOMRect, b: DOMRect) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const panelEl = document.querySelector('.panel')!;
      const [bar, panel] = [box(document.querySelector('.topbar')!), box(panelEl)];
      const barParts = [...document.querySelectorAll('.topbar-logo, .topbar .pill, .topbar .icon-btn')].map(box);
      for (const t of document.querySelectorAll('[data-testid="board"] [data-testid^="tile-"]')) {
        const r = box(t);
        const name = t.getAttribute('data-testid');
        if (r.top < bar.bottom - 0.5 || barParts.some((b) => hit(r, b))) out.push(`${name} under the top bar`);
        if (hit(r, panel)) out.push(`${name} under the panel`);
        if (r.left < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) out.push(`${name} off screen`);
      }
      const clock = document.querySelector('[data-testid="turn-clock"]');
      if (clock) {
        const r = box(clock);
        if (r.width < 18) out.push('turn clock too small to read');
        if (r.left < -0.5 || r.right > vw + 0.5 || r.top < -0.5 || r.bottom > bar.bottom + 0.5) out.push('turn clock outside the top bar');
        if ([...document.querySelectorAll('.topbar-logo, .topbar .icon-btn, .topbar .status-pill')].some((e) => hit(r, box(e)))) out.push('turn clock over another part of the top bar');
      }
      const card = box(document.querySelector('[data-testid="mystery-card"]')!);
      const parts = [...document.querySelectorAll('.panel-state > *, .panel-count')];
      for (const e of [...document.querySelectorAll('.panel-actions, .panel-count')]) {
        if (box(e).bottom > Math.min(panel.bottom, vh) + 0.5) out.push(`"${(e.textContent ?? '').trim().slice(0, 30)}" needs a scroll`);
      }
      // anything a scroll of the panel cannot bring into view is lost
      panelEl.scrollTop = panelEl.scrollHeight;
      for (const e of parts) {
        const r = box(e);
        const text = (e.textContent ?? '').trim().slice(0, 30);
        if (r.height > 0 && hit(r, box(document.querySelector('[data-testid="mystery-card"]')!))) out.push(`"${text}" under the mystery card`);
        if (r.bottom > Math.min(panel.bottom, vh) + 0.5 || r.right > vw + 0.5) out.push(`"${text}" cut off`);
      }
      panelEl.scrollTop = 0;
      if (card.top < panel.top - 0.5 || card.left < panel.left - 0.5 || card.right > panel.right + 0.5) out.push('mystery card outside the panel');
      return out;
    });
    expect(problems).toEqual([]);
  }).toPass({ timeout: 5000 });
}

export async function expectPracticePanelFits(page: Page) {
  await expect(async () => {
    const spilled = await page.evaluate(() => {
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

/** The result screen: its title, the revealed card and every button are on screen, or a scroll of the screen reaches them. */
export async function expectResultReachable(page: Page) {
  await expect(async () => {
    const problems = await page.evaluate(() => {
      const out: string[] = [];
      const overlay = document.querySelector('[data-testid="result"]')!;
      const vh = document.documentElement.clientHeight;
      const vw = document.documentElement.clientWidth;
      for (const e of overlay.querySelectorAll('.result-title, [data-testid="opponent-card"], button, .overlay-next')) {
        e.scrollIntoView({ block: 'nearest' });
        const r = e.getBoundingClientRect();
        if (r.top < -0.5 || r.bottom > vh + 0.5 || r.left < -0.5 || r.right > vw + 0.5) out.push(`${(e.textContent ?? '').trim().slice(0, 30) || e.className} off screen`);
      }
      overlay.scrollTop = 0;
      return out;
    });
    expect(problems).toEqual([]);
  }).toPass({ timeout: 5000 });
}

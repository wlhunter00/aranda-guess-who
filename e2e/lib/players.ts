import { test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { Recorder } from './recorder';

export type Player = {
  who: 'host' | 'guest';
  context: BrowserContext;
  page: Page;
  rec: Recorder;
  errors: string[];
};

const DESKTOP = { viewport: { width: 1280, height: 800 } };
// A phone-size touch screen (iPhone 13 metrics) on the same Chromium build.
const PHONE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
};

async function open(browser: Browser, who: Player['who'], options: object, videoDir: string): Promise<Player> {
  // Each player gets a separate context: separate storage, like two different devices.
  const context = await browser.newContext({
    ...options,
    reducedMotion: process.env.REDUCED_MOTION ? 'reduce' : 'no-preference',
    recordVideo: { dir: videoDir },
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console: ${m.text()}`);
  });
  return { who, context, page, rec: new Recorder(who, page), errors };
}

/** `host` is a laptop-size browser, `guest` a phone-size touch browser. */
export const test = base.extend<{ host: Player; guest: Player }>({
  host: async ({ browser }, use, info) => {
    const p = await open(browser, 'host', DESKTOP, info.outputPath('video-host'));
    await use(p);
    await p.context.close();
    const v = await p.page.video()?.path();
    if (v) await info.attach('host-video', { path: v, contentType: 'video/webm' });
  },
  guest: async ({ browser }, use, info) => {
    const p = await open(browser, 'guest', PHONE, info.outputPath('video-guest'));
    await use(p);
    await p.context.close();
    const v = await p.page.video()?.path();
    if (v) await info.attach('guest-video', { path: v, contentType: 'video/webm' });
  },
});

export { expect } from '@playwright/test';

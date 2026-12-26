import { test as base, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { Recorder } from './recorder';

export type Player = {
  who: 'host' | 'guest';
  context: BrowserContext;
  page: Page;
  rec: Recorder;
  errors: string[];
  /** Cuts the network: open sockets die and new connections fail until `restore`. */
  drop: () => Promise<void>;
  restore: () => Promise<void>;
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
  // Going offline does not end a WebSocket that is already open, so those are closed by hand.
  await context.addInitScript(() => {
    const open = new Set<WebSocket>();
    const Real = window.WebSocket;
    class Tracked extends Real {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        open.add(this);
        this.addEventListener('close', () => open.delete(this));
      }
    }
    window.WebSocket = Tracked;
    (window as unknown as { __dropSockets: () => void }).__dropSockets = () => open.forEach((ws) => ws.close());
  });
  const drop = async () => {
    await context.setOffline(true);
    await page.evaluate(() => (window as unknown as { __dropSockets: () => void }).__dropSockets());
  };
  return { who, context, page, rec: new Recorder(who, page), errors, drop, restore: () => context.setOffline(false) };
}

/** `host` is a laptop-size browser, `guest` a phone-size touch browser. `guestViewport` turns the phone on its side. */
export const test = base.extend<{ host: Player; guest: Player; guestViewport: { width: number; height: number }; guestEngine: 'chromium' | 'webkit' }>({
  guestEngine: ['chromium', { option: true }],
  guestViewport: [PHONE.viewport, { option: true }],
  host: async ({ browser }, use, info) => {
    const p = await open(browser, 'host', DESKTOP, info.outputPath('video-host'));
    await use(p);
    await p.context.close();
    const v = await p.page.video()?.path();
    if (v) await info.attach('host-video', { path: v, contentType: 'video/webm' });
  },
  guest: async ({ browser, playwright, guestViewport, guestEngine }, use, info) => {
    // WebKit is the engine behind iPhone Safari, which lays some things out differently from Chromium.
    const own = guestEngine === 'webkit' ? await playwright.webkit.launch() : null;
    const p = await open(own ?? browser, 'guest', { ...PHONE, viewport: guestViewport }, info.outputPath('video-guest'));
    await use(p);
    await p.context.close();
    const v = await p.page.video()?.path();
    if (v) await info.attach('guest-video', { path: v, contentType: 'video/webm' });
    await own?.close();
  },
});

export { expect } from '@playwright/test';

import type { Page } from '@playwright/test';
import type { Captured } from './leak';

/** Records everything the server sends to one browser: WebSocket frames and HTTP bodies. */
export class Recorder {
  readonly records: Captured[] = [];
  phase = 'setup';
  private pending: Promise<unknown>[] = [];

  constructor(readonly who: string, private page: Page) {
    page.on('websocket', (ws) => {
      ws.on('framereceived', (f) => {
        const text = typeof f.payload === 'string' ? f.payload : f.payload.toString('utf8');
        this.records.push({ who, kind: 'ws', source: ws.url(), text, phase: this.phase });
      });
    });
    page.on('response', (res) => {
      const type = res.headers()['content-type'] ?? '';
      if (!/json|text|javascript|xml/.test(type)) return;
      const phase = this.phase;
      this.pending.push(
        res
          .text()
          .then((text) => this.records.push({ who, kind: 'http', source: res.url(), text, phase }))
          .catch(() => {}),
      );
    });
  }

  /** Snapshot what the page itself holds: rendered DOM and web storage. */
  async snapshot(label: string) {
    const html = await this.page.content();
    this.records.push({ who: this.who, kind: 'dom', source: label, text: html, phase: this.phase });
    const storage = await this.page.evaluate(() =>
      JSON.stringify({ local: { ...localStorage }, session: { ...sessionStorage }, cookie: document.cookie }),
    );
    this.records.push({ who: this.who, kind: 'storage', source: label, text: storage, phase: this.phase });
  }

  async settle() {
    await Promise.all(this.pending);
  }

  during(prefix: string): Captured[] {
    return this.records.filter((r) => r.phase.startsWith(prefix));
  }

  wsCount(): number {
    return this.records.filter((r) => r.kind === 'ws').length;
  }
}

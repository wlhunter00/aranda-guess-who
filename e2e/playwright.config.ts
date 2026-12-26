import { defineConfig } from '@playwright/test';

// By default the rig builds the client and serves it with the lobby server through
// `wrangler dev` (the same worker that ships). Set BASE_URL to test a running copy instead.
const PORT = Number(process.env.PORT ?? 8787);
const baseURL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './tests',
  // Not *.spec.ts or *.test.ts, so the root Vitest run does not pick these up.
  testMatch: '**/*.play.ts',
  outputDir: './test-results',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: { baseURL, trace: 'retain-on-failure' },
  webServer: process.env.BASE_URL
    ? undefined
    : {
        command: `npm run build && npx wrangler dev --port ${PORT}`,
        cwd: '..',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 180_000,
        stdout: 'ignore',
        stderr: 'pipe',
      },
});

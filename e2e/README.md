# Two-player playtest

Playwright drives a host (desktop) and a guest (phone size, touch) in separate browser contexts through a full game: create a lobby, join by link, play a match to a win, rematch in the same lobby, and lose on a wrong guess. Throughout, it records every WebSocket frame, HTTP body, DOM snapshot and stored value each browser receives and fails if the opponent's secret card shows up before the result.

```
npm ci            # in the repo root
cd e2e && npm ci && npx playwright install chromium
npm test          # builds the client and serves it with `wrangler dev`
BASE_URL=https://… npm test   # or test a running copy
```

Videos of both players, screenshots and the HTML report land in `test-results/` and `playwright-report/`. The rig finds everything through the `data-testid` hooks listed in `lib/ui.ts`.

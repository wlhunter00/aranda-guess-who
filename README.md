# aranda-guess-who
Online 1v1 Guess Who with the Aranda family cards

## Card assets

- `public/cards/<batch>/<name>.jpg`: one 360x460 portrait per card, for the grey, red, yellow and blue batches (24 each) and the two wild cards (Will, Lenox).
- `public/cards/cards.json`: id, display name and image path of every card, per batch, in printed order.
- `source/`: the original card-sheet PDFs.
- `scripts/extract_cards.py`: regenerates `public/cards/` from the PDFs.

## Running it

```
npm install
npm run dev          # client on http://localhost:5173 (proxies /parties to the worker)
npm run dev:server   # Cloudflare worker (lobby server) on http://localhost:8787
npm run build        # type-check and build the client into dist/
npm start            # worker serving dist/ and the lobby server on one port
npm test             # rule tests
npm run test:match   # two scripted clients play full matches against a local worker
```

- `src/`: React client (board, card flips, screens).
- `shared/`: code used by both client and server (`cards.ts`: decks per generation; `protocol.ts`: lobby messages).
- `party/server.ts`: Cloudflare worker entry and the `Lobby` room (one Durable Object per lobby code, via PartyServer). It holds the game, and each player is only ever sent the view for their own seat, so the opponent's mystery card never reaches the browser before the result.
- `party/game.ts`: the rules as pure functions (join, turns, questions and answers, final guess, rematch, leave), tested in `party/game.test.ts`.
- `shared/protocol.ts`: the messages between client and lobby server, and how to connect.

## Deploying

- The client deploys to Vercel from `main` (`vercel.json`); pull requests get preview deployments.
- The lobby server is a Cloudflare worker (`wrangler.jsonc`), live at `aranda-guess-who.wlhunter00.workers.dev`. Vercel does not serve it, so set `VITE_LOBBY_HOST` in the Vercel project to the worker's host (no scheme) and redeploy; `src/lobbyHost.ts` falls back to the page's own host when it is unset.
- The live worker is the lobby server only: it has no client files, and answers 404 outside `/parties/*`. `npx wrangler deploy` (after `npm run build`) uploads the client with it as well.
- `LOBBY_SERVER=wss://aranda-guess-who.wlhunter00.workers.dev npm run test:match` plays the scripted matches against the live server.

## Sounds

- `public/sounds/`: twelve effects as mp3 (`flip`, `unflip`, `deal`, `select`, `question`, `yes`, `no`, `turn`, `reveal`, `win`, `lose`, `click`) and an optional 21 second music loop (`music.webm`, with `music.mp3` as fallback). About 500 KB in total, 120 KB without the music.
- `src/sound.ts`: `play(name, rate?)`, `setMuted` / `useMuted`, `setMusic` / `useMusic`, `preloadSounds`. Nothing plays or starts the audio system until the first tap or key press; mute and the music choice are remembered. Music is off by default.
- `sounds.html`: open `http://localhost:5173/sounds.html` under `npm run dev` to play every sound.
- `npm run sounds` regenerates the files with `scripts/make_sounds.py` (needs Python with numpy and scipy, and ffmpeg). All sounds are synthesized; none are recordings.

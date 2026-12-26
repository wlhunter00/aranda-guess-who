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
```

- `src/`: React client (board, card flips, screens).
- `shared/`: code used by both client and server (`cards.ts`: decks per generation).
- `party/server.ts`: Cloudflare worker entry.

## Sounds

- `public/sounds/`: twelve effects as mp3 (`flip`, `unflip`, `deal`, `select`, `question`, `yes`, `no`, `turn`, `reveal`, `win`, `lose`, `click`) and an optional 21 second music loop (`music.webm`, with `music.mp3` as fallback). About 500 KB in total, 120 KB without the music.
- `src/sound.ts`: `play(name, rate?)`, `setMuted` / `useMuted`, `setMusic` / `useMusic`, `preloadSounds`. Nothing plays or starts the audio system until the first tap or key press; mute and the music choice are remembered. Music is off by default.
- `sounds.html`: open `http://localhost:5173/sounds.html` under `npm run dev` to play every sound.
- `npm run sounds` regenerates the files with `scripts/make_sounds.py` (needs Python with numpy and scipy, and ffmpeg). All sounds are synthesized; none are recordings.

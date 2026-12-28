# Aranda Faces (iOS)

The native SwiftUI client. It plays on the same lobby server as the web game, so a phone and a browser can share a lobby.

Open `GuessWho.xcodeproj` and run the `GuessWho` scheme in a simulator. No signing team is set yet.

```sh
# unit tests
xcodebuild test -project GuessWho.xcodeproj -scheme GuessWho -destination 'platform=iOS Simulator,name=iPhone 17'
# a real match against the lobby server: the app hosts through its UI, the test plays the guest
xcodebuild test -project GuessWho.xcodeproj -scheme GuessWhoMatch -destination 'platform=iOS Simulator,name=iPhone 17'
```

`LOBBY_SERVER=ws://localhost:8787` in the scheme's environment points the app at `npm run dev:server`.

## Where things live

| Path | What it is |
|---|---|
| `GuessWho/Model/LobbyProtocol.swift` | Swift mirror of `shared/protocol.ts`. Change the two together, including `protocolVersion`. |
| `GuessWho/Model/Cards.swift` | Card catalog and portraits, read from `public/cards/` (bundled as `cards/`, one copy in the repo). |
| `GuessWho/Net/LobbyConnection.swift` | One WebSocket: connect, reconnect with backoff, keepalive, stop on a final close. |
| `GuessWho/Net/LobbyStore.swift` | The state every screen reads: the latest per-player snapshot, link state, create/join/send/leave. |
| `GuessWho/Net/LobbyConfig.swift` | Server origin, socket URL, and the player id and lobby remembered between launches. |
| `GuessWho/App/RootView.swift` | Picks the screen from the snapshot's phase. |
| `GuessWho/Screens/Home/` | Name, create, join by code, rejoin. |
| `GuessWho/Screens/Lobby/` | Waiting room: code, players, generation, wild cards, deal. |
| `GuessWho/Screens/Game/` | The match: lays out the board, mystery card and panel. |
| `GuessWho/Screens/Board/` | The tile grid and the mystery card. |
| `GuessWho/Screens/Panel/` | Ask, answer, end turn, final guess. |
| `GuessWho/Screens/Result/` | Winner, both mystery cards, rematch, leave. |

Source folders are synced with the file system, so adding a Swift file needs no project change. `project.yml` is the
source of the project file: after changing targets or build settings, run `xcodegen` in this folder and commit both.

The app sends the lobby server only what the web client sends, and has no analytics or crash reporting. Keep "Guess Who"
out of the app name, icon and in-app title (see `docs/app-store-connect.md`). The icon is copied from `assets/ios/`.

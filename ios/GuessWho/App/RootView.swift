import SwiftUI

/// Picks the screen from the lobby snapshot. Each screen takes the snapshot it needs as a plain
/// value and reaches the server through `LobbyStore.send`, so they can be built separately.
struct RootView: View {
    @Environment(LobbyStore.self) private var store

    var body: some View {
        Group {
            if !store.inLobby {
                NavigationStack { HomeScreen() }
            } else if let view = store.view {
                switch view.phase {
                case .lobby:
                    LobbyScreen(view: view)
                case .playing:
                    if let game = view.game { GameScreen(view: view, game: game) }
                case .finished:
                    if let game = view.game, let result = game.result {
                        ResultScreen(view: view, game: game, result: result)
                    }
                }
            } else {
                ConnectingScreen()
            }
        }
        .safeAreaInset(edge: .top, spacing: 0) {
            if store.inLobby, store.view != nil, store.link != .open {
                LinkBanner()
            }
        }
    }
}

/// Shown between asking for a lobby and the first snapshot.
struct ConnectingScreen: View {
    @Environment(LobbyStore.self) private var store

    var body: some View {
        VStack(spacing: 16) {
            ProgressView()
            Text(store.link == .reconnecting ? "Reconnecting…" : "Connecting…")
            Button("Cancel") { store.leave() }
        }
    }
}

/// Shown over any lobby screen while the link is down.
struct LinkBanner: View {
    var body: some View {
        Text("Reconnecting…")
            .font(.footnote.weight(.semibold))
            .frame(maxWidth: .infinity)
            .padding(.vertical, 6)
            .background(.yellow)
            .foregroundStyle(.black)
            .accessibilityIdentifier("link-banner")
    }
}

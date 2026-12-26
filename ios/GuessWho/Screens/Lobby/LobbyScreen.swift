import SwiftUI

/// Waiting room: the code to share, who is seated, the host's board settings, and Start.
struct LobbyScreen: View {
    @Environment(LobbyStore.self) private var store
    let view: LobbyView

    private var isHost: Bool { view.you == .host }
    private var bothSeated: Bool { view.players.host != nil && view.players.guest != nil }

    var body: some View {
        Form {
            Section("Lobby code") {
                Text(view.code)
                    .font(.system(size: 44, weight: .bold, design: .monospaced))
                    .frame(maxWidth: .infinity)
                    .accessibilityIdentifier("lobby-code")
                ShareLink("Share the link", item: LobbyConfig.shareURL(code: view.code))
            }

            Section("Players") {
                ForEach(Seat.allCases, id: \.self) { seat in
                    PlayerRow(seat: seat, player: view.players[seat], isYou: seat == view.you)
                }
            }

            Section("Board") {
                GenerationPicker(settings: view.settings, editable: isHost) { store.send($0) }
            }

            Section {
                if isHost {
                    Button("Deal the cards") { store.send(.start) }
                        .disabled(!bothSeated)
                        .accessibilityIdentifier("start-button")
                } else {
                    Text("Waiting for the host to deal.")
                        .foregroundStyle(.secondary)
                }
                Button("Leave", role: .destructive) { store.leave() }
                    .accessibilityIdentifier("leave-button")
            }
        }
    }
}

struct PlayerRow: View {
    let seat: Seat
    let player: PlayerView?
    let isYou: Bool

    var body: some View {
        HStack {
            Text(player?.name ?? "Waiting for a player…")
                .foregroundStyle(player == nil ? .secondary : .primary)
            if isYou { Text("(you)").foregroundStyle(.secondary) }
            Spacer()
            if let player, !player.connected {
                Text("away").font(.footnote).foregroundStyle(.orange)
            }
            Text(seat == .host ? "Host" : "Guest").font(.footnote).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("player-\(seat.rawValue)")
    }
}

/// The generation and the wild cards switch. Read-only for the guest. Also used after a game,
/// where the host can change the next game's board.
struct GenerationPicker: View {
    let settings: LobbySettings
    let editable: Bool
    let send: (ClientMessage) -> Void

    var body: some View {
        Picker("Generation", selection: Binding(
            get: { settings.generation },
            set: { send(.configure(generation: $0)) }
        )) {
            ForEach(Generation.allCases) { generation in
                Text(generation.label).tag(generation)
                    .accessibilityIdentifier("generation-\(generation.rawValue)")
            }
        }
        .pickerStyle(.segmented)
        .disabled(!editable)
        .accessibilityIdentifier("generation-picker")

        Toggle("Wild cards (Will and Lenox)", isOn: Binding(
            get: { settings.wildCards },
            set: { send(.configure(wildCards: $0)) }
        ))
        .disabled(!editable)
        .accessibilityIdentifier("wild-toggle")
    }
}

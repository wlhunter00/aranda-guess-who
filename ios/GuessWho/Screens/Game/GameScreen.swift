import SwiftUI

/// The match: top bar, board, and the question and guess panel with your mystery card.
/// Owns only the "picking a final guess" state; everything else comes from the snapshot.
struct GameScreen: View {
    @Environment(LobbyStore.self) private var store
    let view: LobbyView
    let game: GameView

    @State private var guessing = false
    @State private var guessPick: CardId?
    @State private var confirmLeave = false

    private var canGuess: Bool { game.turn == view.you && game.step == .ask }

    var body: some View {
        VStack(spacing: 8) {
            GameTopBar(view: view, game: game) { confirmLeave = true }

            BoardView(
                cards: game.cards,
                flipped: Set(game.myFlipped),
                selected: guessing ? guessPick : nil
            ) { id in
                if guessing {
                    guessPick = id
                } else {
                    store.send(.flip(cardId: id, down: !game.myFlipped.contains(id)))
                }
            }

            HStack(alignment: .top, spacing: 12) {
                MysteryCardView(cardId: game.mySecret)
                TurnPanel(view: view, game: game, guessing: $guessing, guessPick: $guessPick) { store.send($0) }
            }
            .padding(.horizontal, 12)
            .padding(.bottom, 8)
        }
        .onChange(of: canGuess) { _, allowed in
            if !allowed { guessing = false; guessPick = nil }
        }
        .confirmationDialog("Leave the game? You will forfeit.", isPresented: $confirmLeave, titleVisibility: .visible) {
            Button("Forfeit and leave", role: .destructive) { store.leave() }
        }
    }
}

/// Whose turn it is, the opponent, and the way out.
struct GameTopBar: View {
    let view: LobbyView
    let game: GameView
    let onLeave: () -> Void

    var body: some View {
        HStack {
            Button("Leave", action: onLeave)
                .accessibilityIdentifier("leave-button")
            Spacer()
            VStack(spacing: 0) {
                Text(game.turn == view.you ? "Your turn" : "\(view.opponent?.name ?? "Opponent")'s turn")
                    .font(.headline)
                    .accessibilityIdentifier("turn-label")
                if let opponent = view.opponent {
                    Text("\(opponent.name): \(game.cards.count - opponent.flippedCount) cards up\(opponent.connected ? "" : " · away")")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
            Spacer()
            Text(view.code).font(.footnote.monospaced()).foregroundStyle(.secondary)
        }
        .padding(.horizontal, 12)
        .padding(.top, 4)
    }
}

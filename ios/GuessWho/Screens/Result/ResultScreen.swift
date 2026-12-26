import SwiftUI

/// After the game: who won and why, both mystery cards, rematch or leave.
struct ResultScreen: View {
    @Environment(LobbyStore.self) private var store
    let view: LobbyView
    let game: GameView
    let result: GameResult

    private var won: Bool { result.winner == view.you }
    private var opponentName: String { view.opponent?.name ?? "Your opponent" }

    private var reason: String {
        switch (result.reason, won) {
        case (.correctGuess, true): "You guessed \(opponentName)'s card."
        case (.correctGuess, false): "\(opponentName) guessed your card."
        case (.wrongGuess, true): "\(opponentName) guessed wrong."
        case (.wrongGuess, false): "Your guess was wrong."
        case (.forfeit, true): "Your opponent left the game."
        case (.forfeit, false): "You left the game."
        }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 20) {
                Text(won ? "You win!" : "You lose")
                    .font(.largeTitle.bold())
                    .accessibilityIdentifier("result-title")
                Text(reason).foregroundStyle(.secondary)

                HStack(spacing: 24) {
                    secret(title: "Your card", cardId: result.secrets[view.you])
                    secret(title: "Their card", cardId: result.secrets[view.you.other])
                }

                if view.opponent != nil {
                    if view.you == .host {
                        VStack { GenerationPicker(settings: view.settings, editable: true) { store.send($0) } }
                    }
                    if view.me?.wantsRematch == true {
                        Text("Waiting for \(opponentName) to accept the rematch.")
                            .foregroundStyle(.secondary)
                    } else {
                        Button(view.opponent?.wantsRematch == true ? "Accept rematch" : "Rematch") { store.send(.rematch) }
                            .buttonStyle(.borderedProminent)
                            .accessibilityIdentifier("rematch-button")
                    }
                }
                Button("Leave", role: .destructive) { store.leave() }
                    .accessibilityIdentifier("leave-button")
            }
            .padding()
        }
    }

    private func secret(title: String, cardId: CardId) -> some View {
        VStack(spacing: 4) {
            CardPortrait(cardId: cardId).frame(height: 160)
            Text(CardCatalog.shared.name(cardId)).font(.headline)
            Text(title).font(.caption).foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier(title == "Your card" ? "result-my-card" : "result-their-card")
        .accessibilityLabel("\(title): \(CardCatalog.shared.name(cardId))")
    }
}

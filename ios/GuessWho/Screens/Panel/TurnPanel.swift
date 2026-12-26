import SwiftUI

/// The question and guess panel: what you can do at this step of the turn.
///   ask, your turn: type a question (optional) and ask, or pick a card for a final guess
///   answer: the opponent of the turn player answers yes or no
///   review, your turn: see the answer, flip tiles on the board, then end the turn
struct TurnPanel: View {
    let view: LobbyView
    let game: GameView
    /// True while the board is being used to pick a final guess.
    @Binding var guessing: Bool
    @Binding var guessPick: CardId?
    /// False when the link is down and the move was not sent.
    let send: (ClientMessage) -> Bool

    @State private var questionText = ""

    private var myTurn: Bool { game.turn == view.you }
    private var opponentName: String { view.opponent?.name ?? "Opponent" }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            switch (game.step, myTurn) {
            case (.ask, true):
                if guessing { guessControls } else { askControls }
            case (.ask, false):
                status("\(opponentName) is thinking of a question.")
            case (.answer, true):
                status("Waiting for \(opponentName) to answer.")
                questionLine
            case (.answer, false):
                questionLine
                HStack {
                    Button("Yes") { _ = send(.answer(yes: true)) }
                        .accessibilityIdentifier("answer-yes")
                    Button("No") { _ = send(.answer(yes: false)) }
                        .accessibilityIdentifier("answer-no")
                }
                .buttonStyle(.borderedProminent)
            case (.review, true):
                questionLine
                answerLine
                Button("End turn") { _ = send(.endTurn) }
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("end-turn")
            case (.review, false):
                questionLine
                answerLine
                status("\(opponentName) is flipping tiles.")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    @ViewBuilder private var askControls: some View {
        TextField("Ask a yes or no question", text: $questionText)
            .textFieldStyle(.roundedBorder)
            .onChange(of: questionText) { _, value in
                questionText = LobbyRules.clamp(value, to: LobbyRules.maxQuestionLength)
            }
            .accessibilityIdentifier("question-field")
        HStack {
            Button(questionText.isEmpty ? "Asked out loud" : "Ask") {
                if send(.ask(text: questionText.isEmpty ? nil : questionText)) { questionText = "" }
            }
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("ask-button")
            Button("Final guess") { guessing = true }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("guess-button")
        }
    }

    @ViewBuilder private var guessControls: some View {
        status(guessPick.map { "Guess \(CardCatalog.shared.name($0))? Right wins, wrong loses." } ?? "Tap the card you think is \(opponentName)'s.")
        HStack {
            Button("Guess") {
                if let guessPick { _ = send(.guess(cardId: guessPick)) }
            }
            .buttonStyle(.borderedProminent)
            .disabled(guessPick == nil)
            .accessibilityIdentifier("confirm-guess")
            Button("Cancel") { guessing = false; guessPick = nil }
                .buttonStyle(.bordered)
                .accessibilityIdentifier("cancel-guess")
        }
    }

    @ViewBuilder private var questionLine: some View {
        if let question = game.question {
            Text(question.text.isEmpty ? "(asked out loud)" : "“\(question.text)”")
                .font(.subheadline.weight(.semibold))
                .accessibilityIdentifier("question-text")
        }
    }

    @ViewBuilder private var answerLine: some View {
        if let answer = game.answer {
            Text(answer ? "Yes" : "No")
                .font(.title3.weight(.bold))
                .foregroundStyle(answer ? .green : .red)
                .accessibilityIdentifier("answer-text")
        }
    }

    private func status(_ text: String) -> some View {
        Text(text)
            .font(.subheadline)
            .foregroundStyle(.secondary)
            .accessibilityIdentifier("panel-status")
    }
}

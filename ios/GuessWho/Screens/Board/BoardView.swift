import SwiftUI

/// The grid of tiles. It knows nothing about turns: the game screen decides what a tap means.
struct BoardView: View {
    let cards: [CardId]
    let flipped: Set<CardId>
    /// Highlighted tile, used while picking a final guess.
    var selected: CardId?
    let onTap: (CardId) -> Void

    private let columns = 4
    private var rows: [[CardId]] {
        stride(from: 0, to: cards.count, by: columns).map { Array(cards[$0..<min($0 + columns, cards.count)]) }
    }

    var body: some View {
        ScrollView {
            // Not lazy: at most 26 tiles, and every tile stays reachable for accessibility and tests.
            Grid(horizontalSpacing: 6, verticalSpacing: 6) {
                ForEach(rows, id: \.self) { row in
                    GridRow {
                        ForEach(row, id: \.self) { id in
                            Button { onTap(id) } label: {
                                TileView(cardId: id, isDown: flipped.contains(id), isSelected: selected == id)
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("tile-\(id)")
                            .accessibilityLabel(CardCatalog.shared.name(id))
                            .accessibilityValue(flipped.contains(id) ? "down" : "up")
                        }
                    }
                }
            }
            .padding(.horizontal, 8)
        }
        .accessibilityIdentifier("board")
    }
}

/// One card on the board: portrait and name, dimmed when flipped down.
struct TileView: View {
    let cardId: CardId
    let isDown: Bool
    var isSelected = false

    var body: some View {
        VStack(spacing: 2) {
            CardPortrait(cardId: cardId)
                .opacity(isDown ? 0.15 : 1)
            Text(CardCatalog.shared.name(cardId))
                .font(.caption2.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .foregroundStyle(isDown ? .secondary : .primary)
        }
        .padding(3)
        .background(RoundedRectangle(cornerRadius: 8).fill(Color(.secondarySystemBackground)))
        .overlay(RoundedRectangle(cornerRadius: 8).stroke(Color.accentColor, lineWidth: isSelected ? 3 : 0))
    }
}

/// A card's bundled portrait (360x460), or a grey placeholder for a card this build lacks.
struct CardPortrait: View {
    let cardId: CardId

    var body: some View {
        Group {
            if let image = CardCatalog.shared.image(cardId) {
                Image(uiImage: image).resizable()
            } else {
                Rectangle().fill(.gray.opacity(0.3))
            }
        }
        .aspectRatio(360 / 460, contentMode: .fit)
        .clipShape(RoundedRectangle(cornerRadius: 6))
    }
}

/// Your own mystery card, shown small beside the turn panel.
struct MysteryCardView: View {
    let cardId: CardId

    var body: some View {
        VStack(spacing: 2) {
            CardPortrait(cardId: cardId)
                .frame(height: 84)
            Text(CardCatalog.shared.name(cardId))
                .font(.caption2.weight(.bold))
            Text("Your card")
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("mystery-card")
        .accessibilityLabel("Your card: \(CardCatalog.shared.name(cardId))")
    }
}

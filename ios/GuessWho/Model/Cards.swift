// The card catalog bundled with the app: public/cards/ from the repo root,
// copied into the bundle as `cards/` (cards.json plus one portrait per card).

import Foundation
import UIKit

struct Card: Codable, Identifiable, Equatable, Sendable {
    let id: CardId
    let name: String
    /// Path below the bundle root, e.g. "cards/grey/rachel.jpg".
    let img: String

    var isWild: Bool { id.hasPrefix("wild:") }
}

final class CardCatalog: @unchecked Sendable {
    static let shared = CardCatalog(bundle: .main)

    /// Decks keyed by batch: grey, red, yellow, blue and wild, in printed order.
    let decks: [String: [Card]]
    private let byId: [CardId: Card]
    private let bundle: Bundle
    private let images = NSCache<NSString, UIImage>()

    init(bundle: Bundle) {
        self.bundle = bundle
        let url = bundle.resourceURL?.appendingPathComponent("cards/cards.json")
        let data = url.flatMap { try? Data(contentsOf: $0) }
        decks = data.flatMap { try? JSONDecoder().decode([String: [Card]].self, from: $0) } ?? [:]
        byId = Dictionary(decks.values.joined().map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
    }

    func card(_ id: CardId) -> Card? { byId[id] }

    /// Display name, falling back to the id's last part for a card this build does not have.
    func name(_ id: CardId) -> String {
        byId[id]?.name ?? id.split(separator: ":").last.map { $0.capitalized } ?? id
    }

    /// Board for a generation in printed order; wild cards go last. The server deals the real
    /// board (`GameView.cards`); this is for previews and the lobby.
    func deck(for generation: Generation, wildCards: Bool) -> [Card] {
        (decks[generation.rawValue] ?? []) + (wildCards ? decks["wild"] ?? [] : [])
    }

    func image(_ id: CardId) -> UIImage? {
        if let cached = images.object(forKey: id as NSString) { return cached }
        guard let card = byId[id], let root = bundle.resourceURL,
              let image = UIImage(contentsOfFile: root.appendingPathComponent(card.img).path)
        else { return nil }
        images.setObject(image, forKey: id as NSString)
        return image
    }
}

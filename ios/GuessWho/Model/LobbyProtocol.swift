// Swift model of the wire contract in shared/protocol.ts. Keep the two in step:
// the web client and this app play in the same lobbies.

import Foundation

/// Card ids are the ids in cards.json, e.g. "grey:rachel" or "wild:will".
typealias CardId = String

enum Seat: String, Codable, CaseIterable, Sendable {
    case host, guest
    var other: Seat { self == .host ? .guest : .host }
}

/// A `Record<Seat, T>` on the wire.
struct BySeat<T: Codable & Equatable & Sendable>: Codable, Equatable, Sendable {
    var host: T
    var guest: T
    subscript(seat: Seat) -> T { seat == .host ? host : guest }
}

enum Generation: String, Codable, CaseIterable, Identifiable, Sendable {
    case grey, red, yellow, blue
    var id: String { rawValue }
    var label: String { rawValue.capitalized }
}

enum Phase: String, Codable, Sendable {
    case lobby, playing, finished
}

/// `ask`: the turn player asks or makes a final guess. `answer`: the opponent
/// answers yes or no. `review`: the turn player flips tiles, then ends the turn.
enum TurnStep: String, Codable, Sendable {
    case ask, answer, review
}

struct LobbySettings: Codable, Equatable, Sendable {
    var generation: Generation
    /// Adds Will and Lenox to the board (26 cards instead of 24).
    var wildCards: Bool
    static let `default` = LobbySettings(generation: .grey, wildCards: false)
}

struct PlayerView: Codable, Equatable, Sendable {
    var name: String
    var connected: Bool
    /// How many tiles this player has flipped down. Which ones stays private.
    var flippedCount: Int
    var wantsRematch: Bool
}

struct Question: Codable, Equatable, Sendable {
    var by: Seat
    /// Empty when the question was asked out loud.
    var text: String
}

enum LogEntry: Codable, Equatable, Sendable {
    case question(by: Seat, text: String, answer: Bool)
    case guess(by: Seat, cardId: CardId, correct: Bool)
    /// A kind this build does not know; shown as nothing.
    case unknown

    private enum CodingKeys: String, CodingKey { case kind, by, text, answer, cardId, correct }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .kind) {
        case "question":
            self = .question(by: try c.decode(Seat.self, forKey: .by), text: try c.decode(String.self, forKey: .text), answer: try c.decode(Bool.self, forKey: .answer))
        case "guess":
            self = .guess(by: try c.decode(Seat.self, forKey: .by), cardId: try c.decode(CardId.self, forKey: .cardId), correct: try c.decode(Bool.self, forKey: .correct))
        default:
            self = .unknown
        }
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .question(by, text, answer):
            try c.encode("question", forKey: .kind)
            try c.encode(by, forKey: .by)
            try c.encode(text, forKey: .text)
            try c.encode(answer, forKey: .answer)
        case let .guess(by, cardId, correct):
            try c.encode("guess", forKey: .kind)
            try c.encode(by, forKey: .by)
            try c.encode(cardId, forKey: .cardId)
            try c.encode(correct, forKey: .correct)
        case .unknown:
            try c.encode("unknown", forKey: .kind)
        }
    }
}

enum EndReason: String, Codable, Sendable {
    case correctGuess = "correct_guess"
    case wrongGuess = "wrong_guess"
    case forfeit
}

struct GameResult: Codable, Equatable, Sendable {
    var winner: Seat
    var reason: EndReason
    /// Both mystery cards, revealed only once the game is over.
    var secrets: BySeat<CardId>
}

struct GameView: Codable, Equatable, Sendable {
    /// 1 for the first game in a lobby, +1 per rematch.
    var round: Int
    /// Board card ids in display order, the same for both players.
    var cards: [CardId]
    var turn: Seat
    var step: TurnStep
    /// The question waiting for an answer or just answered; nil in `ask`.
    var question: Question?
    /// Answer to `question`; nil until answered.
    var answer: Bool?
    /// Your own mystery card. The opponent's is never sent before the result.
    var mySecret: CardId
    /// Tiles you have flipped down.
    var myFlipped: [CardId]
    var log: [LogEntry]
    var result: GameResult?
}

/// Full snapshot for one player, sent after every change.
struct LobbyView: Codable, Equatable, Sendable {
    var code: String
    var phase: Phase
    var settings: LobbySettings
    var you: Seat
    var players: BySeat<PlayerView?>
    /// nil while in the `lobby` phase.
    var game: GameView?

    var me: PlayerView? { players[you] }
    var opponent: PlayerView? { players[you.other] }
}

/// Server error codes are kept as strings so a new one does not break decoding.
struct ErrorCode: RawRepresentable, Codable, Hashable, Sendable {
    var rawValue: String
    init(rawValue: String) { self.rawValue = rawValue }
    init(from decoder: Decoder) throws { rawValue = try decoder.singleValueContainer().decode(String.self) }
    func encode(to encoder: Encoder) throws {
        var c = encoder.singleValueContainer()
        try c.encode(rawValue)
    }

    static let lobbyNotFound = ErrorCode(rawValue: "lobby_not_found")
    static let lobbyExists = ErrorCode(rawValue: "lobby_exists")
    static let lobbyFull = ErrorCode(rawValue: "lobby_full")
    static let replaced = ErrorCode(rawValue: "replaced")
    static let badRequest = ErrorCode(rawValue: "bad_request")
    static let notHost = ErrorCode(rawValue: "not_host")
    static let notYourTurn = ErrorCode(rawValue: "not_your_turn")
    static let wrongPhase = ErrorCode(rawValue: "wrong_phase")
    static let wrongStep = ErrorCode(rawValue: "wrong_step")
    static let needTwoPlayers = ErrorCode(rawValue: "need_two_players")
    static let unknownCard = ErrorCode(rawValue: "unknown_card")
    static let updateRequired = ErrorCode(rawValue: "update_required")
    /// Local only: the socket was closed for good without a fatal error message.
    static let closed = ErrorCode(rawValue: "closed")
}

enum ClientMessage: Encodable, Equatable, Sendable {
    /// Host, lobby or finished phase: change the next game's board.
    case configure(generation: Generation? = nil, wildCards: Bool? = nil)
    /// Host, lobby phase, both seats filled: deal and begin.
    case start
    /// Turn player, `ask` step. Text is optional (max `LobbyRules.maxQuestionLength`).
    case ask(text: String?)
    /// Opponent of the turn player, `answer` step.
    case answer(yes: Bool)
    /// Either player, any time while playing: flip one of your own tiles.
    case flip(cardId: CardId, down: Bool)
    /// Turn player, `review` step: pass the turn.
    case endTurn
    /// Turn player, `ask` step: final guess. Right wins, wrong loses.
    case guess(cardId: CardId)
    /// Finished phase: a new game is dealt once both players have asked.
    case rematch
    /// Give up the seat. While playing this forfeits the game.
    case leave

    private enum CodingKeys: String, CodingKey { case type, settings, text, yes, cardId, down }
    private enum SettingsKeys: String, CodingKey { case generation, wildCards }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        switch self {
        case let .configure(generation, wildCards):
            try c.encode("configure", forKey: .type)
            var s = c.nestedContainer(keyedBy: SettingsKeys.self, forKey: .settings)
            try s.encodeIfPresent(generation, forKey: .generation)
            try s.encodeIfPresent(wildCards, forKey: .wildCards)
        case .start:
            try c.encode("start", forKey: .type)
        case let .ask(text):
            try c.encode("ask", forKey: .type)
            try c.encodeIfPresent(text, forKey: .text)
        case let .answer(yes):
            try c.encode("answer", forKey: .type)
            try c.encode(yes, forKey: .yes)
        case let .flip(cardId, down):
            try c.encode("flip", forKey: .type)
            try c.encode(cardId, forKey: .cardId)
            try c.encode(down, forKey: .down)
        case .endTurn:
            try c.encode("endTurn", forKey: .type)
        case let .guess(cardId):
            try c.encode("guess", forKey: .type)
            try c.encode(cardId, forKey: .cardId)
        case .rematch:
            try c.encode("rematch", forKey: .type)
        case .leave:
            try c.encode("leave", forKey: .type)
        }
    }
}

enum ServerMessage: Decodable, Equatable, Sendable {
    case state(LobbyView)
    /// `fatal`: the server is done with this socket. Close it and do not reconnect.
    case error(code: ErrorCode, message: String, fatal: Bool)
    /// A message type this build does not know.
    case unknown

    private enum CodingKeys: String, CodingKey { case type, state, code, message, fatal }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        switch try c.decode(String.self, forKey: .type) {
        case "state":
            self = .state(try c.decode(LobbyView.self, forKey: .state))
        case "error":
            self = .error(
                code: try c.decode(ErrorCode.self, forKey: .code),
                message: try c.decodeIfPresent(String.self, forKey: .message) ?? "",
                fatal: try c.decodeIfPresent(Bool.self, forKey: .fatal) ?? false
            )
        default:
            self = .unknown
        }
    }
}

/// Constants and small helpers from shared/protocol.ts.
enum LobbyRules {
    static let party = "lobby"
    /// `PROTOCOL_VERSION` in shared/protocol.ts, sent as `v` when connecting. Raise the two together:
    /// the server refuses a client older than its `MIN_CLIENT_VERSION` with `update_required`.
    static let protocolVersion = 1
    static let codeLength = 4
    /// No I, L, O or U: easy to read aloud and no accidental words.
    static let codeAlphabet = Array("ABCDEFGHJKMNPQRSTVWXYZ")
    static let maxNameLength = 20
    static let maxQuestionLength = 200

    /// Closes in this range are final: do not reconnect after one.
    /// The longest prefix of whole characters within `limit` UTF-16 units. The server cuts by UTF-16
    /// unit, which would split an emoji and leave text this app cannot decode.
    static func clamp(_ text: String, to limit: Int) -> String {
        var units = 0
        return String(text.prefix { character in
            units += character.utf16.count
            return units <= limit
        })
    }

    static func isFinalClose(_ code: Int) -> Bool { code >= 4000 && code < 4100 }

    /// Upper-cases and strips anything that is not a letter.
    static func normalizeCode(_ input: String) -> String {
        String(input.uppercased().filter { $0 >= "A" && $0 <= "Z" }.prefix(codeLength))
    }

    static func randomCode() -> String {
        String((0..<codeLength).map { _ in codeAlphabet.randomElement()! })
    }

    static func isValidCode(_ code: String) -> Bool {
        code.count == codeLength && code.allSatisfy { codeAlphabet.contains($0) }
    }
}

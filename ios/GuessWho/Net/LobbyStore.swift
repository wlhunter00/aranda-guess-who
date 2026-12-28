import Foundation
import Observation

/// The app's one source of truth for the lobby: screens read `view` (the latest snapshot for
/// this player) and call `send`. Screens never talk to the socket.
@MainActor
@Observable
final class LobbyStore {
    enum Link: Equatable {
        /// Not in a lobby.
        case offline
        case connecting
        case open
        case reconnecting
    }

    struct Refusal: Equatable {
        var code: ErrorCode
        var message: String
    }

    /// Latest snapshot from the server; nil until the first one arrives and after leaving.
    private(set) var view: LobbyView?
    private(set) var link: Link = .offline
    /// The lobby code being connected to or played in.
    private(set) var code: String?
    /// Why the last lobby ended, for the home screen to show once.
    var refusal: Refusal?
    /// The last move the server rejected (not your turn, wrong step...), for a screen to show.
    var rejection: Refusal?

    private var connection: LobbyConnection?
    private var createAttempts = 0
    private let playerId: String

    init(playerId: String = Identity.playerId()) {
        self.playerId = playerId
    }

    var inLobby: Bool { code != nil }

    /// Opens a new lobby under a fresh code and takes the host seat.
    func create(name: String) {
        createAttempts = 0
        connect(code: LobbyRules.randomCode(), name: name, create: true)
    }

    /// Joins a lobby by code, or takes this player's seat back in it.
    func join(code: String, name: String) {
        connect(code: LobbyRules.normalizeCode(code), name: name, create: false)
    }

    /// False when the link is down: the move was not sent.
    @discardableResult
    func send(_ message: ClientMessage) -> Bool {
        rejection = nil
        return connection?.send(message) ?? false
    }

    /// Gives up the seat (a forfeit while playing) and returns to the home screen.
    func leave() {
        connection?.leave()
        pendingLeave = connection.map { (code ?? "", $0) }
        Identity.lobbyCode = nil
        reset()
    }

    /// Call when the app comes back to the foreground.
    func wake() {
        connection?.wake()
    }

    private func connect(code: String, name: String, create: Bool) {
        connection?.close()
        // Back into the lobby just left: a leave still waiting for the link must not forfeit the new seat.
        if pendingLeave?.code == code { pendingLeave?.connection.close() }
        pendingLeave = nil
        refusal = nil
        rejection = nil
        view = nil
        self.code = code
        link = .connecting
        Identity.name = name
        let url = LobbyConfig.socketURL(code: code, playerId: playerId, name: name, create: create)
        let connection = LobbyConnection(url: url) { [weak self] event in
            self?.handle(event, name: name, create: create)
        }
        self.connection = connection
        connection.start()
    }

    /// The last connection told to leave, which may still be reconnecting to deliver it.
    private var pendingLeave: (code: String, connection: LobbyConnection)?

    private func handle(_ event: LobbyConnection.Event, name: String, create: Bool) {
        switch event {
        case .opened:
            link = .open
        case .dropped:
            link = .reconnecting
        case .message(.state(let state)):
            view = state
            Identity.lobbyCode = state.code
        case .message(.error(let code, let message, _)):
            rejection = Refusal(code: code, message: message)
        case .message(.unknown):
            break
        case .refused(let code, let message):
            // The random code was taken: try another.
            if create, code == .lobbyExists, createAttempts < 5 {
                createAttempts += 1
                return connect(code: LobbyRules.randomCode(), name: name, create: true)
            }
            // A newer socket took the seat, or this build is too old: the lobby itself is still there.
            // Only the refused lobby is forgotten: a failed join elsewhere keeps the seat saved here.
            if code != .replaced, code != .updateRequired, Identity.lobbyCode == self.code { Identity.lobbyCode = nil }
            reset()
            refusal = Refusal(code: code, message: message)
        }
    }

    private func reset() {
        connection = nil
        view = nil
        code = nil
        link = .offline
    }
}

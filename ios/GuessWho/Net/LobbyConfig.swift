import Foundation

/// Where the lobby server lives. The simulator and tests can point somewhere else with the
/// `LOBBY_SERVER` environment variable (e.g. `ws://localhost:8787` for `npm run dev:server`).
enum LobbyConfig {
    static let productionOrigin = "wss://aranda-guess-who.wlhunter00.workers.dev"
    /// The web game, for share links.
    static let webOrigin = "https://aranda-guess-who.vercel.app"

    static var origin: String {
        ProcessInfo.processInfo.environment["LOBBY_SERVER"] ?? productionOrigin
    }

    /// `{origin}/parties/lobby/{code}?playerId=...&name=...&v=...[&create=1]`
    static func socketURL(code: String, playerId: String, name: String, create: Bool) -> URL {
        var parts = URLComponents(string: "\(origin)/parties/\(LobbyRules.party)/\(code)")!
        parts.queryItems = [
            URLQueryItem(name: "playerId", value: playerId),
            URLQueryItem(name: "name", value: name),
            URLQueryItem(name: "v", value: String(LobbyRules.protocolVersion)),
        ] + (create ? [URLQueryItem(name: "create", value: "1")] : [])
        // URLComponents leaves "+" as it is, and the server would read it as a space.
        parts.percentEncodedQuery = parts.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        return parts.url!
    }
}

/// What the app remembers between launches: who this player is and the lobby they are in.
enum Identity {
    private static let playerIdKey = "agw.playerId"
    private static let nameKey = "agw.name"
    private static let lobbyKey = "agw.lobbyCode"

    /// The reconnect key: made once and kept, so the seat can be taken back after the app is
    /// closed. Never shown and never sent to the other player.
    static func playerId(_ defaults: UserDefaults = .standard) -> String {
        if let id = defaults.string(forKey: playerIdKey) { return id }
        let id = UUID().uuidString.lowercased()
        defaults.set(id, forKey: playerIdKey)
        return id
    }

    static var name: String {
        get { UserDefaults.standard.string(forKey: nameKey) ?? "" }
        set { UserDefaults.standard.set(newValue, forKey: nameKey) }
    }

    /// The lobby to offer on a cold start; nil once the player has left it.
    static var lobbyCode: String? {
        get { UserDefaults.standard.string(forKey: lobbyKey) }
        set { UserDefaults.standard.set(newValue, forKey: lobbyKey) }
    }
}

extension LobbyConfig {
    /// The link the web game uses for a lobby; opening it in a browser joins the same lobby.
    static func shareURL(code: String) -> URL {
        URL(string: "\(webOrigin)/?lobby=\(code)")!
    }
}

import XCTest
@testable import GuessWho

final class ProtocolTests: XCTestCase {
    private func decode(_ json: String) throws -> ServerMessage {
        try JSONDecoder().decode(ServerMessage.self, from: Data(json.utf8))
    }

    private func encode(_ message: ClientMessage) throws -> NSDictionary {
        let data = try JSONEncoder().encode(message)
        return try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? NSDictionary)
    }

    func testDecodesLobbySnapshot() throws {
        let message = try decode("""
        {"type":"state","state":{"code":"ABCD","phase":"lobby","settings":{"generation":"red","wildCards":true},
        "you":"host","players":{"host":{"name":"Will","connected":true,"flippedCount":0,"wantsRematch":false},"guest":null},
        "game":null}}
        """)
        guard case .state(let view) = message else { return XCTFail("not a state message") }
        XCTAssertEqual(view.code, "ABCD")
        XCTAssertEqual(view.phase, .lobby)
        XCTAssertEqual(view.settings, LobbySettings(generation: .red, wildCards: true))
        XCTAssertEqual(view.me?.name, "Will")
        XCTAssertNil(view.opponent)
        XCTAssertNil(view.game)
    }

    func testDecodesFinishedGame() throws {
        let message = try decode("""
        {"type":"state","state":{"code":"ABCD","phase":"finished","settings":{"generation":"grey","wildCards":false},
        "you":"guest","players":{"host":{"name":"A","connected":true,"flippedCount":3,"wantsRematch":true},
        "guest":{"name":"B","connected":false,"flippedCount":1,"wantsRematch":false}},
        "game":{"round":2,"cards":["grey:rachel","grey:kate"],"turn":"host","step":"ask","question":null,"answer":null,
        "mySecret":"grey:kate","myFlipped":["grey:rachel"],
        "log":[{"kind":"question","by":"host","text":"Glasses?","answer":false},
               {"kind":"guess","by":"host","cardId":"grey:kate","correct":true},
               {"kind":"something_new"}],
        "result":{"winner":"host","reason":"correct_guess","secrets":{"host":"grey:rachel","guest":"grey:kate"}}}}}
        """)
        guard case .state(let view) = message, let game = view.game else { return XCTFail("no game") }
        XCTAssertEqual(game.round, 2)
        XCTAssertEqual(game.myFlipped, ["grey:rachel"])
        XCTAssertEqual(game.log, [
            .question(by: .host, text: "Glasses?", answer: false),
            .guess(by: .host, cardId: "grey:kate", correct: true),
            .unknown,
        ])
        XCTAssertEqual(game.result?.winner, .host)
        XCTAssertEqual(game.result?.reason, .correctGuess)
        XCTAssertEqual(game.result?.secrets[.guest], "grey:kate")
        XCTAssertEqual(view.opponent?.flippedCount, 3)
    }

    func testDecodesQuestionWaitingForAnswer() throws {
        let message = try decode("""
        {"type":"state","state":{"code":"ABCD","phase":"playing","settings":{"generation":"blue","wildCards":false},
        "you":"host","players":{"host":{"name":"A","connected":true,"flippedCount":0,"wantsRematch":false},
        "guest":{"name":"B","connected":true,"flippedCount":0,"wantsRematch":false}},
        "game":{"round":1,"cards":["blue:a"],"turn":"guest","step":"answer","question":{"by":"guest","text":""},"answer":null,
        "mySecret":"blue:a","myFlipped":[],"log":[],"result":null}}}
        """)
        guard case .state(let view) = message, let game = view.game else { return XCTFail("no game") }
        XCTAssertEqual(game.step, .answer)
        XCTAssertEqual(game.question, Question(by: .guest, text: ""))
        XCTAssertNil(game.answer)
        XCTAssertNil(game.result)
    }

    func testDecodesErrors() throws {
        XCTAssertEqual(
            try decode(#"{"type":"error","code":"lobby_full","message":"Full.","fatal":true}"#),
            .error(code: .lobbyFull, message: "Full.", fatal: true)
        )
        XCTAssertEqual(
            try decode(#"{"type":"error","code":"brand_new_code","message":"Hm."}"#),
            .error(code: ErrorCode(rawValue: "brand_new_code"), message: "Hm.", fatal: false)
        )
        XCTAssertEqual(try decode(#"{"type":"future"}"#), .unknown)
    }

    func testEncodesClientMessages() throws {
        XCTAssertEqual(try encode(.start), ["type": "start"])
        XCTAssertEqual(try encode(.configure(generation: .yellow)), ["type": "configure", "settings": ["generation": "yellow"]])
        XCTAssertEqual(try encode(.configure(wildCards: true)), ["type": "configure", "settings": ["wildCards": true]])
        XCTAssertEqual(try encode(.ask(text: nil)), ["type": "ask"])
        XCTAssertEqual(try encode(.ask(text: "Hat?")), ["type": "ask", "text": "Hat?"])
        XCTAssertEqual(try encode(.answer(yes: false)), ["type": "answer", "yes": false])
        XCTAssertEqual(try encode(.flip(cardId: "red:a", down: true)), ["type": "flip", "cardId": "red:a", "down": true])
        XCTAssertEqual(try encode(.endTurn), ["type": "endTurn"])
        XCTAssertEqual(try encode(.guess(cardId: "red:a")), ["type": "guess", "cardId": "red:a"])
        XCTAssertEqual(try encode(.rematch), ["type": "rematch"])
        XCTAssertEqual(try encode(.leave), ["type": "leave"])
    }

    func testLobbyCodes() {
        XCTAssertEqual(LobbyRules.normalizeCode(" ab-cd9e"), "ABCD")
        XCTAssertTrue(LobbyRules.isValidCode("ABCD"))
        XCTAssertFalse(LobbyRules.isValidCode("ABCI"))
        XCTAssertFalse(LobbyRules.isValidCode("ABC"))
        for _ in 0..<50 { XCTAssertTrue(LobbyRules.isValidCode(LobbyRules.randomCode())) }
        XCTAssertTrue(LobbyRules.isFinalClose(4004))
        XCTAssertFalse(LobbyRules.isFinalClose(1006))
    }

    func testSocketURL() {
        let url = LobbyConfig.socketURL(code: "ABCD", playerId: "12345678", name: "Will H", create: true)
        XCTAssertTrue(url.absoluteString.hasSuffix("/parties/lobby/ABCD?playerId=12345678&name=Will%20H&v=1&create=1"))
        let plus = LobbyConfig.socketURL(code: "ABCD", playerId: "12345678", name: "A+B", create: false)
        XCTAssertTrue(plus.absoluteString.contains("name=A%2BB&"))
        XCTAssertEqual(LobbyRules.clamp("a🎉🎉", to: 4), "a🎉")
        XCTAssertEqual(LobbyRules.clamp("abc", to: 20), "abc")
        XCTAssertEqual(LobbyConfig.shareURL(code: "ABCD").absoluteString, "https://aranda-guess-who.vercel.app/?lobby=ABCD")
    }
}

final class CardCatalogTests: XCTestCase {
    func testEveryCardAndPortraitIsBundled() {
        let catalog = CardCatalog.shared
        for generation in Generation.allCases {
            XCTAssertEqual(catalog.deck(for: generation, wildCards: false).count, 24, generation.rawValue)
            XCTAssertEqual(catalog.deck(for: generation, wildCards: true).count, 26, generation.rawValue)
        }
        let all = catalog.decks.values.joined()
        XCTAssertEqual(all.count, 98)
        for card in all {
            XCTAssertNotNil(catalog.image(card.id), "missing portrait for \(card.id)")
        }
        XCTAssertEqual(catalog.name("grey:rachel"), "Rachel")
        XCTAssertEqual(catalog.name("grey:someone_new"), "Someone_New")
    }
}

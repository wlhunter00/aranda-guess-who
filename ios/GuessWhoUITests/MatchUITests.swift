import XCTest

/// Plays a real match against the lobby server: the app is the host, driven through its UI, and
/// this test is the guest, using the app's own connection code. Needs the network, so it has its
/// own scheme: `xcodebuild test -scheme GuessWhoMatch`.
@MainActor
final class MatchUITests: XCTestCase {
    private var app: XCUIApplication!
    private var guest: LobbyStore!
    private let hostId = UUID().uuidString.lowercased()

    override func setUp() async throws {
        continueAfterFailure = false
        guest = LobbyStore(playerId: UUID().uuidString.lowercased())
        launch()
    }

    override func tearDown() async throws {
        guest.leave()
        try await Task.sleep(for: .seconds(1))
    }

    private func launch() {
        app = XCUIApplication()
        // UserDefaults reads these as overrides, so each run is a new player.
        app.launchArguments = ["-agw.playerId", hostId, "-agw.name", "Phone"]
        if let server = ProcessInfo.processInfo.environment["LOBBY_SERVER"] {
            app.launchEnvironment["LOBBY_SERVER"] = server
        }
        app.launch()
    }

    func testHostPlaysAMatchAgainstAGuest() async throws {
        // Create a lobby on the phone; the guest joins by its code.
        app.buttons["create-button"].tap()
        let codeLabel = app.staticTexts["lobby-code"]
        XCTAssertTrue(codeLabel.waitForExistence(timeout: 15))
        let code = codeLabel.label
        XCTAssertTrue(LobbyRules.isValidCode(code), code)
        XCTAssertFalse(app.buttons["start-button"].isEnabled)

        guest.join(code: code, name: "Browser")
        try await until("the guest is seated") { self.guest.view?.you == .guest }
        try await until("the phone shows the guest") { self.app.staticTexts["Browser"].exists }

        // Pick a generation and deal.
        app.buttons["Red"].tap()
        try await until("the guest sees the red generation") { self.guest.view?.settings.generation == .red }
        shot("1-lobby")
        app.buttons["start-button"].tap()
        try await until("the game is dealt") { self.guest.view?.phase == .playing }
        var game = try XCTUnwrap(guest.view?.game)
        XCTAssertEqual(game.cards.count, 24)
        XCTAssertTrue(game.cards.allSatisfy { $0.hasPrefix("red:") })
        XCTAssertTrue(app.buttons["tile-\(game.cards[0])"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["tile-\(game.cards[23])"].exists)
        let mystery = app.descendants(matching: .any)["mystery-card"]
        XCTAssertTrue(mystery.exists)
        XCTAssertNotEqual(mystery.label, "Your card: \(CardCatalog.shared.name(game.mySecret))", "the two mystery cards differ")
        shot("2-board")

        // One turn each, in whichever order the server dealt.
        for _ in 0..<2 {
            game = try XCTUnwrap(guest.view?.game)
            if game.turn == .host { try await phoneAsks() } else { try await guestAsks() }
        }

        // Flip a tile on the phone; the guest only learns the count.
        let tile = app.buttons["tile-\(game.cards[1])"]
        tile.tap()
        try await until("the flip reaches the server") { self.guest.view?.opponent?.flippedCount == 1 }
        XCTAssertEqual(tile.value as? String, "down")

        // Close the app mid-game and take the seat back from a cold start.
        app.terminate()
        try await until("the server marks the phone away") { self.guest.view?.opponent?.connected == false }
        launch()
        app.buttons["rejoin-button"].tap()
        try await until("the phone is back") { self.guest.view?.opponent?.connected == true }
        XCTAssertTrue(app.buttons["tile-\(game.cards[1])"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.buttons["tile-\(game.cards[1])"].value as? String, "down")

        // It is the phone's turn again after one turn each, or after its own if the guest began.
        game = try XCTUnwrap(guest.view?.game)
        if game.turn == .guest { try await guestAsks() }
        app.buttons["guess-button"].tap()
        app.buttons["tile-\(game.mySecret)"].tap()
        shot("4-guess")
        app.buttons["confirm-guess"].tap()
        try await until("the game is over") { self.guest.view?.phase == .finished }
        XCTAssertEqual(guest.view?.game?.result?.winner, .host)
        XCTAssertTrue(app.staticTexts["You win!"].waitForExistence(timeout: 10))
        shot("5-result")
    }

    private func phoneAsks() async throws {
        let field = app.textFields["question-field"]
        XCTAssertTrue(field.waitForExistence(timeout: 10))
        field.tap()
        field.typeText("Do they wear glasses?")
        app.buttons["ask-button"].tap()
        try await until("the guest gets the question") { self.guest.view?.game?.question?.text == "Do they wear glasses?" }
        guest.send(.answer(yes: true))
        XCTAssertTrue(app.staticTexts["answer-text"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["answer-text"].label, "Yes")
        shot("3-answer")
        app.buttons["end-turn"].tap()
        try await until("the turn passes to the guest") { self.guest.view?.game?.turn == .guest }
    }

    private func guestAsks() async throws {
        guest.send(.ask(text: "Is it a hat person?"))
        XCTAssertTrue(app.buttons["answer-no"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.staticTexts["question-text"].label, "“Is it a hat person?”")
        app.buttons["answer-no"].tap()
        try await until("the guest gets the answer") { self.guest.view?.game?.answer == false }
        guest.send(.endTurn)
        try await until("the turn passes to the phone") { self.guest.view?.game?.turn == .host }
    }

    private func until(_ what: String, timeout: TimeInterval = 15, _ condition: @escaping () -> Bool) async throws {
        let deadline = Date().addingTimeInterval(timeout)
        while !condition() {
            if Date() > deadline { return XCTFail("Timed out waiting until \(what)") }
            try await Task.sleep(for: .milliseconds(100))
        }
    }

    /// Attaches a screenshot, and also writes it to `SCREENSHOT_DIR` when that is set.
    private func shot(_ name: String) {
        let screenshot = app.screenshot()
        let attachment = XCTAttachment(screenshot: screenshot)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let dir = ProcessInfo.processInfo.environment["SCREENSHOT_DIR"] {
            try? screenshot.pngRepresentation.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
        }
    }
}

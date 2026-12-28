import Foundation

/// One websocket to a lobby that keeps itself alive: it reconnects with backoff after a drop,
/// stops for good when the server refuses it, and can hold a `leave` until the link is back.
/// The server pushes a full `LobbyView` snapshot after every change, so nothing is replayed.
@MainActor
final class LobbyConnection: NSObject {
    enum Event: Equatable {
        case opened
        case message(ServerMessage)
        /// The link dropped; a reconnect is already scheduled.
        case dropped
        /// The server is done with this socket; no reconnect follows.
        case refused(code: ErrorCode, message: String)
    }

    private let url: URL
    private var onEvent: ((Event) -> Void)?
    private var session: URLSession!
    private var task: URLSessionWebSocketTask?
    private var retry: Task<Void, Never>?
    private var keepAlive: Task<Void, Never>?
    private var failures = 0
    private var stopped = false
    private var leaving = false
    private(set) var isOpen = false

    init(url: URL, onEvent: @escaping (Event) -> Void) {
        self.url = url
        self.onEvent = onEvent
        super.init()
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 10
        session = URLSession(configuration: config, delegate: self, delegateQueue: .main)
    }

    func start() {
        guard task == nil, !stopped else { return }
        connect()
    }

    /// False when the link is down. Nothing is queued: a move sent late could land after the
    /// table has changed.
    @discardableResult
    func send(_ message: ClientMessage) -> Bool {
        guard isOpen, let task, let data = try? JSONEncoder().encode(message),
              let text = String(data: data, encoding: .utf8)
        else { return false }
        task.send(.string(text)) { _ in }
        return true
    }

    /// Call when the app returns to the foreground: reconnects at once instead of waiting out
    /// the backoff, and checks a link that still looks open.
    func wake() {
        guard !stopped else { return }
        if isOpen, let task {
            task.sendPing { [weak self] error in
                guard error != nil else { return }
                Task { @MainActor in self?.dropped(task) }
            }
        } else if retry != nil {
            retry?.cancel()
            retry = nil
            failures = 0
            connect()
        }
    }

    /// Closes without telling the server; the seat is kept for a later reconnect.
    func close() {
        stopped = true
        onEvent = nil
        tearDown()
        session.invalidateAndCancel()
    }

    /// Gives up the seat. If the link is down, keeps reconnecting for up to 20 seconds so the
    /// server hears it. No more events are delivered.
    func leave() {
        onEvent = nil
        leaving = true
        if isOpen { return sendLeave() }
        Task { [weak self] in
            try? await Task.sleep(for: .seconds(20))
            self?.close()
        }
    }

    private func sendLeave() {
        guard let task, let data = try? JSONEncoder().encode(ClientMessage.leave),
              let text = String(data: data, encoding: .utf8)
        else { return close() }
        task.send(.string(text)) { [weak self] _ in
            Task { @MainActor in self?.close() }
        }
    }

    private func connect() {
        retry = nil
        let task = session.webSocketTask(with: url)
        self.task = task
        task.resume()
        receive(on: task)
    }

    private func receive(on task: URLSessionWebSocketTask) {
        task.receive { [weak self] result in
            Task { @MainActor in
                guard let self, self.task === task else { return }
                switch result {
                case .success(let frame):
                    self.handle(frame)
                    if self.task === task { self.receive(on: task) }
                case .failure:
                    self.dropped(task)
                }
            }
        }
    }

    private func handle(_ frame: URLSessionWebSocketTask.Message) {
        let data: Data
        switch frame {
        case .string(let text): data = Data(text.utf8)
        case .data(let bytes): data = bytes
        @unknown default: return
        }
        guard let message = try? JSONDecoder().decode(ServerMessage.self, from: data) else { return }
        if case let .error(code, text, fatal) = message, fatal {
            return refused(code, text)
        }
        onEvent?(.message(message))
    }

    private func opened(_ task: URLSessionWebSocketTask) {
        guard self.task === task else { return }
        isOpen = true
        failures = 0
        if leaving { return sendLeave() }
        keepAlive = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(15))
                guard !Task.isCancelled, let self, self.task === task else { return }
                task.sendPing { error in
                    guard error != nil else { return }
                    Task { @MainActor in self.dropped(task) }
                }
            }
        }
        onEvent?(.opened)
    }

    private func dropped(_ task: URLSessionWebSocketTask) {
        guard self.task === task, !stopped else { return }
        let closeCode = task.closeCode.rawValue
        tearDown()
        if LobbyRules.isFinalClose(closeCode) {
            return refused(.closed, "The connection was closed.")
        }
        failures += 1
        let delay = min(0.5 * pow(2, Double(failures - 1)), 5)
        onEvent?(.dropped)
        retry = Task { [weak self] in
            try? await Task.sleep(for: .seconds(delay))
            guard !Task.isCancelled, let self, !self.stopped else { return }
            self.connect()
        }
    }

    private func refused(_ code: ErrorCode, _ message: String) {
        let deliver = onEvent
        close()
        deliver?(.refused(code: code, message: message))
    }

    private func tearDown() {
        isOpen = false
        keepAlive?.cancel()
        keepAlive = nil
        retry?.cancel()
        retry = nil
        task?.cancel(with: .goingAway, reason: nil)
        task = nil
    }
}

extension LobbyConnection: URLSessionWebSocketDelegate {
    nonisolated func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didOpenWithProtocol protocol: String?) {
        Task { @MainActor in self.opened(webSocketTask) }
    }

    nonisolated func urlSession(_ session: URLSession, webSocketTask: URLSessionWebSocketTask, didCloseWith closeCode: URLSessionWebSocketTask.CloseCode, reason: Data?) {
        Task { @MainActor in self.dropped(webSocketTask) }
    }

    nonisolated func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let webSocketTask = task as? URLSessionWebSocketTask else { return }
        Task { @MainActor in self.dropped(webSocketTask) }
    }
}

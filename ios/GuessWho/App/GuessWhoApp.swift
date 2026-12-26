import SwiftUI

@main
struct GuessWhoApp: App {
    @State private var store = LobbyStore()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(store)
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { store.wake() }
        }
    }
}

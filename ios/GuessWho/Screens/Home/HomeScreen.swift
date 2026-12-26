import SwiftUI

/// First screen: your name, then create a lobby or join one by code.
struct HomeScreen: View {
    @Environment(LobbyStore.self) private var store
    @State private var name = Identity.name
    @State private var code = ""
    @State private var lastLobby = Identity.lobbyCode

    private var cleanName: String { name.trimmingCharacters(in: .whitespaces) }

    var body: some View {
        @Bindable var store = store
        Form {
            Section("Your name") {
                TextField("Name", text: $name)
                    .textInputAutocapitalization(.words)
                    .autocorrectionDisabled()
                    .onChange(of: name) { _, value in name = LobbyRules.clamp(value, to: LobbyRules.maxNameLength) }
                    .accessibilityIdentifier("name-field")
            }

            if let lastLobby {
                Section {
                    Button("Rejoin lobby \(lastLobby)") { store.join(code: lastLobby, name: cleanName) }
                        .accessibilityIdentifier("rejoin-button")
                }
            }

            Section {
                Button("Create a lobby") { store.create(name: cleanName) }
                    .accessibilityIdentifier("create-button")
            }

            Section("Join with a code") {
                TextField("ABCD", text: $code)
                    .textInputAutocapitalization(.characters)
                    .autocorrectionDisabled()
                    .font(.title2.monospaced())
                    .onChange(of: code) { _, value in code = LobbyRules.normalizeCode(value) }
                    .accessibilityIdentifier("code-field")
                Button("Join") { store.join(code: code, name: cleanName) }
                    .disabled(!LobbyRules.isValidCode(code))
                    .accessibilityIdentifier("join-button")
            }
        }
        .navigationTitle("Aranda Faces")
        .alert(
            "Could not stay in the lobby",
            isPresented: Binding(get: { store.refusal != nil }, set: { if !$0 { store.refusal = nil } }),
            presenting: store.refusal
        ) { _ in
            Button("OK", role: .cancel) {}
        } message: { refusal in
            Text(refusal.message)
        }
        .onAppear { lastLobby = Identity.lobbyCode }
    }
}

import SwiftUI

@main
struct ClientHubApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var session = SessionStore()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            ContentRoot()
                .environment(session)
                .environment(QuickActions.shared)
                .tint(.accentFill)
                .task { await session.restore() }
                .onChange(of: scenePhase) { _, phase in session.scenePhaseChanged(phase) }
        }
    }
}

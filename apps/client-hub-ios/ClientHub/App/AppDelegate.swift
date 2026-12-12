import UIKit

/// Home-screen quick actions (long-press the app icon): the scene delegate hands them to QuickActions.
final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, configurationForConnecting connectingSceneSession: UISceneSession, options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default", sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        if let item = connectionOptions.shortcutItem { QuickActions.shared.handle(item) }
    }
    func windowScene(_ windowScene: UIWindowScene, performActionFor shortcutItem: UIApplicationShortcutItem, completionHandler: @escaping (Bool) -> Void) {
        completionHandler(QuickActions.shared.handle(shortcutItem))
    }
}

enum QuickAction: String {
    case joinQR = "com.alisamadii.clienthub.join-qr"
    case scan = "com.alisamadii.clienthub.scan"
    case members = "com.alisamadii.clienthub.members"
}

/// The pending quick action until RootView consumes it (the app may still be unlocking).
@Observable @MainActor
final class QuickActions {
    static let shared = QuickActions()
    var pending: QuickAction? = {
        #if DEBUG
        // Simulator screenshots: SIMCTL_CHILD_CLIENTHUB_DEBUG_ROUTE=join-qr|scan|members
        if let route = ProcessInfo.processInfo.environment["CLIENTHUB_DEBUG_ROUTE"] { return QuickAction(rawValue: "com.alisamadii.clienthub.\(route)") }
        #endif
        return nil
    }()

    @discardableResult
    nonisolated func handle(_ item: UIApplicationShortcutItem) -> Bool {
        guard let action = QuickAction(rawValue: item.type) else { return false }
        Task { @MainActor in QuickActions.shared.pending = action }
        return true
    }
}

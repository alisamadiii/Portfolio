import SwiftUI

/// The signed-in user, their projects and the selected one. The session token lives in the Keychain;
/// every API call carries it as a bearer token. 401 anywhere signs out.
@Observable @MainActor
final class SessionStore {
    enum State: Equatable { case loading, signedOut, locked, signedIn }

    private struct Stored: Codable { var token: String; var email: String; var faceID: Bool }
    private static let storedKey = "session"
    private static let projectKey = "selectedProjectId"

    private(set) var state: State = .loading
    private(set) var user: AppUser?
    private(set) var email: String?
    private(set) var projects: [Project] = []
    private(set) var projectsError: String?
    var faceIDEnabled = false { didSet { persist() } }
    var selectedProjectId: String? {
        didSet { UserDefaults.standard.set(selectedProjectId, forKey: Self.projectKey) }
    }
    /// Bumped whenever the tabs should reload (project switch, foreground after a purchase).
    private(set) var reloadToken = 0

    let api: APIClient
    let auth: AuthAPI
    private var token: String?

    init() {
        api = APIClient()
        auth = AuthAPI(client: api)
        api.tokenProvider = { [weak self] in self?.token }
        api.onUnauthorized = { [weak self] in self?.signOut() }
        selectedProjectId = UserDefaults.standard.string(forKey: Self.projectKey)
    }

    var selectedProject: Project? {
        projects.first { $0.id == selectedProjectId } ?? projects.first
    }
    var hasLoyaltyProgram: Bool { (selectedProject?.loyalty.state ?? "draft") != "draft" }

    // MARK: - Lifecycle

    func restore() async {
        #if DEBUG
        // Simulator runs: `SIMCTL_CHILD_CLIENTHUB_DEBUG_TOKEN=<session token> xcrun simctl launch …` skips the email code.
        if let debugToken = ProcessInfo.processInfo.environment["CLIENTHUB_DEBUG_TOKEN"], !debugToken.isEmpty {
            token = debugToken
            email = "debug@localhost"
            state = .signedIn
            await loadProjects()
            return
        }
        #endif
        guard let data = Keychain.load(Self.storedKey), let stored = try? JSONDecoder().decode(Stored.self, from: data) else {
            state = .signedOut
            return
        }
        token = stored.token
        email = stored.email
        faceIDEnabled = stored.faceID
        state = stored.faceID && BiometricGate.isAvailable ? .locked : .signedIn
        if state == .signedIn { await loadProjects() }
    }

    func unlock() async -> Bool {
        guard await BiometricGate.authenticate() else { return false }
        state = .signedIn
        await loadProjects()
        return true
    }

    func signedIn(token: String, user: AppUser?, email: String, faceID: Bool) async {
        self.token = token
        self.user = user
        self.email = email
        self.faceIDEnabled = faceID
        persist()
        state = .signedIn
        await loadProjects()
    }

    func signOut() {
        let old = token
        token = nil
        user = nil
        projects = []
        Keychain.delete(Self.storedKey)
        state = .signedOut
        if let old { Task { await auth.signOut(token: old) } }
    }

    func scenePhaseChanged(_ phase: ScenePhase) {
        guard phase == .active, state == .signedIn else { return }
        Task { await loadProjects() }
    }

    // MARK: - Projects

    func loadProjects() async {
        do {
            let res: ProjectsResponse = try await api.query("ownerApp.projects")
            projects = res.projects
            user = res.user
            projectsError = nil
            if selectedProject == nil || !projects.contains(where: { $0.id == selectedProjectId }) {
                selectedProjectId = projects.first?.id
            }
            reloadToken += 1
        } catch {
            projectsError = (error as? APIError)?.message ?? error.localizedDescription
        }
    }

    func select(_ project: Project) {
        guard project.id != selectedProjectId else { return }
        selectedProjectId = project.id
        reloadToken += 1
    }

    private func persist() {
        guard let token, let email else { return }
        if let data = try? JSONEncoder().encode(Stored(token: token, email: email, faceID: faceIDEnabled)) {
            Keychain.save(data, for: Self.storedKey)
        }
    }
}

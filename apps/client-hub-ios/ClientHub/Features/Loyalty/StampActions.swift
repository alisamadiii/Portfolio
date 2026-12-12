import SwiftUI

/// Stamp / reward / undo against loyalty.members.act, with the 5 s Undo window the UI shows
/// (the server accepts 30 s). Shared by the member screen, the scan sheet and the add-member sheet.
@Observable @MainActor
final class StampActions {
    static let undoUI: Duration = .seconds(5)

    private(set) var busy = false
    private(set) var undoUntil: Date?
    var error: String?
    private var undoTask: Task<Void, Never>?

    var canUndo: Bool { (undoUntil ?? .distantPast) > Date() }

    /// Runs the action, returns the member as the server now sees it.
    func perform(_ action: String, projectId: String, memberId: String, api: APIClient) async -> MemberRow? {
        guard !busy else { return nil }
        busy = true
        defer { busy = false }
        do {
            let row: MemberRow = try await api.mutate("loyalty.members.act", ActInput(projectId: projectId, memberId: memberId, action: action))
            error = nil
            if action == "undo" { clearUndo() } else { startUndoWindow() }
            return row
        } catch {
            self.error = (error as? APIError)?.message ?? error.localizedDescription
            return nil
        }
    }

    private func startUndoWindow() {
        undoUntil = Date().addingTimeInterval(5)
        undoTask?.cancel()
        undoTask = Task { [weak self] in
            try? await Task.sleep(for: StampActions.undoUI)
            guard !Task.isCancelled else { return }
            self?.undoUntil = nil
        }
    }

    func clearUndo() {
        undoTask?.cancel()
        undoUntil = nil
    }
}

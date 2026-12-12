import SwiftUI

/// One member: pass, Add a stamp / Give reward, Undo (5 s), contact rows.
struct MemberView: View {
    let memberId: String
    let design: LoyaltyDesign
    @Environment(SessionStore.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var member: MemberRow?
    @State private var loadError: String?
    @State private var actions = StampActions()
    @State private var toast: String?
    @State private var tick = 0

    private var required: Int { design.stampsRequired }

    var body: some View {
        ScrollView {
            if let m = member {
                VStack(spacing: 18) {
                    VStack(spacing: 8) {
                        Avatar(name: m.name, size: 76)
                        Text(m.name).font(.system(size: 26, weight: .bold)).multilineTextAlignment(.center)
                        Text("Member since \(m.createdAt.formatted(.dateTime.month(.abbreviated).day())) · \(walletText(m.walletStatus))")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    PassCardView(design: design, memberName: m.name, stamps: m.stamps)
                    Text(progressText(m)).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    HStack(spacing: 10) {
                        if m.stamps >= required {
                            PrimaryButton(title: "Give reward", systemImage: "gift", loading: actions.busy) { Task { await act("redeem") } }
                        } else {
                            PrimaryButton(title: "Add a stamp", systemImage: "plus", loading: actions.busy) { Task { await act("stamp") } }
                        }
                        if actions.canUndo {
                            SecondaryButton(title: "Undo", systemImage: "arrow.uturn.backward") { Task { await act("undo") } }
                                .transition(.opacity)
                        }
                    }
                    .animation(Motion.fade, value: actions.canUndo)
                    InsetGroup {
                        InsetRow(title: "Phone") { EmptyView() } trailing: {
                            if let phone = m.phone, let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") {
                                Button(phone) { openURL(url) }.foregroundStyle(Color(hex: "#007AFF"))
                            } else { Text("—").foregroundStyle(.secondary) }
                        }
                        InsetRow(title: "Email") { EmptyView() } trailing: {
                            Button(m.email) { openURL(URL(string: "mailto:\(m.email)")!) }.foregroundStyle(.secondary).lineLimit(1).truncationMode(.middle)
                        }
                        InsetRow(title: "Rewards used", divider: false) { EmptyView() } trailing: { Text("\(m.rewardsRedeemed)").foregroundStyle(.secondary) }
                    }
                }
                .padding(.horizontal, Metrics.screenMargin).padding(.bottom, 120)
            } else if let loadError {
                ContentUnavailableView("Couldn't load", systemImage: "wifi.exclamationmark", description: Text(loadError)).padding(.top, 60)
            } else {
                ProgressView().padding(.top, 80)
            }
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarBackButtonHidden()
        .toolbar {
            ToolbarItem(placement: .topBarLeading) { AdaptiveBackButton(title: "Loyalty") { dismiss() } }
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button { Task { await act("undo") } } label: { Label("Remove last stamp", systemImage: "arrow.uturn.backward") }
                    if let m = member, let leadId = m.leadId {
                        Button { openURL(URL(string: "\(hubURL)/inbox?c=lead-\(leadId)")!) } label: { Label("Open in Inbox", systemImage: "tray") }
                    }
                    if let phone = member?.phone, let url = URL(string: "tel:\(phone.filter { $0.isNumber || $0 == "+" })") {
                        Button { openURL(url) } label: { Label("Call", systemImage: "phone") }
                    }
                    if let m = member {
                        Button { openURL(URL(string: "mailto:\(m.email)")!) } label: { Label("Email", systemImage: "envelope") }
                    }
                } label: {
                    ToolbarIcon(systemImage: "ellipsis", label: "More")
                }
            }
        }
        .toast($toast)
        .task { await load() }
        .sensoryFeedback(.success, trigger: member?.stamps) { old, new in (old ?? 0) < (new ?? 0) }
        .sensoryFeedback(.impact(weight: .light), trigger: member?.stamps) { old, new in (old ?? 0) > (new ?? 0) }
    }

    private var hubURL: String { session.api.hubURL }

    private func walletText(_ status: String) -> String {
        switch status {
        case "added": return "In Apple Wallet"
        case "removed": return "Removed from Wallet"
        default: return "Not in Wallet yet"
        }
    }

    private func progressText(_ m: MemberRow) -> String {
        let left = required - m.stamps
        if left <= 0 { return "Reward ready: \(design.rewardText)" }
        return "\(left) more \(left == 1 ? "visit" : "visits") to \(design.rewardText)"
    }

    private func load() async {
        guard let projectId = session.selectedProjectId else { return }
        do {
            let d: MemberDetail = try await session.api.query("loyalty.members.detail", MemberInput(projectId: projectId, memberId: memberId))
            member = d.member
        } catch {
            loadError = (error as? APIError)?.message ?? error.localizedDescription
        }
    }

    /// Optimistic: the stamp pops in now, rolls back with the server's message on failure.
    private func act(_ action: String) async {
        guard let projectId = session.selectedProjectId, var optimistic = member else { return }
        let before = optimistic
        switch action {
        case "stamp": optimistic.stamps += 1
        case "redeem": optimistic.stamps = max(0, optimistic.stamps - required); optimistic.rewardsRedeemed += 1
        default: break
        }
        withAnimation(Motion.bouncy(reduce: reduce)) { member = optimistic }
        if let row = await actions.perform(action, projectId: projectId, memberId: memberId, api: session.api) {
            withAnimation(Motion.bouncy(reduce: reduce)) { member = row }
        } else {
            withAnimation(Motion.fade) { member = before }
            if let e = actions.error { toast = e }
        }
    }
}

import SwiftUI

enum AppTab: Hashable { case business, loyalty, scan }

/// Business · Loyalty · Scan. Scan is an action: it opens the scanner and returns to the last tab.
struct RootView: View {
    @Environment(SessionStore.self) private var session
    @Environment(QuickActions.self) private var quickActions
    @State private var tab: AppTab = .business
    @State private var lastContentTab: AppTab = .business
    @State private var showScanner = false
    @State private var showJoinQR = false
    @State private var arrived = false

    var body: some View {
        Group {
            if #available(iOS 26, *) {
                TabView(selection: $tab) {
                    Tab("Business", systemImage: "storefront", value: AppTab.business) { BusinessView() }
                    Tab("Loyalty", systemImage: "seal", value: AppTab.loyalty) { LoyaltyView(showScanner: $showScanner, showJoinQR: $showJoinQR) }
                    if session.hasLoyaltyProgram {
                        // The search role renders as the separate glass circle: Scan lives there.
                        Tab("Scan", systemImage: "qrcode.viewfinder", value: AppTab.scan, role: .search) { Color.clear }
                    }
                }
            } else {
                TabView(selection: $tab) {
                    BusinessView().tabItem { Label("Business", systemImage: "storefront") }.tag(AppTab.business)
                    LoyaltyView(showScanner: $showScanner, showJoinQR: $showJoinQR).tabItem { Label("Loyalty", systemImage: "seal") }.tag(AppTab.loyalty)
                    if session.hasLoyaltyProgram {
                        Color.clear.tabItem { Label("Scan", systemImage: "qrcode.viewfinder") }.tag(AppTab.scan)
                    }
                }
            }
        }
        .tint(.accentFill)
        .offset(y: arrived ? 0 : 24)
        .opacity(arrived ? 1 : 0)
        .animation(Motion.soft, value: arrived)
        .arriveTask($arrived)
        .sensoryFeedback(.selection, trigger: tab)
        .onChange(of: tab) { _, new in
            if new == .scan { showScanner = true; tab = lastContentTab } else { lastContentTab = new }
        }
        .fullScreenCover(isPresented: $showScanner) { ScannerScreen() }
        .fullScreenCover(isPresented: $showJoinQR) { JoinQRView() }
        .onChange(of: quickActions.pending, initial: true) { _, action in consume(action) }
        .onChange(of: session.projects.isEmpty) { _, _ in consume(quickActions.pending) }
    }

    private func consume(_ action: QuickAction?) {
        guard let action, !session.projects.isEmpty else { return }
        quickActions.pending = nil
        switch action {
        case .joinQR: tab = .loyalty; showJoinQR = true
        case .scan: if session.hasLoyaltyProgram { showScanner = true }
        case .members: tab = .loyalty
        }
    }
}

/// Top-left project switcher: logo + short name + chevron. Lists every site the user can open.
struct ProjectChip: View {
    @Environment(SessionStore.self) private var session

    var body: some View {
        if let project = session.selectedProject {
            Menu {
                ForEach(session.projects) { p in
                    Button {
                        session.select(p)
                    } label: {
                        if p.id == project.id { Label(p.name, systemImage: "checkmark") } else { Text(p.name) }
                        if let domain = p.domain { Text(domain) }
                    }
                }
                Divider()
                Text("Need another site added? Ask your agency.")
            } label: {
                HStack(spacing: 8) {
                    BusinessLogo(url: project.logoUrl, name: project.shortName, size: 26)
                    Text(project.shortName).font(.subheadline.weight(.semibold)).foregroundStyle(.primary).lineLimit(1)
                    Image(systemName: "chevron.down").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                }
                .chromeCapsule()
            }
            .sensoryFeedback(.selection, trigger: session.selectedProjectId)
        } else {
            Color.clear.frame(height: 44)
        }
    }
}

/// Avatar (initials) → account sheet.
struct AccountButton: View {
    @Environment(SessionStore.self) private var session
    @State private var open = false

    var body: some View {
        Button { open = true } label: {
            Circle().fill(Color(.tertiarySystemFill))
                .overlay(Text(initials).font(.footnote.weight(.semibold)).foregroundStyle(.primary))
                .frame(width: 36, height: 36)
        }
        .accessibilityLabel("Account")
        .sheet(isPresented: $open) { AccountSheet() }
    }

    private var initials: String {
        let name = session.user?.name ?? session.email ?? "?"
        let parts = name.split(separator: " ")
        if parts.count >= 2 { return "\(parts[0].prefix(1))\(parts[1].prefix(1))".uppercased() }
        return String(name.prefix(2)).uppercased()
    }
}

struct AccountSheet: View {
    @Environment(SessionStore.self) private var session
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        @Bindable var session = session
        NavigationStack {
            List {
                Section {
                    HStack(spacing: 12) {
                        Avatar(name: session.user?.name ?? session.email ?? "?", size: 44)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(session.user?.name ?? "Client Hub").font(.body.weight(.semibold))
                            Text(session.user?.email ?? session.email ?? "").font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
                if BiometricGate.isAvailable {
                    Section {
                        Toggle(isOn: $session.faceIDEnabled) {
                            Label { Text("Use Face ID"); Text("Opens the app without a code.").font(.footnote).foregroundStyle(.secondary) } icon: { Image(systemName: "faceid") }
                        }
                        .tint(.successGreen)
                    }
                }
                Section {
                    Link(destination: URL(string: "mailto:a@alisamadii.com")!) { Label("Email your agency", systemImage: "envelope") }
                    Link(destination: URL(string: "tel:9042742126")!) { Label("Call your agency", systemImage: "phone") }
                }
                Section {
                    Button("Sign out", role: .destructive) { dismiss(); session.signOut() }
                }
            }
            .navigationTitle("Account")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
    }
}

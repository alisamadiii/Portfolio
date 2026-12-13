import SwiftUI

/// Owner turns the phone to the customer: full-screen sign-up QR in the card color, live "joined".
struct JoinQRView: View {
    @Environment(SessionStore.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var overview: LoyaltyOverview?
    @State private var joined: Signup?
    @State private var since = Date()
    /// Goes in the QR link as `?s=`; the sign-up page sends it back, so this screen only reacts to its own customer.
    @State private var joinSession = UUID().uuidString.lowercased()
    @State private var countdown = 5
    @State private var showCompose = false
    @State private var showAddMember = false
    @State private var stampedName: String?
    @State private var toast: String?
    @State private var actions = StampActions()

    private var cardHex: String { overview?.design.cardColor ?? "#1F4D3A" }
    private var fg: Color { onColor(cardHex) }
    private func sessionUrl(_ joinUrl: String) -> String { "\(joinUrl)\(joinUrl.contains("?") ? "&" : "?")s=\(joinSession)" }

    var body: some View {
        ZStack {
            Color(hex: cardHex).ignoresSafeArea()
            RadialGradient(colors: [.white.opacity(0.18), .clear], center: .top, startRadius: 20, endRadius: 420).ignoresSafeArea()
            VStack(spacing: 0) {
                HStack {
                    closeButton
                    Spacer()
                    Label("Full brightness", systemImage: "sun.max").font(.footnote.weight(.semibold))
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(.white.opacity(0.16), in: Capsule())
                }
                .padding(.horizontal, Metrics.screenMargin)
                Spacer(minLength: 12)
                if let overview {
                    BusinessLogo(url: overview.design.logoUrl, name: overview.design.businessName, size: 56)
                    Text("Join our rewards").font(.system(size: 30, weight: .bold)).padding(.top, 12)
                    Text("Collect \(overview.design.stampsRequired) stamps, get \(overview.design.rewardText.lowercasedFirst)")
                        .font(.callout).opacity(0.82).multilineTextAlignment(.center).padding(.horizontal, 24)
                    ZStack {
                        if let joined {
                            joinedCard(joined, overview: overview).transition(.opacity.combined(with: .scale(scale: 0.96)))
                        } else {
                            qrCard(sessionUrl(overview.joinUrl)).transition(.opacity)
                        }
                    }
                    .padding(.top, 22)
                    .animation(reduce ? Motion.fade : .easeInOut(duration: 0.45), value: joined)
                    if joined != nil { Confetti() } else { Spacer().frame(height: 140) }
                } else {
                    ProgressView().tint(fg)
                }
                Spacer()
                VStack(spacing: 10) {
                    if MessageCompose.canSend {
                        Button { showCompose = true } label: {
                            Label("Text me the link", systemImage: "bubble.left")
                                .font(.subheadline.weight(.semibold))
                                .frame(minHeight: 44).padding(.horizontal, 22)
                        }
                        .modifier(GlassOrTint(fg: fg))
                    }
                    Button("Add them myself") { showAddMember = true }.font(.subheadline).opacity(0.9)
                    if let overview {
                        Text(overview.joinUrl.replacingOccurrences(of: "https://", with: "")).font(.caption).opacity(0.7)
                    }
                }
                .padding(.bottom, 16)
            }
            .foregroundStyle(fg)
        }
        .statusBarHidden(false)
        .keepScreenBright()
        .toast($toast)
        .task { await load() }
        .task(id: overview?.joinUrl) { await poll() }
        .task(id: joined?.id) {
            guard joined != nil else { return }
            countdown = 5
            while countdown > 0 {
                try? await Task.sleep(for: .seconds(1))
                if Task.isCancelled { return }
                countdown -= 1
            }
            withAnimation { joined = nil }
        }
        .sensoryFeedback(.success, trigger: joined?.id) { _, new in new != nil }
        .sheet(isPresented: $showCompose) {
            MessageCompose(body: "Join our rewards card: \(overview.map { sessionUrl($0.joinUrl) } ?? "")") { showCompose = false }
                .ignoresSafeArea()
        }
        .sheet(isPresented: $showAddMember) {
            if let overview { AddMemberView(design: overview.design) { toast = $0 } }
        }
    }

    private var closeButton: some View {
        Group {
            if #available(iOS 26, *) {
                BarIconButton(systemImage: "xmark", label: "Close") { dismiss() }
            } else {
                Button("Done") { dismiss() }.font(.body.weight(.semibold))
            }
        }
        .accessibilityLabel("Close")
    }

    private func qrCard(_ url: String) -> some View {
        VStack(spacing: 14) {
            QRImage(string: url).frame(width: 216, height: 216)
            Label("Point your camera here", systemImage: "qrcode.viewfinder").font(.footnote.weight(.semibold)).foregroundStyle(Color(hex: "#1C1C1E"))
        }
        .padding(22)
        .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    private func joinedCard(_ s: Signup, overview: LoyaltyOverview) -> some View {
        VStack(spacing: 10) {
            Circle().fill(Color(hex: overview.design.accent)).frame(width: 64, height: 64)
                .overlay(Image(systemName: "checkmark").font(.system(size: 28, weight: .heavy)).foregroundStyle(onColor(overview.design.accent)))
                .transition(.scale(scale: 0.3).combined(with: .opacity))
            let first = s.name.split(separator: " ").first.map(String.init) ?? s.name
            let existed = s.existed == true
            Text(existed ? "\(first) already has a card" : "\(first) joined").font(.title2.weight(.bold)).multilineTextAlignment(.center)
            if let stampedName {
                Text("Stamp added for \(stampedName).").font(.subheadline).foregroundStyle(.secondary)
            } else {
                Text(existed ? "They are already a member. Add a stamp now?" : "Their card is ready. Add the first stamp now?")
                    .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                PrimaryButton(title: existed ? "Add a stamp" : "Add first stamp", systemImage: "plus", loading: actions.busy) { Task { await firstStamp(s) } }.padding(.top, 4)
            }
            Label("Back to the QR in \(countdown) s", systemImage: "circle.dotted").font(.caption).foregroundStyle(.tertiary)
        }
        .foregroundStyle(Color(hex: "#1C1C1E"))
        .padding(22)
        .frame(width: 260)
        .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
    }

    // MARK: - Data

    private func load() async {
        guard let projectId = session.selectedProjectId else { return }
        overview = try? await session.api.query("ownerApp.loyalty.overview", OverviewInput(projectId: projectId, tz: TimeZone.current.identifier))
    }

    /// Every 2 s: the customer who signed up from this screen's link swaps the QR for the success card.
    /// The next QR gets a new session id, so one sign-up shows once.
    private func poll() async {
        guard overview != nil, let projectId = session.selectedProjectId else { return }
        since = Date()
        while !Task.isCancelled {
            try? await Task.sleep(for: .seconds(2))
            if Task.isCancelled { return }
            guard let res: Signups = try? await session.api.query("ownerApp.loyalty.signups", SignupsInput(projectId: projectId, since: since, session: joinSession)) else { continue }
            since = res.now
            if let first = res.rows.first, joined == nil {
                stampedName = nil
                countdown = 5
                joinSession = UUID().uuidString.lowercased()
                withAnimation { joined = first }
            }
        }
    }

    private func firstStamp(_ s: Signup) async {
        guard let projectId = session.selectedProjectId else { return }
        if let row = await actions.perform("stamp", projectId: projectId, memberId: s.id, api: session.api) {
            stampedName = row.name.split(separator: " ").first.map(String.init) ?? row.name
            countdown = 5
        } else if let error = actions.error {
            toast = error
        }
    }
}

/// Glass capsule on 26; translucent white-16% rounded rect on Classic (the screen is a dark card color).
private struct GlassOrTint: ViewModifier {
    let fg: Color
    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.buttonStyle(.glass).buttonBorderShape(.capsule)
        } else {
            content.foregroundStyle(fg).background(.white.opacity(0.16), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }
}

extension String {
    var lowercasedFirst: String { prefix(1).lowercased() + dropFirst() }
}

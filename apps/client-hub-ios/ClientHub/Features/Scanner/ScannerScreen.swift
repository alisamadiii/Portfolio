import AVFoundation
import SwiftUI
import VisionKit

/// Full-screen camera. QR payload = the member's 10-char serial → lookup → result sheet.
struct ScannerScreen: View {
    @Environment(SessionStore.self) private var session
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @State private var permission: AVAuthorizationStatus = AVCaptureDevice.authorizationStatus(for: .video)
    @State private var found: ScanMember?
    @State private var design: LoyaltyDesign?
    @State private var scanning = true
    @State private var typing = false
    @State private var typed = ""
    @State private var toast: String?
    @State private var lookingUp = false
    @State private var frameSnap = false

    private var canUseCamera: Bool { permission == .authorized }
    private var visionKit: Bool { DataScannerViewController.isSupported && DataScannerViewController.isAvailable }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if canUseCamera {
                if visionKit {
                    DataScannerView(active: scanning && found == nil) { handle($0) }.ignoresSafeArea()
                } else {
                    AVScannerView(active: scanning && found == nil) { handle($0) }.ignoresSafeArea()
                }
                cornerFrame
            } else if permission == .denied || permission == .restricted {
                CameraDenied { openURL(URL(string: UIApplication.openSettingsURLString)!) } typeCode: { typing = true }
            } else {
                ProgressView().tint(.white)
            }
            VStack {
                HStack {
                    closeButton
                    Spacer()
                    typeCodeButton
                }
                .padding(.horizontal, Metrics.screenMargin)
                Spacer()
                if lookingUp { ProgressView().tint(.white).padding(.bottom, 40) }
            }
        }
        .preferredColorScheme(.dark)
        .toast($toast)
        .task {
            if permission == .notDetermined {
                let ok = await AVCaptureDevice.requestAccess(for: .video)
                permission = ok ? .authorized : .denied
            }
            if let projectId = session.selectedProjectId {
                let o: LoyaltyOverview? = try? await session.api.query("ownerApp.loyalty.overview", OverviewInput(projectId: projectId, tz: TimeZone.current.identifier))
                design = o?.design
            }
        }
        .alert("Type the card code", isPresented: $typing) {
            TextField("10 characters", text: $typed).textInputAutocapitalization(.characters).autocorrectionDisabled()
            Button("Find") { Task { await lookup(typed) } }
            Button("Cancel", role: .cancel) { typed = "" }
        } message: {
            Text("It's printed under the QR on the card.")
        }
        .sheet(item: $found, onDismiss: { scanning = true }) { member in
            if let design {
                ScanResultSheet(initial: member, design: design) { found = nil }
            }
        }
        .sensoryFeedback(.impact(weight: .light), trigger: frameSnap) { _, new in new }
    }

    private var cornerFrame: some View {
        CornerFrame()
            .stroke(.white, style: StrokeStyle(lineWidth: 3, lineCap: .round))
            .frame(width: 200, height: 200)
            .scaleEffect(frameSnap ? 0.9 : 1)
            .opacity(frameSnap ? 0.4 : 1)
            .animation(.easeOut(duration: 0.25), value: frameSnap)
    }

    private var closeButton: some View {
        Group {
            if #available(iOS 26, *) {
                BarIconButton(systemImage: "xmark", label: "Close") { dismiss() }
            } else {
                Button("Done") { dismiss() }.font(.body.weight(.semibold)).foregroundStyle(.white).frame(height: 44)
            }
        }
        .accessibilityLabel("Close")
    }

    private var typeCodeButton: some View {
        Group {
            if #available(iOS 26, *) {
                Button("Type code") { typing = true }.font(.subheadline.weight(.semibold)).padding(.horizontal, 4).frame(height: Metrics.labelHeight(44))
                    .buttonStyle(.glass).buttonBorderShape(.capsule)
            } else {
                Button("Type code") { typing = true }.font(.body.weight(.semibold)).foregroundStyle(.white).frame(height: 44)
            }
        }
    }

    private func handle(_ payload: String) {
        guard scanning, found == nil, !lookingUp else { return }
        scanning = false
        frameSnap = true
        Task {
            await lookup(payload)
            try? await Task.sleep(for: .milliseconds(300))
            frameSnap = false
            if found == nil { scanning = true }
        }
    }

    private func lookup(_ raw: String) async {
        guard let projectId = session.selectedProjectId else { return }
        let serial = raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased().replacingOccurrences(of: "LOY-", with: "")
        guard serial.count >= 4 else { toast = "Enter the whole code."; return }
        lookingUp = true
        defer { lookingUp = false }
        do {
            let m: ScanMember = try await session.api.query("ownerApp.loyalty.lookup", LookupInput(projectId: projectId, serial: serial))
            typed = ""
            found = m
        } catch {
            toast = (error as? APIError)?.message ?? "We couldn't find that card."
        }
    }
}

/// Four rounded corners around the scan area.
struct CornerFrame: Shape {
    func path(in rect: CGRect) -> Path {
        var p = Path()
        let l: CGFloat = 36, r: CGFloat = 14
        for (sx, sy) in [(1.0, 1.0), (-1.0, 1.0), (1.0, -1.0), (-1.0, -1.0)] {
            let ox = sx > 0 ? rect.minX : rect.maxX
            let oy = sy > 0 ? rect.minY : rect.maxY
            p.move(to: CGPoint(x: ox + sx * l, y: oy))
            p.addLine(to: CGPoint(x: ox + sx * r, y: oy))
            p.addQuadCurve(to: CGPoint(x: ox, y: oy + sy * r), control: CGPoint(x: ox, y: oy))
            p.addLine(to: CGPoint(x: ox, y: oy + sy * l))
        }
        return p
    }
}

struct CameraDenied: View {
    let openSettings: () -> Void
    let typeCode: () -> Void
    var body: some View {
        VStack(spacing: 14) {
            Image(systemName: "camera.fill").font(.system(size: 40)).foregroundStyle(.white.opacity(0.7))
            Text("Allow the camera to scan cards").font(.title3.weight(.semibold)).foregroundStyle(.white)
            Text("Settings › Client Hub › Camera. Or type the code under the QR.").font(.subheadline).foregroundStyle(.white.opacity(0.7)).multilineTextAlignment(.center)
            PrimaryButton(title: "Allow camera in Settings", fullWidth: false, action: openSettings)
            Button("Type code", action: typeCode).foregroundStyle(.white)
        }
        .padding(32)
    }
}

/// Shown over the camera after a card is found. Floating inset sheet on iOS 26, standard sheet on Classic.
struct ScanResultSheet: View {
    let initial: ScanMember
    let design: LoyaltyDesign
    var onScanAgain: () -> Void
    @Environment(SessionStore.self) private var session
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var member: ScanMember
    @State private var actions = StampActions()
    @State private var added = 0
    @State private var touched = false
    @State private var toast: String?

    init(initial: ScanMember, design: LoyaltyDesign, onScanAgain: @escaping () -> Void) {
        self.initial = initial
        self.design = design
        self.onScanAgain = onScanAgain
        _member = State(initialValue: initial)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Label(added > 0 ? (member.stamps >= member.required ? "Reward ready" : "Stamp added") : "Card found", systemImage: "checkmark")
                .font(.subheadline.weight(.semibold)).foregroundStyle(Color.successGreen)
                .contentTransition(.opacity)
            HStack(spacing: 14) {
                Avatar(name: member.name, size: 50)
                VStack(alignment: .leading, spacing: 2) {
                    Text(member.name).font(.title2.weight(.bold)).lineLimit(1)
                    Text(relativeDays(member.lastVisitAt)).font(.subheadline).foregroundStyle(.secondary)
                }
            }
            PassCardView(design: design, memberName: member.name, stamps: member.stamps)
            if member.stamps >= member.required {
                PrimaryButton(title: "Give reward", systemImage: "gift", loading: actions.busy) { Task { await act("redeem") } }
            } else {
                PrimaryButton(title: added > 0 ? "Add another stamp" : "Add a stamp", systemImage: "plus", loading: actions.busy) { Task { await act("stamp") } }
            }
            HStack {
                Button(added > 0 ? "Scan next" : "Not \(member.firstName)? Scan again") { onScanAgain() }
                    .foregroundStyle(Color(hex: "#007AFF"))
                Spacer()
                if actions.canUndo {
                    SecondaryButton(title: "Undo", systemImage: "arrow.uturn.backward") { Task { await act("undo") } }.transition(.opacity)
                }
            }
            .animation(Motion.fade, value: actions.canUndo)
        }
        .padding(.horizontal, 18).padding(.top, 18).padding(.bottom, 8)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .presentationBackground(Color(.systemGroupedBackground))
        .preferredColorScheme(nil)
        .toast($toast)
        .sensoryFeedback(.success, trigger: added)
        .simultaneousGesture(TapGesture().onEnded { touched = true })
        .task(id: added) {
            // After a stamp, go back to scanning once the Undo window closes, unless the owner is still here.
            guard added > 0 else { return }
            touched = false
            try? await Task.sleep(for: StampActions.undoUI)
            if !Task.isCancelled, !touched { onScanAgain() }
        }
    }

    private func act(_ action: String) async {
        guard let projectId = session.selectedProjectId else { return }
        let before = member
        var optimistic = member
        switch action {
        case "stamp": optimistic.stamps += 1
        case "redeem": optimistic.stamps = max(0, optimistic.stamps - member.required); optimistic.rewardsRedeemed += 1
        default: break
        }
        withAnimation(Motion.bouncy(reduce: reduce)) { member = optimistic }
        if let row = await actions.perform(action, projectId: projectId, memberId: member.id, api: session.api) {
            withAnimation(Motion.bouncy(reduce: reduce)) {
                member.stamps = row.stamps
                member.rewardsRedeemed = row.rewardsRedeemed
                member.lastVisitAt = row.lastVisitAt
                member.full = row.stamps >= member.required
            }
            if action != "undo" { added += 1 } else { touched = true }
        } else {
            withAnimation(Motion.fade) { member = before }
            if let e = actions.error { toast = e }
        }
    }
}

import SwiftUI

/// Staff signs a customer up at the counter, then hands over the Wallet card by AirDrop or a QR.
/// The customer only ever sees the native Wallet sheet; no website.
struct AddMemberView: View {
    let design: LoyaltyDesign
    var onToast: (String) -> Void = { _ in }
    @Environment(SessionStore.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var email = ""
    @State private var phone = ""
    @State private var saving = false
    @State private var error: String?
    @State private var result: AddMemberResult?
    @State private var passFile: URL?
    @State private var showQR = false
    @State private var stamped = false
    @State private var actions = StampActions()
    @FocusState private var focus: Field?
    private enum Field { case name, email, phone }

    var body: some View {
        NavigationStack {
            Group {
                if let result { handoff(result) } else { form }
            }
            .navigationTitle(result == nil ? "Add a member" : (result!.existed ? "Already a member" : "Card ready"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button(result == nil ? "Cancel" : "Done") { dismiss() } }
            }
        }
        .presentationDetents([.large])
    }

    private var form: some View {
        Form {
            Section {
                TextField("Name", text: $name).textContentType(.name).focused($focus, equals: .name).submitLabel(.next).onSubmit { focus = .email }
                TextField("Email", text: $email).textContentType(.emailAddress).keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .focused($focus, equals: .email).submitLabel(.next).onSubmit { focus = .phone }
                TextField("Phone (optional)", text: $phone).textContentType(.telephoneNumber).keyboardType(.phonePad).focused($focus, equals: .phone)
            } footer: {
                Text("The email is how they get their card back if they lose it. Nothing else is sent.")
            }
            if let error { Section { Text(error).foregroundStyle(.red).font(.footnote) } }
            Section {
                PrimaryButton(title: "Create their card", systemImage: "wallet.pass", loading: saving) { Task { await save() } }
                    .listRowInsets(EdgeInsets()).listRowBackground(Color.clear)
            }
        }
        .onAppear { focus = .name }
    }

    private func handoff(_ r: AddMemberResult) -> some View {
        ScrollView {
            VStack(spacing: 18) {
                PassCardView(design: design, memberName: r.member.name, stamps: r.member.stamps, stampSize: 28)
                Text(r.existed ? "\(r.member.firstName) already has a card. Hand it over again or add a stamp." : "Hand the card to \(r.member.firstName). Their iPhone shows the Add to Wallet sheet.")
                    .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                VStack(spacing: 10) {
                    if let passFile {
                        ShareLink(item: passFile, preview: SharePreview("\(design.cardName) card", image: Image("AgencyLogo"))) {
                            shareLabel("AirDrop to their iPhone", "wave.3.right")
                        }
                        .modifier(PrimaryShareStyle())
                    } else if r.applePassUrl != nil {
                        HStack(spacing: 8) { ProgressView(); Text("Preparing the Wallet card…").font(.subheadline).foregroundStyle(.secondary) }.frame(minHeight: 44)
                    }
                    SecondaryButton(title: showQR ? "Hide QR" : "Show QR for their camera", systemImage: "qrcode", size: .main, fullWidth: true) { withAnimation(Motion.soft) { showQR.toggle() } }
                    if showQR {
                        VStack(spacing: 10) {
                            QRImage(string: r.cardUrl).frame(width: 200, height: 200)
                            Text("Opens their card with Add to Apple Wallet.").font(.footnote).foregroundStyle(Color(hex: "#1C1C1E").opacity(0.7))
                        }
                        .padding(18).background(.white, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
                        .transition(.opacity.combined(with: .scale(scale: 0.96)))
                    }
                    if !stamped {
                        SecondaryButton(title: "Add first stamp", systemImage: "plus", size: .main, fullWidth: true) { Task { await firstStamp(r) } }
                    } else {
                        Label("First stamp added", systemImage: "checkmark").font(.subheadline.weight(.semibold)).foregroundStyle(Color.successGreen).frame(minHeight: 44)
                    }
                }
            }
            .padding(Metrics.screenMargin)
        }
        .background(Color(.systemGroupedBackground))
        .task { await downloadPass(r) }
    }

    private func shareLabel(_ title: String, _ icon: String) -> some View {
        HStack(spacing: 6) { Image(systemName: icon); Text(title) }
            .font(.headline).foregroundStyle(Color.onAccent)
            .frame(maxWidth: .infinity, minHeight: Metrics.labelHeight(Metrics.buttonMain))
    }

    // MARK: - Data

    private func save() async {
        let n = name.trimmingCharacters(in: .whitespaces)
        let e = email.trimmingCharacters(in: .whitespaces).lowercased()
        guard !n.isEmpty else { error = "Enter their name."; return }
        guard e.contains("@"), e.contains(".") else { error = "Enter a valid email."; return }
        guard let projectId = session.selectedProjectId, !saving else { return }
        saving = true
        error = nil
        defer { saving = false }
        do {
            let r: AddMemberResult = try await session.api.mutate("ownerApp.loyalty.addMember", AddMemberInput(projectId: projectId, name: n, email: e, phone: phone.trimmingCharacters(in: .whitespaces).nilIfEmpty))
            withAnimation(Motion.soft) { result = r }
        } catch {
            self.error = (error as? APIError)?.message ?? error.localizedDescription
        }
    }

    /// The signed .pkpass (public by member token) saved to tmp so AirDrop shares a real pass file.
    private func downloadPass(_ r: AddMemberResult) async {
        guard let raw = r.applePassUrl, let url = URL(string: raw), passFile == nil else { return }
        do {
            let (data, response) = try await URLSession.shared.data(from: url)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { return }
            let safe = r.member.name.replacingOccurrences(of: "[^A-Za-z0-9]+", with: "-", options: .regularExpression)
            let file = FileManager.default.temporaryDirectory.appendingPathComponent("\(safe)-card.pkpass")
            try data.write(to: file, options: .atomic)
            passFile = file
        } catch {
            onToast("Couldn't prepare the Wallet card. Use the QR instead.")
        }
    }

    private func firstStamp(_ r: AddMemberResult) async {
        guard let projectId = session.selectedProjectId else { return }
        if await actions.perform("stamp", projectId: projectId, memberId: r.member.id, api: session.api) != nil {
            withAnimation { stamped = true }
            result = AddMemberResult(existed: r.existed, member: { var m = r.member; m.stamps += 1; return m }(), cardUrl: r.cardUrl, applePassUrl: r.applePassUrl)
        } else if let e = actions.error {
            onToast(e)
        }
    }
}

/// ShareLink styled as the main coral button on both looks.
struct PrimaryShareStyle: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.buttonStyle(.glassProminent).tint(.accentFill).buttonBorderShape(.capsule)
        } else {
            content.background(Color.accentFill, in: RoundedRectangle(cornerRadius: 12, style: .continuous)).buttonStyle(PressScale())
        }
    }
}

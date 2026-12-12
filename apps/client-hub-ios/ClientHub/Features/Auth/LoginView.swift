import SwiftUI

/// Email → 6-digit code → tabs. No sign-up: unknown emails get the same "sent" screen and no mail.
struct LoginView: View {
    @Environment(SessionStore.self) private var session
    @State private var email = ""
    @State private var sending = false
    @State private var error: String?
    @State private var path: [String] = []
    @State private var arrived = false
    @FocusState private var emailFocused: Bool

    var body: some View {
        NavigationStack(path: $path) {
            ScrollView {
                VStack(spacing: 0) {
                    Spacer(minLength: 60)
                    Image("AgencyLogo").resizable().scaledToFit().frame(width: 84, height: 84)
                        .arrive(arrived, index: 0)
                    Text("Sign in to Client Hub").font(.system(size: 30, weight: .bold)).padding(.top, 18)
                        .arrive(arrived, index: 1)
                    Text("Use the email your agency set up for you. We'll send a 6-digit code.")
                        .font(.body).foregroundStyle(.secondary).multilineTextAlignment(.center).padding(.top, 8).padding(.horizontal, 12)
                        .arrive(arrived, index: 2)
                    HStack(spacing: 16) {
                        Text("Email").font(.body)
                        TextField("you@business.com", text: $email)
                            .textContentType(.emailAddress).keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .submitLabel(.send)
                            .focused($emailFocused)
                            .onSubmit { Task { await send() } }
                    }
                    .padding(.horizontal, 16).frame(minHeight: 44)
                    .cell(radius: 12)
                    .padding(.top, 22)
                    .arrive(arrived, index: 3)
                    if let error {
                        Text(error).font(.footnote).foregroundStyle(.red).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8).padding(.horizontal, 4)
                    }
                    PrimaryButton(title: "Send code", loading: sending) { Task { await send() } }
                        .padding(.top, 14)
                        .arrive(arrived, index: 4)
                        .sensoryFeedback(.impact(weight: .medium), trigger: sending) { _, new in new }
                    HStack(spacing: 4) {
                        Text("No account?").foregroundStyle(.secondary)
                        Link("Ask your agency", destination: URL(string: "mailto:a@alisamadii.com")!)
                    }
                    .font(.subheadline).padding(.top, 16)
                    .arrive(arrived, index: 5)
                }
                .padding(.horizontal, Metrics.screenMargin)
            }
            .scrollDismissesKeyboard(.interactively)
            .safeAreaInset(edge: .bottom) {
                HStack(spacing: 6) {
                    Image("AgencyLogo").resizable().scaledToFit().frame(width: 16, height: 16)
                    Text("by Ali Samadi Agency").font(.caption).foregroundStyle(.tertiary)
                }
                .padding(.bottom, 8)
            }
            .background(Color(.systemGroupedBackground))
            .navigationDestination(for: String.self) { email in CodeView(email: email) }
            .arriveTask($arrived)
            .onAppear { emailFocused = true }
        }
    }

    private func send() async {
        let value = email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard value.contains("@"), value.contains(".") else { error = "Enter the email your agency set up."; return }
        guard !sending else { return }
        sending = true
        error = nil
        defer { sending = false }
        do {
            try await session.auth.sendCode(email: value)
            path = [value]
        } catch {
            self.error = (error as? APIError)?.message ?? error.localizedDescription
        }
    }
}

struct CodeView: View {
    let email: String
    @Environment(SessionStore.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var code = ""
    @State private var wrong = false
    @State private var error: String?
    @State private var verifying = false
    @State private var resendIn = 60
    @State private var faceID = BiometricGate.isAvailable
    @State private var sent = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                Text("Enter the code").font(.system(size: 30, weight: .bold)).padding(.top, 8)
                (Text("We sent it to ") + Text(email).fontWeight(.semibold)).font(.body).foregroundStyle(.secondary).padding(.top, 6)
                CodeEntryView(code: $code, wrong: wrong).padding(.top, 22)
                if let error {
                    Text(error).font(.footnote).foregroundStyle(.red).padding(.top, 10)
                }
                Group {
                    if resendIn > 0 {
                        Text("Resend code in 0:\(String(format: "%02d", resendIn))").foregroundStyle(.secondary)
                    } else {
                        Button("Resend code") { Task { await resend() } }
                    }
                }
                .font(.subheadline).padding(.top, 14)
                if BiometricGate.isAvailable {
                    HStack(spacing: 12) {
                        IconTile(systemImage: "faceid", tint: .successGreen)
                        VStack(alignment: .leading, spacing: 1) {
                            Text("Use Face ID next time").font(.body.weight(.medium))
                            Text("Opens the app without a code.").font(.footnote).foregroundStyle(.secondary)
                        }
                        Spacer()
                        Toggle("", isOn: $faceID).labelsHidden().tint(.successGreen)
                    }
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .cell(radius: 12)
                    .padding(.top, 22)
                }
            }
            .padding(.horizontal, Metrics.screenMargin)
        }
        .background(Color(.systemGroupedBackground))
        .navigationBarBackButtonHidden()
        .toolbar { ToolbarItem(placement: .topBarLeading) { AdaptiveBackButton { dismiss() } } }
        .onChange(of: code) { _, v in if v.count == 6 { Task { await verify() } } }
        .task(id: sent) {
            resendIn = 60
            while resendIn > 0 {
                try? await Task.sleep(for: .seconds(1))
                if Task.isCancelled { return }
                resendIn -= 1
            }
        }
        .sensoryFeedback(.success, trigger: session.state) { _, new in new == .signedIn }
    }

    private func verify() async {
        guard !verifying else { return }
        verifying = true
        wrong = false
        error = nil
        defer { verifying = false }
        do {
            let result = try await session.auth.verify(email: email, otp: code)
            await session.signedIn(token: result.token, user: result.user, email: email, faceID: faceID)
        } catch {
            wrong = true
            let apiError = error as? APIError
            self.error = apiError?.code == "INVALID_OTP" ? "That code didn't work. No account? Ask your agency." : (apiError?.message ?? error.localizedDescription)
        }
    }

    private func resend() async {
        do {
            try await session.auth.sendCode(email: email)
            sent += 1
            error = nil
        } catch {
            self.error = (error as? APIError)?.message ?? error.localizedDescription
        }
    }
}

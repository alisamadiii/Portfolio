import SwiftUI

/// Picks the screen for the session state: loading → login → Face ID lock → tabs.
struct ContentRoot: View {
    @Environment(SessionStore.self) private var session

    var body: some View {
        ZStack {
            switch session.state {
            case .loading:
                Color(.systemGroupedBackground).ignoresSafeArea()
            case .signedOut:
                LoginView().transition(.opacity)
            case .locked:
                LockView().transition(.opacity)
            case .signedIn:
                RootView().transition(.opacity)
            }
        }
        .animation(.smooth(duration: 0.6), value: session.state)
    }
}

/// Face ID on cold start. Three misses fall back to a code sign-in.
private struct LockView: View {
    @Environment(SessionStore.self) private var session
    @State private var failures = 0
    @State private var busy = false

    var body: some View {
        VStack(spacing: 18) {
            Spacer()
            Image("AgencyLogo").resizable().scaledToFit().frame(width: 84, height: 84)
            Text("Client Hub").font(.title.weight(.bold))
            Text(failures > 0 ? "Face ID didn't work. Try again." : "Unlock with Face ID").font(.subheadline).foregroundStyle(.secondary)
            Spacer()
            PrimaryButton(title: "Unlock", systemImage: "faceid") { Task { await unlock() } }
                .disabled(busy)
            Button("Sign in with a code instead") { session.signOut() }
                .font(.subheadline)
                .padding(.bottom, 24)
        }
        .padding(.horizontal, Metrics.screenMargin)
        .background(Color(.systemGroupedBackground))
        .task { await unlock() }
    }

    private func unlock() async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        if await session.unlock() { return }
        failures += 1
        if failures >= 3 { session.signOut() }
    }
}

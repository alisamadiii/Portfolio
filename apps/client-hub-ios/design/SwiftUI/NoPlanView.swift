import SwiftUI
import StoreKit

/// Loyalty tab when the project has no Loyalty plan.
struct NoPlanView: View {
    let plansURL: URL
    @Environment(\.openURL) private var openURL
    @State private var isUS = false
    @State private var arrived = false

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                ZStack {
                    passStub(color: "#3A5F7A").rotationEffect(.degrees(-5)).offset(y: -8).opacity(0.5)
                    passStub(color: "#1F4D3A").rotationEffect(.degrees(arrived ? 2 : 6)).offset(y: arrived ? 0 : 20)
                }
                .opacity(arrived ? 1 : 0)
                .animation(.smooth(duration: 0.6), value: arrived)

                VStack(spacing: 6) {
                    Text("Bring customers back").font(.title.weight(.bold))
                    Text("A stamp card your customers keep in Apple Wallet. Every visit counts.")
                        .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                benefits
                VStack(spacing: 10) {
                    if isUS {
                        Text("Plans from $19/month. Cancel anytime.").font(.footnote).foregroundStyle(.secondary)
                        PrimaryButton(title: "See plans", systemImage: "arrow.up.right") { openURL(plansURL) }
                    }
                    Button("Ask your agency") { openURL(URL(string: "mailto:a@alisamadii.com")!) }
                }
            }
            .padding(.horizontal, Metrics.screenMargin).padding(.bottom, 120)
        }
        .background(Color(.systemGroupedBackground))
        .task {
            // External purchase links are only allowed on the US storefront — re-check Apple's rules before release.
            isUS = (await Storefront.current)?.countryCode == "USA"
            try? await Task.sleep(for: .milliseconds(20)); arrived = true
        }
    }

    private var benefits: some View {
        VStack(spacing: 0) {
            row("wallet.pass", .black, "In Apple Wallet", "No app for your customers")
            Divider().padding(.leading, 58)
            row("qrcode.viewfinder", .accentFill, "Stamp in one tap", "Scan the card with this app")
            Divider().padding(.leading, 58)
            row("mappin", .blue, "Shows up near your shop", "On their lock screen, Pro plan")
        }
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }
    private func row(_ icon: String, _ tint: Color, _ t: String, _ s: String) -> some View {
        HStack(spacing: 12) {
            Image(systemName: icon).font(.system(size: 15, weight: .semibold))
                .foregroundStyle(tint == .accentFill ? Color.onAccent : .white)
                .frame(width: 30, height: 30).background(tint, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            VStack(alignment: .leading, spacing: 1) { Text(t).font(.body.weight(.medium)); Text(s).font(.footnote).foregroundStyle(.secondary) }
            Spacer()
        }
        .padding(.horizontal, 16).padding(.vertical, 10)
    }
    private func passStub(color: String) -> some View {
        RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Color(hex: color)).frame(width: 300, height: 190)
            .shadow(color: .black.opacity(0.14), radius: 12, y: 8)
    }
}

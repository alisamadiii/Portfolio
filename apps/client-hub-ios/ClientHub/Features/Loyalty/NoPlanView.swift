import StoreKit
import SwiftUI

/// Loyalty tab when the card was never published (state `draft`).
/// No paid plan: what it is and where to set it up. Paid plan (`paidTier`): the card only needs publishing.
struct NoPlanView: View {
    let plansURL: URL
    let designURL: URL
    var paidTier: String? = nil
    @Environment(\.openURL) private var openURL
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var isUS = false
    @State private var arrived = false

    var body: some View {
        VStack(spacing: 18) {
            ZStack {
                passStub(color: "#3A5F7A", name: "Your customer", stamps: 5).rotationEffect(.degrees(-5)).offset(y: -8).opacity(0.5)
                passStub(color: "#1F4D3A", name: "Your customer", stamps: 3)
                    .rotationEffect(.degrees(arrived || reduce ? 2 : 6)).offset(y: arrived || reduce ? 0 : 20)
            }
            .opacity(arrived ? 1 : 0)
            .animation(Motion.soft(reduce: reduce), value: arrived)
            .padding(.top, 8)

            if let paidTier {
                VStack(spacing: 6) {
                    Text("Publish your card").font(.system(size: 28, weight: .bold))
                    Text("Your \(paidTier.capitalized) plan is active. Publish the card design in the Hub and customers can start joining.")
                        .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                VStack(spacing: 10) {
                    PrimaryButton(title: "Open Design in the Hub", systemImage: "arrow.up.right") { openURL(designURL) }
                    Button("Ask your agency") { openURL(URL(string: "mailto:a@alisamadii.com")!) }
                }
            } else {
                VStack(spacing: 6) {
                    Text("Bring customers back").font(.system(size: 28, weight: .bold))
                    Text("A stamp card your customers keep in Apple Wallet. Every visit counts.")
                        .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                benefits
                VStack(spacing: 10) {
                    if isUS {
                        Text("Plans from $19/month. Cancel anytime.").font(.footnote).foregroundStyle(.secondary)
                        PrimaryButton(title: "Set it up in the Hub", systemImage: "arrow.up.right") { openURL(plansURL) }
                    }
                    Button("Ask your agency") { openURL(URL(string: "mailto:a@alisamadii.com")!) }
                }
            }
        }
        .task {
            // External purchase links are only allowed on the US storefront (App Store 3.1.1 / 3.1.3).
            isUS = (await Storefront.current)?.countryCode == "USA"
        }
        .arriveTask($arrived)
    }

    private var benefits: some View {
        InsetGroup {
            InsetRow(title: "In Apple Wallet", subtitle: "No app for your customers") { IconTile(systemImage: "wallet.pass", tint: .black) } trailing: { EmptyView() }
            InsetRow(title: "Stamp in one tap", subtitle: "Scan the card with this app") { IconTile(systemImage: "qrcode.viewfinder", tint: .accentFill) } trailing: { EmptyView() }
            InsetRow(title: "Shows up near your shop", subtitle: "On their lock screen, Pro plan", divider: false) { IconTile(systemImage: "mappin", tint: Color(hex: "#007AFF")) } trailing: { EmptyView() }
        }
    }

    private func passStub(color: String, name: String, stamps: Int) -> some View {
        PassCardView(
            design: LoyaltyDesign(cardName: "Your shop", stampsRequired: 8, rewardText: "A free visit", cardColor: color, accent: "#F2B33D", stampIcon: "check", logoUrl: nil, businessName: "You"),
            memberName: name, stamps: stamps, stampSize: 26
        )
        .frame(width: 300)
    }
}

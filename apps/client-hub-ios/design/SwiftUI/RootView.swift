import SwiftUI

enum AppTab: Hashable { case business, loyalty, scan }

struct RootView: View {
    @State private var tab: AppTab = .business
    @State private var lastContentTab: AppTab = .business
    @State private var showScanner = false
    @Environment(SessionStore.self) private var session   // your store

    var body: some View {
        Group {
            if #available(iOS 26, *) {
                TabView(selection: $tab) {
                    Tab("Business", systemImage: "storefront", value: AppTab.business) { BusinessView() }
                    Tab("Loyalty", systemImage: "seal", value: AppTab.loyalty) { LoyaltyView() }
                    if session.hasLoyaltyPlan {
                        // The search role renders as the separate glass circle on iOS 26 — used here for Scan.
                        Tab("Scan", systemImage: "qrcode.viewfinder", value: AppTab.scan, role: .search) { Color.clear }
                    }
                }
            } else {
                TabView(selection: $tab) {
                    BusinessView().tabItem { Label("Business", systemImage: "storefront") }.tag(AppTab.business)
                    LoyaltyView().tabItem { Label("Loyalty", systemImage: "seal") }.tag(AppTab.loyalty)
                    if session.hasLoyaltyPlan {
                        Color.clear.tabItem { Label("Scan", systemImage: "qrcode.viewfinder") }.tag(AppTab.scan)
                    }
                }
            }
        }
        .tint(.accentFill)
        .sensoryFeedback(.selection, trigger: tab)
        .onChange(of: tab) { old, new in
            // Scan is an action, not a place: open the scanner and go back to the last tab.
            if new == .scan { showScanner = true; tab = lastContentTab } else { lastContentTab = new }
        }
        .fullScreenCover(isPresented: $showScanner) { ScannerScreen() }
    }
}

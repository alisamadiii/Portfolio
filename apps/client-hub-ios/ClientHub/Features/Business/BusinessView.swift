import SwiftUI

/// Business tab: shop card with the Google review link, links out, account rows.
struct BusinessView: View {
    @Environment(SessionStore.self) private var session
    @Environment(\.openURL) private var openURL
    @State private var business: Business?
    @State private var loadError: String?
    @State private var toast: String?
    @State private var showQR = false
    @State private var showSupport = false
    @State private var switching = false
    @State private var loadedKey = ""

    private var projectKey: String { "\(session.selectedProjectId ?? "")-\(session.reloadToken)" }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: Metrics.sectionGap) {
                    HStack {
                        ProjectChip()
                        Spacer()
                        AccountButton()
                    }
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Business").font(.largeTitle.weight(.bold))
                        Text(greeting(for: session.user?.name)).font(.body).foregroundStyle(.secondary)
                    }
                    if let business {
                        shopCard(business)
                        links(business)
                        account(business)
                    } else if let loadError {
                        ContentUnavailableView("Couldn't load", systemImage: "wifi.exclamationmark", description: Text(loadError))
                    } else if session.projects.isEmpty, let projectsError = session.projectsError {
                        ContentUnavailableView("Couldn't load your sites", systemImage: "wifi.exclamationmark", description: Text(projectsError))
                    } else if session.projects.isEmpty, session.projectsError == nil, session.state == .signedIn {
                        noProjects
                    } else {
                        skeleton
                    }
                }
                .padding(.horizontal, Metrics.screenMargin)
                .padding(.bottom, 120)
            }
            .background(Color(.systemGroupedBackground))
            .toolbar(.hidden, for: .navigationBar)
            .opacity(switching ? 0 : 1)
            .animation(.easeInOut(duration: 0.25), value: switching)
            .refreshable { await load(animated: false) }
            // .task re-fires every time the tab reappears: only a real project change fades (MOTION-SPEC row 8).
            .task(id: projectKey) {
                let key = projectKey
                await load(animated: !loadedKey.isEmpty && loadedKey != key)
                if loadError == nil { loadedKey = key }
            }
            .toast($toast)
            .sheet(isPresented: $showQR) {
                if let business, let url = business.reviewUrl {
                    QRCardSheet(title: "Leave us a Google review", subtitle: business.name, value: url)
                }
            }
            .confirmationDialog("Contact support", isPresented: $showSupport, titleVisibility: .visible) {
                Button("Email a@alisamadii.com") { openURL(URL(string: "mailto:a@alisamadii.com")!) }
                Button("Call (904) 274-2126") { openURL(URL(string: "tel:9042742126")!) }
                Button("Cancel", role: .cancel) {}
            }
        }
    }

    // MARK: - Sections

    private func shopCard(_ b: Business) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 14) {
                BusinessLogo(url: b.logoUrl, name: b.name, size: 56)
                VStack(alignment: .leading, spacing: 4) {
                    Text(b.name).font(.system(size: 19, weight: .bold)).lineLimit(2)
                    HStack(spacing: 4) {
                        Image(systemName: "star.fill").foregroundStyle(Color.starYellow).font(.footnote)
                        if let g = b.google, let rating = g.rating {
                            Text(String(format: "%.1f", rating)).fontWeight(.bold)
                            Text("· \(g.userRatingCount ?? 0) Google reviews")
                        } else {
                            Text("—").fontWeight(.bold)
                            Text("· Add your Google listing in the Hub")
                        }
                    }
                    .font(.subheadline).foregroundStyle(.secondary)
                }
            }
            if let reviewUrl = b.reviewUrl, let url = URL(string: reviewUrl) {
                VStack(alignment: .leading, spacing: 3) {
                    Text("Your Google review link").font(.subheadline.weight(.semibold))
                    Text("Send it after a visit. More reviews, higher on Maps.").font(.footnote).foregroundStyle(.secondary)
                }
                HStack(spacing: 8) {
                    ShareButton(url: url, title: "Share")
                    SecondaryButton(title: "QR", systemImage: "qrcode") { showQR = true }
                    SecondaryButton(title: "Copy", systemImage: "doc.on.doc") {
                        UIPasteboard.general.string = reviewUrl
                        toast = "Link copied"
                    }
                }
            } else {
                Text("Add your Google listing in the Hub to get a review link.").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .padding(18)
        .cell()
    }

    private func links(_ b: Business) -> some View {
        InsetGroup(header: "Links") {
            linkRow(title: "Google reviews", subtitle: "Read and reply in Javably", url: "\(b.hubUrl)/javably") { ImageTile(image: "GoogleG", padding: 6) }
            if let site = b.websiteUrl {
                linkRow(title: "Your website", subtitle: b.website?.domain ?? site, url: site) { IconTile(systemImage: "globe", tint: Color(hex: "#007AFF")) }
            }
            if let maps = b.mapsUrl {
                linkRow(title: "Google Business Profile", subtitle: nil, url: maps) { IconTile(systemImage: "mappin.and.ellipse", tint: Color(hex: "#34C759")) }
            }
            linkRow(title: "Client Hub", subtitle: "Everything else, on the web", url: b.hubUrl, divider: false) { ImageTile(image: "AgencyLogo") }
        }
    }

    private func linkRow<L: View>(title: String, subtitle: String?, url: String, divider: Bool = true, @ViewBuilder leading: @escaping () -> L) -> some View {
        Button {
            if let u = URL(string: url) { openURL(u) }
        } label: {
            InsetRow(title: title, subtitle: subtitle, divider: divider) { leading() } trailing: {
                Image(systemName: "arrow.up.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
            }
        }
        .buttonStyle(.plain)
    }

    private func account(_ b: Business) -> some View {
        InsetGroup(header: "Your account") {
            InsetRow(title: "Plan") { EmptyView() } trailing: { Text(b.plan.label).foregroundStyle(.secondary) }
            InsetRow(title: "Website") { EmptyView() } trailing: {
                if let w = b.website {
                    HStack(spacing: 6) {
                        Circle().fill(w.up ? Color.successGreen : .red).frame(width: 8, height: 8)
                        Text(w.up ? "Online" : "Down").foregroundStyle(w.up ? Color.secondary : Color.red)
                    }
                } else {
                    Text("—").foregroundStyle(.secondary)
                }
            }
            Button { showSupport = true } label: {
                InsetRow(title: "Contact support", divider: false) { EmptyView() } trailing: {
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                }
            }
            .buttonStyle(.plain)
        }
    }

    private var noProjects: some View {
        ContentUnavailableView {
            Label("No site yet", systemImage: "storefront")
        } description: {
            Text("Your agency hasn't linked a website to this email. Ask them to add you.")
        } actions: {
            Link("Ask your agency", destination: URL(string: "mailto:a@alisamadii.com")!)
        }
    }

    private var skeleton: some View {
        VStack(spacing: Metrics.sectionGap) {
            RoundedRectangle(cornerRadius: Metrics.cardRadius, style: .continuous).fill(Color(.secondarySystemGroupedBackground)).frame(height: 190)
            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color(.secondarySystemGroupedBackground)).frame(height: 200)
        }
        .redacted(reason: .placeholder)
    }

    private func load(animated: Bool) async {
        guard let projectId = session.selectedProjectId else { return }
        if animated { switching = true }
        do {
            let b: Business = try await session.api.query("ownerApp.business", ProjectInput(projectId: projectId))
            business = b
            loadError = nil
        } catch {
            loadError = (error as? APIError)?.message ?? error.localizedDescription
        }
        switching = false
    }
}

/// Share as the primary small button (coral, ink text) on both looks.
struct ShareButton: View {
    let url: URL
    let title: String

    var body: some View {
        let label = HStack(spacing: 6) { Image(systemName: "square.and.arrow.up"); Text(title) }
            .font(.subheadline.weight(.semibold))
            .lineLimit(1)
            .fixedSize(horizontal: true, vertical: false)
            .foregroundStyle(Color.onAccent)
            .frame(minHeight: Metrics.labelHeight(Metrics.buttonSmall))
            .padding(.horizontal, Metrics.isGlass ? 4 : 14)
        if #available(iOS 26, *) {
            ShareLink(item: url) { label }
                .buttonStyle(.glassProminent).tint(.accentFill).buttonBorderShape(.capsule)
        } else {
            ShareLink(item: url) {
                label.background(Color.accentFill, in: RoundedRectangle(cornerRadius: 8, style: .continuous))
            }
            .buttonStyle(PressScale())
        }
    }
}

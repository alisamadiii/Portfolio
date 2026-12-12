import SwiftUI

/// Loyalty tab: scan, today's numbers, members. Draft program → NoPlanView.
struct LoyaltyView: View {
    @Binding var showScanner: Bool
    @Binding var showJoinQR: Bool
    @Environment(SessionStore.self) private var session
    @Environment(\.openURL) private var openURL
    @State private var overview: LoyaltyOverview?
    @State private var members: MembersPage?
    @State private var filter = "all"
    @State private var search = ""
    @State private var page = 0
    @State private var loadError: String?
    @State private var loadingMore = false
    @State private var showAddMember = false
    @State private var switching = false
    @State private var loadedKey = ""
    @State private var toast: String?

    private var projectKey: String { "\(session.selectedProjectId ?? "")-\(session.reloadToken)" }

    var body: some View {
        NavigationStack {
            Group {
                if let overview, overview.state == "draft" {
                    ScrollView {
                        VStack(alignment: .leading, spacing: Metrics.sectionGap) {
                            HStack { ProjectChip(); Spacer() }
                            NoPlanView(plansURL: URL(string: overview.plansUrl)!, designURL: URL(string: overview.designUrl)!, paidTier: overview.free ? nil : overview.tier)
                        }
                        .padding(.horizontal, Metrics.screenMargin).padding(.bottom, 120)
                    }
                } else {
                    ScrollView {
                        VStack(alignment: .leading, spacing: Metrics.sectionGap) {
                            header
                            if overview != nil { membersGroup }
                        }
                        .padding(.horizontal, Metrics.screenMargin)
                        .padding(.bottom, 120)
                    }
                    .searchable(text: $search, prompt: "Name, phone or code")
                    .refreshable { await load(animated: false) }
                    .navigationDestination(for: String.self) { memberId in
                        if let overview { MemberView(memberId: memberId, design: overview.design) }
                    }
                }
            }
            .background(Color(.systemGroupedBackground))
            .toolbar(.hidden, for: .navigationBar)
            .opacity(switching ? 0 : 1)
            .animation(.easeInOut(duration: 0.25), value: switching)
            // .task re-fires every time the tab reappears: only a real project change fades (MOTION-SPEC row 8).
            .task(id: projectKey) {
                let key = projectKey
                await load(animated: !loadedKey.isEmpty && loadedKey != key)
                if loadError == nil { loadedKey = key }
            }
            .task(id: "\(filter)|\(search)") {
                guard overview != nil else { return }
                if !search.isEmpty { try? await Task.sleep(for: .milliseconds(300)) }
                if Task.isCancelled { return }
                await loadMembers()
            }
            .toast($toast)
            .sensoryFeedback(.selection, trigger: filter)
            .sheet(isPresented: $showAddMember) {
                if let overview { AddMemberView(design: overview.design) { toast = $0 } }
            }
        }
    }

    // MARK: - Header (top bar, title, scan, stats, filter)

    private var header: some View {
        VStack(alignment: .leading, spacing: Metrics.sectionGap) {
            HStack {
                ProjectChip()
                Spacer()
                if overview != nil {
                    Menu {
                        Button { showAddMember = true } label: { Label("Add a member", systemImage: "person.badge.plus") }
                        Button { showJoinQR = true } label: { Label("Show join QR", systemImage: "qrcode") }
                        if let overview { Button { openURL(URL(string: overview.plansUrl.replacingOccurrences(of: "/plan", with: ""))!) } label: { Label("Open in the Hub", systemImage: "arrow.up.right") } }
                    } label: {
                        BarIconButton(systemImage: "ellipsis", label: "More") {}
                            .allowsHitTesting(false)
                    }
                    BarIconButton(systemImage: "qrcode", label: "Show join QR") { showJoinQR = true }
                }
            }
            VStack(alignment: .leading, spacing: 4) {
                Text("Loyalty").font(.largeTitle.weight(.bold))
                if let d = overview?.design {
                    Text("\(d.stampsRequired) stamps = \(d.rewardText)").font(.body).foregroundStyle(.secondary)
                } else if let loadError {
                    Text(loadError).font(.footnote).foregroundStyle(.red)
                } else {
                    Text("Loading…").font(.body).foregroundStyle(.secondary)
                }
            }
            if let overview {
                if overview.canEdit {
                    PrimaryButton(title: "Scan a card", systemImage: "qrcode.viewfinder") { showScanner = true }
                }
                if overview.state == "paused" {
                    Label("The card is paused. Turn it on in the Hub.", systemImage: "pause.circle").font(.footnote).foregroundStyle(.secondary)
                }
                HStack(spacing: 10) {
                    statTile("Stamps today", overview.today.stamps)
                    statTile("Rewards", overview.today.redeems)
                    statTile("New members", overview.today.joins)
                }
                Picker("Filter", selection: $filter) {
                    Text("All \(members?.counts.all ?? 0)").tag("all")
                    Text("Reward ready \(members?.counts.ready ?? 0)").tag("ready")
                    Text("Close \(members?.counts.close ?? 0)").tag("close")
                }
                .pickerStyle(.segmented)
            }
        }
    }

    private func statTile(_ label: String, _ value: Int) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            Text("\(value)").font(.title2.weight(.bold)).contentTransition(.numericText())
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, 12).padding(.vertical, 10)
        .cell(radius: Metrics.tileRadius)
    }

    // MARK: - Members (same InsetGroup look as the Business tab)

    private var membersGroup: some View {
        InsetGroup(header: "Members") {
            if let members {
                if members.rows.isEmpty {
                    Text(emptyText).font(.subheadline).foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, 16).padding(.vertical, 12)
                }
                ForEach(Array(members.rows.enumerated()), id: \.element.id) { i, m in
                    NavigationLink(value: m.id) {
                        VStack(spacing: 0) {
                            HStack(spacing: 12) {
                                memberRow(m, required: members.required)
                                Spacer(minLength: 8)
                                Image(systemName: "chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary)
                            }
                            .padding(.horizontal, 16).padding(.vertical, 9)
                            .frame(minHeight: 44)
                            if i < members.rows.count - 1 || members.hasMore { Divider().padding(.leading, 64) }
                        }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                if members.hasMore {
                    Button(loadingMore ? "Loading…" : "Load more") { Task { await loadMore() } }
                        .disabled(loadingMore)
                        .font(.body).foregroundStyle(Color.accentInk)
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            } else if loadError == nil {
                ForEach(0..<4, id: \.self) { i in
                    VStack(spacing: 0) {
                        HStack(spacing: 12) {
                            Circle().fill(Color(.tertiarySystemFill)).frame(width: 36, height: 36)
                            Text("Member name").redacted(reason: .placeholder)
                            Spacer()
                        }
                        .padding(.horizontal, 16).padding(.vertical, 9)
                        if i < 3 { Divider().padding(.leading, 64) }
                    }
                }
            }
        }
        .animation(.smooth, value: members?.rows)
    }

    private func memberRow(_ m: MemberRow, required: Int) -> some View {
        HStack(spacing: 12) {
            Avatar(name: m.name, size: 36)
            VStack(alignment: .leading, spacing: 5) {
                Text(m.name).font(.body.weight(.medium)).lineLimit(1)
                if m.stamps >= required {
                    Text("Reward ready").font(.caption.weight(.semibold))
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(Color.successGreen.opacity(0.18), in: Capsule())
                        .foregroundStyle(Color.successGreen)
                } else {
                    HStack(spacing: 6) {
                        HStack(spacing: 3) {
                            ForEach(0..<required, id: \.self) { i in
                                Circle().fill(i < m.stamps ? Color(hex: overview?.design.accent ?? "#FC8464") : Color(.systemFill)).frame(width: 8, height: 8)
                            }
                        }
                        Text("\(m.stamps)/\(required)").font(.caption).foregroundStyle(.secondary).monospacedDigit()
                    }
                }
            }
        }
    }

    private var emptyText: String {
        if !search.isEmpty { return "No one matches “\(search)”." }
        switch filter {
        case "ready": return "No card is full right now."
        case "close": return "Nobody is 1–2 stamps away."
        default: return "No members yet. Show the join QR at the counter."
        }
    }

    // MARK: - Data

    private func load(animated: Bool) async {
        guard let projectId = session.selectedProjectId else { return }
        if animated { switching = true }
        do {
            let o: LoyaltyOverview = try await session.api.query("ownerApp.loyalty.overview", OverviewInput(projectId: projectId, tz: TimeZone.current.identifier))
            overview = o
            loadError = nil
            if o.state != "draft" { await loadMembers() }
        } catch {
            loadError = (error as? APIError)?.message ?? error.localizedDescription
        }
        switching = false
    }

    private func loadMembers() async {
        guard let projectId = session.selectedProjectId else { return }
        page = 0
        do {
            let m: MembersPage = try await session.api.query("loyalty.members.list", MembersListInput(projectId: projectId, filter: filter, search: search.nilIfEmpty, page: 0))
            members = m
        } catch {
            toast = (error as? APIError)?.message ?? error.localizedDescription
        }
    }

    private func loadMore() async {
        guard let projectId = session.selectedProjectId, let current = members, !loadingMore else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let next: MembersPage = try await session.api.query("loyalty.members.list", MembersListInput(projectId: projectId, filter: filter, search: search.nilIfEmpty, page: page + 1))
            page += 1
            members = MembersPage(required: next.required, total: next.total, readyNow: next.readyNow, counts: next.counts, last30: next.last30, hasMore: next.hasMore, rows: current.rows + next.rows)
        } catch {
            toast = (error as? APIError)?.message ?? error.localizedDescription
        }
    }
}

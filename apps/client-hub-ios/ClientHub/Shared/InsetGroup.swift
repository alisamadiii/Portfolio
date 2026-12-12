import SwiftUI

/// Grouped-list look without List: header + opaque rounded cell with dividers between rows.
struct InsetGroup<Content: View>: View {
    var header: String? = nil
    @ViewBuilder let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let header {
                Text(header).font(.footnote).foregroundStyle(.secondary).padding(.horizontal, 16)
            }
            VStack(spacing: 0) { content }
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
    }
}

/// One row: optional icon tile · title + subtitle · trailing value / chevron / ↗.
struct InsetRow<Leading: View, Trailing: View>: View {
    let title: String
    var subtitle: String? = nil
    var divider = true
    @ViewBuilder var leading: Leading
    @ViewBuilder var trailing: Trailing

    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 12) {
                leading
                VStack(alignment: .leading, spacing: 1) {
                    Text(title).font(.body).foregroundStyle(.primary)
                    if let subtitle { Text(subtitle).font(.footnote).foregroundStyle(.secondary).lineLimit(2) }
                }
                Spacer(minLength: 8)
                trailing
            }
            .padding(.horizontal, 16).padding(.vertical, 11)
            .frame(minHeight: 44)
            if divider { Divider().padding(.leading, Leading.self == EmptyView.self ? 16 : 58) }
        }
    }
}

/// Colored 30 pt icon tile for rows.
struct IconTile: View {
    let systemImage: String
    let tint: Color
    var body: some View {
        Image(systemName: systemImage).font(.system(size: 15, weight: .semibold))
            .foregroundStyle(tint == .accentFill ? Color.onAccent : .white)
            .frame(width: 30, height: 30)
            .background(tint, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
    }
}

/// Image tile (Google G on white, agency logo).
struct ImageTile: View {
    let image: String
    var padding: CGFloat = 0
    var background: Color = .white
    var body: some View {
        Image(image).resizable().scaledToFit().padding(padding)
            .frame(width: 30, height: 30)
            .background(background, in: RoundedRectangle(cornerRadius: 7, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 7, style: .continuous).strokeBorder(Color.primary.opacity(0.08)))
    }
}

/// Back button for a navigation toolbar: plain chevron on 26 (the bar wraps every toolbar item
/// in its own glass circle; a `.glass` button inside it draws a second, rectangular backing),
/// "‹ Title" in accent ink on Classic.
struct AdaptiveBackButton: View {
    var title = "Back"
    let action: () -> Void
    var body: some View {
        if #available(iOS 26, *) {
            Button(action: action) { Image(systemName: "chevron.backward").font(.body.weight(.semibold)) }
                .accessibilityLabel("Back")
        } else {
            Button(action: action) {
                HStack(spacing: 3) { Image(systemName: "chevron.backward").font(.body.weight(.semibold)); Text(title) }
                    .foregroundStyle(Color.accentInk)
            }
        }
    }
}

/// Icon for a toolbar item (Menu label, trailing button): the bar supplies the glass on 26.
struct ToolbarIcon: View {
    let systemImage: String
    let label: String
    var body: some View {
        if #available(iOS 26, *) {
            Image(systemName: systemImage).font(.body.weight(.semibold)).accessibilityLabel(label)
        } else {
            Image(systemName: systemImage).font(.body.weight(.semibold)).foregroundStyle(Color.accentInk).accessibilityLabel(label)
        }
    }
}

extension String {
    var nilIfEmpty: String? { isEmpty ? nil : self }
}

func greeting(for name: String?) -> String {
    let hour = Calendar.current.component(.hour, from: Date())
    let part = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening"
    if let first = name?.split(separator: " ").first, !first.isEmpty { return "\(part), \(first)" }
    return part
}

func relativeDays(_ date: Date?) -> String {
    guard let date else { return "No visits yet" }
    let days = Calendar.current.dateComponents([.day], from: Calendar.current.startOfDay(for: date), to: Calendar.current.startOfDay(for: Date())).day ?? 0
    switch days {
    case 0: return "Last visit today"
    case 1: return "Last visit 1 day ago"
    default: return "Last visit \(days) days ago"
    }
}

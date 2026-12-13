import SwiftUI

/// The loyalty card (member screen, scan sheet, add-member preview) in the card's Wallet style:
/// clean, photo (stamps on the cover photo), bold (big number and a bar) or poster (artwork fills the card).
/// Opaque, never glass.
struct PassCardView: View {
    let design: LoyaltyDesign
    let memberName: String
    let stamps: Int
    var stampSize: CGFloat = 34
    @Environment(\.accessibilityReduceMotion) private var reduce

    private var style: String { design.cardStyle ?? "clean" }
    /// Photo and poster cards are always dark; the others use the card color.
    private var dark: Bool { style == "photo" || style == "poster" }
    private var bgHex: String { dark ? "#141414" : design.cardColor }
    private var fg: Color { dark ? .white : onColor(design.cardColor) }
    private var shown: Int { min(stamps, design.stampsRequired) }
    private var leftText: String {
        let r = design.rewardText.trimmingCharacters(in: .whitespaces)
        var reward = r.isEmpty ? "a reward" : r
        // "A free coffee" reads "a free coffee" mid-sentence (same rule as the server).
        if reward.range(of: "^[A-Z]([a-z]|\\s)", options: .regularExpression) != nil { reward = reward.prefix(1).lowercased() + reward.dropFirst() }
        let left = design.stampsRequired - shown
        return left > 0 ? "\(left) more for \(reward)" : "Reward ready: \(reward)"
    }

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: 16, style: .continuous)
        Group {
            if style == "poster" { poster } else { card }
        }
        .foregroundStyle(fg)
        .clipShape(shape)
        .shadow(color: .black.opacity(0.14), radius: 12, y: 8)
        .animation(Motion.bouncy(reduce: reduce), value: stamps)
    }

    private var card: some View {
        VStack(alignment: .leading, spacing: 16) {
            header(count: "\(shown)/\(design.stampsRequired)").padding(.horizontal, 18)
            band
            HStack(alignment: .bottom) {
                field("REWARD", design.rewardText)
                Spacer()
                field("MEMBER", memberName, trailing: true)
            }
            .padding(.horizontal, 18)
        }
        .padding(.vertical, 18)
        .background(Color(hex: bgHex))
    }

    @ViewBuilder private var band: some View {
        switch style {
        case "bold":
            VStack(alignment: .leading, spacing: 10) {
                HStack(alignment: .top) {
                    Text("\(shown) / \(design.stampsRequired)").font(.system(size: 46, weight: .bold)).monospacedDigit()
                        .contentTransition(.numericText())
                    Spacer()
                    let full = shown >= design.stampsRequired
                    Image(systemName: "gift").font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(full ? onColor(design.accent) : fg)
                        .frame(width: 36, height: 36)
                        .background(full ? Color(hex: design.accent) : fg.opacity(0.14), in: Circle())
                }
                GeometryReader { geo in
                    Capsule().fill(fg.opacity(0.2))
                        .overlay(alignment: .leading) {
                            Capsule().fill(Color(hex: design.accent))
                                .frame(width: geo.size.width * CGFloat(shown) / CGFloat(max(design.stampsRequired, 1)))
                        }
                }
                .frame(height: 8)
                Text(leftText).font(.subheadline.weight(.semibold)).lineLimit(1)
            }
            .padding(.horizontal, 18).padding(.vertical, 16)
            // The card color running to a 25% lighter tint.
            .background(LinearGradient(colors: [.white.opacity(0), .white.opacity(0.25)], startPoint: .topLeading, endPoint: .bottomTrailing))
        case "photo":
            grid.padding(.horizontal, 18).padding(.vertical, 16)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background {
                    if let cover = design.coverUrl, let url = URL(string: cover) {
                        AsyncImage(url: url) { phase in
                            if let image = phase.image { image.resizable().scaledToFill() } else { Color.clear }
                        }
                        .overlay(LinearGradient(colors: [.black.opacity(0.62), .black.opacity(0.15)], startPoint: .leading, endPoint: .trailing))
                    }
                }
                .clipped()
        default:
            grid.padding(.horizontal, 18)
        }
    }

    private var grid: some View {
        StampGrid(total: design.stampsRequired, filled: shown, size: stampSize, stampHex: design.accent, icon: design.stampIcon, emptyColor: fg.opacity(0.5))
    }

    /// Poster: the artwork fills the card, no stamp circles (the count sits top right).
    private var poster: some View {
        VStack(alignment: .leading, spacing: 6) {
            header(count: "\(shown) / \(design.stampsRequired)")
            Spacer(minLength: 0)
            HStack(alignment: .bottom) {
                field("MEMBER", memberName)
                Spacer()
                field("REWARD", design.rewardText, trailing: true)
            }
            Text(leftText).font(.footnote).opacity(0.9).lineLimit(1)
        }
        .padding(18)
        .frame(maxWidth: .infinity)
        .aspectRatio(1035.0 / 1515.0, contentMode: .fit)
        .background {
            ZStack {
                Color(hex: bgHex)
                if let art = design.posterUrl, let url = URL(string: art) {
                    AsyncImage(url: url) { phase in
                        if let image = phase.image { image.resizable().scaledToFill() } else { Color.clear }
                    }
                }
                LinearGradient(
                    stops: [.init(color: .black.opacity(0.5), location: 0), .init(color: .clear, location: 0.3), .init(color: .clear, location: 0.55), .init(color: .black.opacity(0.72), location: 1)],
                    startPoint: .top, endPoint: .bottom
                )
            }
        }
    }

    private func header(count: String) -> some View {
        HStack(spacing: 10) {
            BusinessLogo(url: design.logoUrl, name: design.businessName, size: 30)
            Text(design.cardName).font(.headline).lineLimit(1)
            Spacer()
            VStack(alignment: .trailing, spacing: 0) {
                Text("STAMPS").font(.caption2.weight(.semibold)).opacity(0.78)
                Text(count).font(.title3.weight(.semibold))
                    .contentTransition(.numericText()).monospacedDigit()
            }
        }
    }

    private func field(_ k: String, _ v: String, trailing: Bool = false) -> some View {
        VStack(alignment: trailing ? .trailing : .leading, spacing: 2) {
            Text(k).font(.caption2.weight(.semibold)).opacity(0.78)
            Text(v).font(.subheadline.weight(.semibold)).lineLimit(2).multilineTextAlignment(trailing ? .trailing : .leading)
        }
    }
}

/// 4 per row up to 8, 5 for 10, 6 for 12. The newest stamp pops in (scale .3 → 1); the last empty circle holds a gift.
struct StampGrid: View {
    let total: Int
    let filled: Int
    let size: CGFloat
    let stampHex: String
    var icon: String = "check"
    let emptyColor: Color

    private var perRow: Int { total <= 8 ? 4 : total <= 10 ? 5 : 6 }

    var body: some View {
        let cols = Array(repeating: GridItem(.fixed(size), spacing: size * 0.3), count: perRow)
        LazyVGrid(columns: cols, alignment: .leading, spacing: size * 0.3) {
            ForEach(0..<max(total, 0), id: \.self) { i in
                ZStack {
                    Circle().strokeBorder(emptyColor, style: StrokeStyle(lineWidth: 2, dash: [4, 3]))
                    // The last circle shows a gift, so the reward is on the card.
                    if i == total - 1 && i >= filled {
                        Image(systemName: "gift").font(.system(size: size * 0.4, weight: .semibold)).foregroundStyle(emptyColor)
                    }
                    if i < filled {
                        Circle().fill(Color(hex: stampHex))
                            .overlay(Image(systemName: StampIcon.symbol(icon)).font(.system(size: size * 0.42, weight: .heavy)).foregroundStyle(onColor(stampHex)))
                            .transition(.scale(scale: 0.3).combined(with: .opacity))
                    }
                }
                .frame(width: size, height: size)
            }
        }
    }
}

enum StampIcon {
    /// Design stamp icons (hub_loyalty_settings.stamp_icon) → SF Symbols.
    static func symbol(_ icon: String) -> String {
        switch icon {
        case "star": return "star.fill"
        case "heart": return "heart.fill"
        case "coffee": return "cup.and.saucer.fill"
        case "scissors": return "scissors"
        case "wrench": return "wrench.fill"
        case "paw": return "pawprint.fill"
        default: return "checkmark"
        }
    }
}

/// Business logo from the api, else a dark tile with the first letters.
struct BusinessLogo: View {
    let url: String?
    let name: String
    var size: CGFloat

    var body: some View {
        let shape = RoundedRectangle(cornerRadius: size * 0.24, style: .continuous)
        Group {
            if let url, let u = URL(string: url) {
                AsyncImage(url: u) { phase in
                    if let image = phase.image { image.resizable().scaledToFill() } else { placeholder }
                }
            } else {
                placeholder
            }
        }
        .frame(width: size, height: size)
        .clipShape(shape)
    }

    private var placeholder: some View {
        Color.black.overlay(
            Text(String(name.prefix(3)).uppercased())
                .font(.system(size: size * 0.26, weight: .heavy)).foregroundStyle(.white)
        )
    }
}

/// Initial-letter avatar.
struct Avatar: View {
    let name: String
    var size: CGFloat = 36
    var body: some View {
        Circle().fill(avatarColor(for: name))
            .overlay(Text(String(name.trimmingCharacters(in: .whitespaces).prefix(1)).uppercased())
                .font(.system(size: size * 0.42, weight: .semibold)).foregroundStyle(.white))
            .frame(width: size, height: size)
    }
}

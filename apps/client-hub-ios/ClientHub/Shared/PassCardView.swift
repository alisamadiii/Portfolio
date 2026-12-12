import SwiftUI

/// The loyalty card (member screen, scan sheet, add-member preview). Opaque, never glass.
struct PassCardView: View {
    let design: LoyaltyDesign
    let memberName: String
    let stamps: Int
    var stampSize: CGFloat = 34
    @Environment(\.accessibilityReduceMotion) private var reduce

    var body: some View {
        let fg = onColor(design.cardColor)
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                BusinessLogo(url: design.logoUrl, name: design.businessName, size: 30)
                Text(design.cardName).font(.headline).lineLimit(1)
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text("STAMPS").font(.caption2.weight(.semibold)).opacity(0.78)
                    Text("\(stamps)/\(design.stampsRequired)").font(.title3.weight(.semibold))
                        .contentTransition(.numericText()).monospacedDigit()
                }
            }
            StampGrid(total: design.stampsRequired, filled: stamps, size: stampSize, stampHex: design.accent, icon: design.stampIcon, emptyColor: fg.opacity(0.5))
            HStack(alignment: .bottom) {
                field("REWARD", design.rewardText)
                Spacer()
                field("MEMBER", memberName, trailing: true)
            }
        }
        .foregroundStyle(fg)
        .padding(18)
        .background(Color(hex: design.cardColor), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.14), radius: 12, y: 8)
        .animation(Motion.bouncy(reduce: reduce), value: stamps)
    }

    private func field(_ k: String, _ v: String, trailing: Bool = false) -> some View {
        VStack(alignment: trailing ? .trailing : .leading, spacing: 2) {
            Text(k).font(.caption2.weight(.semibold)).opacity(0.78)
            Text(v).font(.subheadline.weight(.semibold)).lineLimit(2).multilineTextAlignment(trailing ? .trailing : .leading)
        }
    }
}

/// 4 per row up to 8, 5 for 10, 6 for 12. The newest stamp pops in (scale .3 → 1).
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

import SwiftUI

/// The loyalty card (also used in the scan result sheet). Opaque — never glass.
struct PassCardView: View {
    let program: LoyaltyProgram
    let memberName: String
    let stamps: Int
    var stampSize: CGFloat = 34
    @Namespace private var ns

    var body: some View {
        let fg = onColor(program.cardColor)
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 10) {
                BusinessLogo(size: 30)
                Text("Jax Auto Lab").font(.headline)        // business short name
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text("STAMPS").font(.caption2.weight(.semibold)).opacity(0.78)
                    Text("\(stamps)/\(program.stampsToFill)").font(.title3.weight(.semibold))
                        .contentTransition(.numericText()).monospacedDigit()
                }
            }
            StampGrid(total: program.stampsToFill, filled: stamps, size: stampSize, stampHex: program.stampColor, emptyColor: fg.opacity(0.5))
            HStack {
                field("REWARD", program.reward); Spacer(); field("MEMBER", memberName, trailing: true)
            }
        }
        .foregroundStyle(fg)
        .padding(18)
        .background(Color(hex: program.cardColor), in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .shadow(color: .black.opacity(0.14), radius: 12, y: 8)
        .animation(.spring(response: 0.5, dampingFraction: 0.68), value: stamps)
    }
    private func field(_ k: String, _ v: String, trailing: Bool = false) -> some View {
        VStack(alignment: trailing ? .trailing : .leading, spacing: 2) {
            Text(k).font(.caption2.weight(.semibold)).opacity(0.78)
            Text(v).font(.subheadline.weight(.semibold))
        }
    }
}

/// 4 per row up to 8, 5 for 10, 6 for 12. The newest stamp pops in (scale .3 → 1.15 → 1).
struct StampGrid: View {
    let total: Int; let filled: Int; let size: CGFloat; let stampHex: String; let emptyColor: Color
    var perRow: Int { total <= 8 ? 4 : total <= 10 ? 5 : 6 }
    var body: some View {
        let cols = Array(repeating: GridItem(.fixed(size), spacing: size * 0.3), count: perRow)
        LazyVGrid(columns: cols, alignment: .leading, spacing: size * 0.3) {
            ForEach(0..<total, id: \.self) { i in
                ZStack {
                    Circle().strokeBorder(emptyColor, style: StrokeStyle(lineWidth: 2, dash: [4, 3]))
                    if i < filled {
                        Circle().fill(Color(hex: stampHex))
                            .overlay(Image(systemName: "checkmark").font(.system(size: size * 0.42, weight: .heavy)).foregroundStyle(onColor(stampHex)))
                            .transition(.scale(scale: 0.3).combined(with: .opacity))
                    }
                }
                .frame(width: size, height: size)
            }
        }
    }
}

struct BusinessLogo: View {
    var size: CGFloat
    var body: some View {
        // Replace with AsyncImage(url: project.logoURL)
        RoundedRectangle(cornerRadius: size * 0.24, style: .continuous).fill(.black)
            .overlay(Text("JAX").font(.system(size: size * 0.26, weight: .heavy)).foregroundStyle(.white))
            .frame(width: size, height: size)
    }
}

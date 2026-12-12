import SwiftUI

// One API, two looks: Liquid Glass on iOS 26+, Classic on iOS 17–18.
// Shapes stay native: capsule on 26, rounded rect (12 main / 8 small) on 17–18.

enum ButtonSize { case main, small
    var height: CGFloat { self == .main ? Metrics.buttonMain : Metrics.buttonSmall }
    var font: Font { self == .main ? .headline : .subheadline.weight(.semibold) }
    var classicRadius: CGFloat { self == .main ? 12 : 8 }
}

struct PrimaryButton: View {
    let title: String; var systemImage: String? = nil; var size: ButtonSize = .main; var fullWidth = true
    let action: () -> Void
    var body: some View {
        let label = HStack(spacing: 6) {
            if let systemImage { Image(systemName: systemImage) }
            Text(title)
        }
        .font(size.font)
        .foregroundStyle(Color.onAccent)                       // never white on coral
        .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: size.height)
        .padding(.horizontal, fullWidth ? 0 : 18)

        if #available(iOS 26, *) {
            Button(action: action) { label }
                .buttonStyle(.glassProminent)
                .tint(.accentFill)
                .buttonBorderShape(.capsule)
        } else {
            Button(action: action) {
                label.background(Color.accentFill, in: RoundedRectangle(cornerRadius: size.classicRadius, style: .continuous))
            }
            .buttonStyle(PressScale())
        }
    }
}

struct SecondaryButton: View {
    let title: String; var systemImage: String? = nil; var size: ButtonSize = .small; var fullWidth = false
    let action: () -> Void
    var body: some View {
        if #available(iOS 26, *) {
            Button(action: action) {
                HStack(spacing: 6) { if let systemImage { Image(systemName: systemImage) }; Text(title) }
                    .font(size.font).foregroundStyle(.primary)
                    .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: size.height)
                    .padding(.horizontal, fullWidth ? 0 : 14)
            }
            .buttonStyle(.glass)
            .buttonBorderShape(.capsule)
        } else {
            Button(action: action) {
                HStack(spacing: 6) { if let systemImage { Image(systemName: systemImage) }; Text(title) }
                    .font(size.font).foregroundStyle(Color.accentInk)
                    .frame(maxWidth: fullWidth ? .infinity : nil, minHeight: size.height)
                    .padding(.horizontal, fullWidth ? 0 : 14)
                    .background(Color.accentSoft, in: RoundedRectangle(cornerRadius: size.classicRadius, style: .continuous))
            }
            .buttonStyle(PressScale())
        }
    }
}

/// Glass circle bar button on 26; plain accent-ink icon on Classic.
struct BarIconButton: View {
    let systemImage: String; let label: String; let action: () -> Void
    var body: some View {
        if #available(iOS 26, *) {
            Button(action: action) { Image(systemName: systemImage).font(.body.weight(.semibold)).frame(width: 44, height: 44) }
                .buttonStyle(.glass).buttonBorderShape(.circle)
                .accessibilityLabel(label)
        } else {
            Button(action: action) { Image(systemName: systemImage).font(.title3).foregroundStyle(Color.accentInk).frame(width: 44, height: 44) }
                .accessibilityLabel(label)
        }
    }
}

/// Floating chrome (project chip, scanner "Type code"): glass on 26, plain on Classic.
extension View {
    @ViewBuilder func chromeCapsule() -> some View {
        if #available(iOS 26, *) { self.padding(.horizontal, 12).frame(height: 44).glassEffect(.regular, in: .capsule) }
        else { self.frame(height: 44) }
    }
}

struct PressScale: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(response: 0.5, dampingFraction: 0.68), value: configuration.isPressed)
    }
}

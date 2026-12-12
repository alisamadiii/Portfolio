import SwiftUI

// Tokens from design/tokens.json. Coral fills always carry ink text; coral as text uses AccentInk.

extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
        if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
        var v: UInt64 = 0
        Scanner(string: s).scanHexInt64(&v)
        self.init(.sRGB, red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
    static let accentFill = Color(hex: "#FC8464")
    static let onAccent = Color(hex: "#221F1C")
    static let accentInk = Color("AccentInk")
    static let accentSoft = Color("AccentSoft")
    static let successGreen = Color(hex: "#34C759")
    static let starYellow = Color(hex: "#FFB800")
}

enum Metrics {
    static let buttonMain: CGFloat = 44
    static let buttonSmall: CGFloat = 34
    static let screenMargin: CGFloat = 16
    static let sectionGap: CGFloat = 22
    static var isGlass: Bool { if #available(iOS 26, *) { return true } else { return false } }
    static var cardRadius: CGFloat { isGlass ? 20 : 12 }
    /// `.glass` / `.glassProminent` add ~6 pt around the label: subtract it so buttons measure buttonMain / buttonSmall.
    static let glassPad: CGFloat = 12
    static func labelHeight(_ h: CGFloat) -> CGFloat { isGlass ? h - glassPad : h }
    static var tileRadius: CGFloat { isGlass ? 16 : 12 }
    static var codeBoxRadius: CGFloat { isGlass ? 14 : 10 }
}

/// Relative luminance of a hex color (WCAG).
func luminance(_ hex: String) -> Double {
    let s = hex.replacingOccurrences(of: "#", with: "")
    var v: UInt64 = 0
    Scanner(string: s).scanHexInt64(&v)
    func f(_ c: Double) -> Double { c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
    return 0.2126 * f(Double((v >> 16) & 0xFF) / 255) + 0.7152 * f(Double((v >> 8) & 0xFF) / 255) + 0.0722 * f(Double(v & 0xFF) / 255)
}

/// Text on a business color (pass, stamps): ink or white, whichever contrasts more.
func onColor(_ hex: String) -> Color {
    let L = luminance(hex)
    return (L + 0.05) / 0.064 >= 1.05 / (L + 0.05) ? Color(hex: "#1C1C1E") : .white
}

/// A deterministic avatar color per name.
func avatarColor(for name: String) -> Color {
    let palette = ["#7A3E5B", "#2F5D8A", "#4C4A9E", "#1F6B5C", "#8A5A2F", "#5B3E7A", "#2F6E8A"]
    let idx = abs(name.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) }) % palette.count
    return Color(hex: palette[idx])
}

import SwiftUI

// Reference code — not compiled in the design session. Fix small API mismatches as needed.

extension Color {
    init(hex: String) {
        var s = hex.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "#", with: "")
        if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
        var v: UInt64 = 0; Scanner(string: s).scanHexInt64(&v)
        self.init(.sRGB, red: Double((v >> 16) & 0xFF) / 255, green: Double((v >> 8) & 0xFF) / 255, blue: Double(v & 0xFF) / 255)
    }
    static let accentFill = Color(hex: "#FC8464")             // AccentColor asset too
    static let onAccent   = Color(hex: "#221F1C")             // text on coral, both themes
    static let accentInk  = Color("AccentInk")                // asset: #C2502F light / #FC8464 dark
    static let accentSoft = Color("AccentSoft")               // asset: coral 16% light / 22% dark
}

enum Metrics {
    static let buttonMain: CGFloat = 44
    static let buttonSmall: CGFloat = 34
    static let screenMargin: CGFloat = 16
    static let sectionGap: CGFloat = 22
    static var isGlass: Bool { if #available(iOS 26, *) { return true } else { return false } }
    static var cardRadius: CGFloat { isGlass ? 20 : 12 }
    static var tileRadius: CGFloat { isGlass ? 16 : 12 }
}

/// Text on a business color (pass, stamps): ink or white, whichever contrasts more.
func onColor(_ hex: String) -> Color {
    func lum(_ h: String) -> Double {
        let s = h.replacingOccurrences(of: "#", with: ""); var v: UInt64 = 0; Scanner(string: s).scanHexInt64(&v)
        func f(_ c: Double) -> Double { c <= 0.03928 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4) }
        return 0.2126 * f(Double((v >> 16) & 0xFF) / 255) + 0.7152 * f(Double((v >> 8) & 0xFF) / 255) + 0.0722 * f(Double(v & 0xFF) / 255)
    }
    let L = lum(hex)
    return (L + 0.05) / 0.064 >= 1.05 / (L + 0.05) ? Color(hex: "#1C1C1E") : .white
}

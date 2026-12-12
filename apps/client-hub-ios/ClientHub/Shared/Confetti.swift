import SwiftUI

/// Small confetti burst under the "joined" card. Static dots under Reduce Motion.
struct Confetti: View {
    @Environment(\.accessibilityReduceMotion) private var reduce
    @State private var go = false
    private let colors: [Color] = [.accentFill, Color(hex: "#F2B33D"), Color(hex: "#34C759"), Color(hex: "#5AC8FA"), Color(hex: "#FF9F0A")]
    private let pieces: [(x: CGFloat, delay: Double, rot: Double, w: CGFloat, h: CGFloat, c: Int)] = (0..<22).map { i in
        (x: CGFloat.random(in: -150...150), delay: Double.random(in: 0...0.35), rot: Double.random(in: -200...200), w: CGFloat.random(in: 5...8), h: CGFloat.random(in: 10...16), c: i % 5)
    }

    var body: some View {
        ZStack {
            ForEach(Array(pieces.enumerated()), id: \.offset) { _, p in
                RoundedRectangle(cornerRadius: 2).fill(colors[p.c])
                    .frame(width: p.w, height: p.h)
                    .rotationEffect(.degrees(go ? p.rot : 0))
                    .offset(x: p.x, y: go || reduce ? CGFloat.random(in: 40...120) : -20)
                    .opacity(go ? 0.9 : 0)
                    .animation(reduce ? Motion.fade : .easeOut(duration: 1.1).delay(p.delay), value: go)
            }
        }
        .frame(height: 140)
        .allowsHitTesting(false)
        .onAppear { go = true }
    }
}

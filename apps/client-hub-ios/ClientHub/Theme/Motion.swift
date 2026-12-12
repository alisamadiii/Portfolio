import SwiftUI

/// Springs from design/MOTION-SPEC.md. Reduce Motion turns everything into a short cross-fade.
enum Motion {
    static let bouncy: Animation = .spring(response: 0.5, dampingFraction: 0.68)
    static let soft: Animation = .smooth(duration: 0.6)
    static let fade: Animation = .easeInOut(duration: 0.2)

    static func bouncy(reduce: Bool) -> Animation { reduce ? fade : bouncy }
    static func soft(reduce: Bool) -> Animation { reduce ? fade : soft }
}

/// Staggered entrance: `.arrive(arrived, index:)` on each element, one `arrived` flag flipped in `.task`.
struct ArriveModifier: ViewModifier {
    let arrived: Bool
    let index: Int
    @Environment(\.accessibilityReduceMotion) private var reduce

    func body(content: Content) -> some View {
        content
            .opacity(arrived ? 1 : 0)
            .offset(y: arrived || reduce ? 0 : 12)
            .animation(reduce ? Motion.fade : Motion.soft.delay(Double(index) * 0.07), value: arrived)
    }
}

extension View {
    func arrive(_ arrived: Bool, index: Int) -> some View { modifier(ArriveModifier(arrived: arrived, index: index)) }

    /// Flip an `arrived` flag ~20 ms after the view appears (never `withAnimation` in onAppear).
    func arriveTask(_ flag: Binding<Bool>) -> some View {
        task {
            try? await Task.sleep(for: .milliseconds(20))
            flag.wrappedValue = true
        }
    }
}

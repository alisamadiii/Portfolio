import SwiftUI

/// One-line toast from the top ("Link copied"). Hides after 1.6 s.
struct ToastModifier: ViewModifier {
    @Binding var message: String?
    @Environment(\.accessibilityReduceMotion) private var reduce

    func body(content: Content) -> some View {
        content.overlay(alignment: .top) {
            if let message {
                Text(message)
                    .font(.subheadline.weight(.semibold))
                    .padding(.horizontal, 16).padding(.vertical, 10)
                    .background(.regularMaterial, in: Capsule())
                    .shadow(color: .black.opacity(0.12), radius: 10, y: 4)
                    .padding(.top, 8)
                    .transition(reduce ? .opacity : .move(edge: .top).combined(with: .opacity))
                    .task {
                        try? await Task.sleep(for: .milliseconds(1600))
                        withAnimation(Motion.bouncy(reduce: reduce)) { self.message = nil }
                    }
            }
        }
        .animation(Motion.bouncy(reduce: reduce), value: message)
        .sensoryFeedback(.success, trigger: message) { _, new in new != nil }
    }
}

extension View {
    func toast(_ message: Binding<String?>) -> some View { modifier(ToastModifier(message: message)) }
}

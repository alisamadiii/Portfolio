import SwiftUI

/// 6 boxes driven by one hidden TextField (.oneTimeCode → autofill from Mail).
struct CodeEntryView: View {
    @Binding var code: String
    var wrong: Bool
    @FocusState private var focused: Bool
    @State private var shake: CGFloat = 0
    @Environment(\.accessibilityReduceMotion) private var reduce
    private var radius: CGFloat { Metrics.codeBoxRadius }

    var body: some View {
        ZStack {
            TextField("", text: $code)
                .keyboardType(.numberPad).textContentType(.oneTimeCode)
                .focused($focused).opacity(0.01).frame(width: 1, height: 1)
                .onChange(of: code) { _, v in
                    let clean = String(v.filter(\.isNumber).prefix(6))
                    if clean != v { code = clean }
                }
            HStack(spacing: 8) {
                ForEach(0..<6, id: \.self) { i in
                    let ch = i < code.count ? String(code[code.index(code.startIndex, offsetBy: i)]) : ""
                    Text(ch).font(.title.weight(.semibold))
                        .frame(width: 46, height: 58)
                        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: radius, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous)
                            .strokeBorder(Color.accentFill, lineWidth: i == code.count && focused ? 2 : 0))
                        .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous)
                            .strokeBorder(Color.red, lineWidth: wrong && reduce ? 2 : 0))
                        .animation(Motion.bouncy(reduce: reduce), value: code.count)
                }
            }
            .offset(x: shake)
            .contentShape(Rectangle())
            .onTapGesture { focused = true }
        }
        .onAppear { focused = true }
        .sensoryFeedback(.selection, trigger: code.count)
        .sensoryFeedback(.error, trigger: wrong) { _, new in new }
        .onChange(of: wrong) { _, isWrong in
            guard isWrong else { return }
            Task { @MainActor in
                if !reduce {
                    for x in [-10.0, 10, -6, 6, 0] {
                        withAnimation(.linear(duration: 0.08)) { shake = x }
                        try? await Task.sleep(for: .milliseconds(80))
                    }
                } else {
                    try? await Task.sleep(for: .milliseconds(400))
                }
                code = ""
            }
        }
    }
}

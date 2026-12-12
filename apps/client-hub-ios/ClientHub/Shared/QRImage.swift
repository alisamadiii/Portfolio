import CoreImage.CIFilterBuiltins
import SwiftUI

enum QRCode {
    /// Square modules, quiet zone kept, nearest-neighbour scaling so the Camera reads it.
    static func image(_ string: String, scale: CGFloat = 12) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(string.utf8)
        filter.correctionLevel = "M"
        guard let output = filter.outputImage else { return nil }
        let scaled = output.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        guard let cg = CIContext().createCGImage(scaled, from: scaled.extent) else { return nil }
        return UIImage(cgImage: cg)
    }
}

struct QRImage: View {
    let string: String
    var body: some View {
        if let image = QRCode.image(string) {
            Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
        } else {
            Color.clear
        }
    }
}

/// Full-screen QR card (review link, sign-up link): the customer scans it with their Camera.
struct QRCardSheet: View {
    let title: String
    let subtitle: String
    let value: String
    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            VStack(spacing: 22) {
                Spacer()
                VStack(spacing: 14) {
                    QRImage(string: value).frame(width: 240, height: 240)
                    Label("Point your camera here", systemImage: "qrcode.viewfinder").font(.footnote.weight(.semibold)).foregroundStyle(.secondary)
                }
                .padding(24)
                .background(.white, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
                VStack(spacing: 6) {
                    Text(title).font(.title2.weight(.bold)).multilineTextAlignment(.center)
                    Text(subtitle).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                }
                Spacer()
                Text(value.replacingOccurrences(of: "https://", with: "")).font(.caption).foregroundStyle(.tertiary).lineLimit(1)
            }
            .padding(.horizontal, 24)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground))
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() } } }
        }
        .keepScreenBright()
    }
}

/// Max brightness + no sleep while a QR is on screen (restored on disappear / background).
struct KeepScreenBrightModifier: ViewModifier {
    @Environment(\.scenePhase) private var scenePhase
    @State private var previous: CGFloat?

    func body(content: Content) -> some View {
        content
            .onAppear(perform: brighten)
            .onDisappear(perform: restore)
            .onChange(of: scenePhase) { _, phase in phase == .active ? brighten() : restore() }
    }

    private var screen: UIScreen? { (UIApplication.shared.connectedScenes.first { $0.activationState == .foregroundActive } as? UIWindowScene)?.screen }

    private func brighten() {
        guard let screen else { return }
        if previous == nil { previous = screen.brightness }
        UIView.animate(withDuration: 0.3) { screen.brightness = 1 }
        UIApplication.shared.isIdleTimerDisabled = true
    }
    private func restore() {
        if let previous, let screen { screen.brightness = previous }
        previous = nil
        UIApplication.shared.isIdleTimerDisabled = false
    }
}

extension View {
    func keepScreenBright() -> some View { modifier(KeepScreenBrightModifier()) }
}

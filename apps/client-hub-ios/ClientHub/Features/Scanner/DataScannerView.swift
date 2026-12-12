import AVFoundation
import SwiftUI
import VisionKit

/// VisionKit QR scanner (iPhone XS and newer).
struct DataScannerView: UIViewControllerRepresentable {
    let active: Bool
    let onCode: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            qualityLevel: .balanced,
            recognizesMultipleItems: false,
            isHighFrameRateTrackingEnabled: false,
            isHighlightingEnabled: false
        )
        vc.delegate = context.coordinator
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {
        context.coordinator.active = active
        if active, !vc.isScanning { try? vc.startScanning() }
        if !active, vc.isScanning { vc.stopScanning() }
    }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void
        var active = true
        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }

        func dataScanner(_ dataScanner: DataScannerViewController, didAdd addedItems: [RecognizedItem], allItems: [RecognizedItem]) {
            guard active else { return }
            for item in addedItems {
                if case .barcode(let barcode) = item, let value = barcode.payloadStringValue {
                    active = false
                    onCode(value)
                    return
                }
            }
        }
    }
}

/// AVFoundation fallback (older devices, no VisionKit).
struct AVScannerView: UIViewControllerRepresentable {
    let active: Bool
    let onCode: (String) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode) }

    func makeUIViewController(context: Context) -> AVScannerController {
        let vc = AVScannerController()
        vc.onCode = { [weak coordinator = context.coordinator] code in
            guard let coordinator, coordinator.active else { return }
            coordinator.active = false
            coordinator.onCode(code)
        }
        return vc
    }

    func updateUIViewController(_ vc: AVScannerController, context: Context) {
        context.coordinator.active = active
        vc.setRunning(active)
    }

    final class Coordinator {
        let onCode: (String) -> Void
        var active = true
        init(onCode: @escaping (String) -> Void) { self.onCode = onCode }
    }
}

final class AVScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onCode: ((String) -> Void)?
    private let session = AVCaptureSession()
    private var preview: AVCaptureVideoPreviewLayer?
    private let queue = DispatchQueue(label: "clienthub.scanner")

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        guard let device = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: device) else { return }
        let output = AVCaptureMetadataOutput()
        guard session.canAddInput(input), session.canAddOutput(output) else { return }
        session.addInput(input)
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]
        let layer = AVCaptureVideoPreviewLayer(session: session)
        layer.videoGravity = .resizeAspectFill
        view.layer.addSublayer(layer)
        preview = layer
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
    }

    override func viewWillAppear(_ animated: Bool) { super.viewWillAppear(animated); setRunning(true) }
    override func viewWillDisappear(_ animated: Bool) { super.viewWillDisappear(animated); setRunning(false) }

    func setRunning(_ run: Bool) {
        queue.async { [session] in
            if run, !session.isRunning { session.startRunning() }
            if !run, session.isRunning { session.stopRunning() }
        }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput metadataObjects: [AVMetadataObject], from connection: AVCaptureConnection) {
        guard let object = metadataObjects.first as? AVMetadataMachineReadableCodeObject, let value = object.stringValue else { return }
        onCode?(value)
    }
}

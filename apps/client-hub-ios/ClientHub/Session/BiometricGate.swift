import LocalAuthentication

enum BiometricGate {
    /// Face ID / Touch ID is set up on this device.
    static var isAvailable: Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil)
    }

    static func authenticate() async -> Bool {
        let context = LAContext()
        context.localizedCancelTitle = "Use a code"
        guard context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: nil) else { return false }
        do {
            return try await context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: "Open Client Hub without a code.")
        } catch {
            return false
        }
    }
}

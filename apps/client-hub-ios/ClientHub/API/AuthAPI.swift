import Foundation

/// Better Auth email OTP sign-in (packages/auth: emailOTP + bearer plugins).
final class AuthAPI {
    private let client: APIClient
    init(client: APIClient) { self.client = client }

    private struct SendBody: Encodable { let email: String; let type = "sign-in" }
    private struct VerifyBody: Encodable { let email: String; let otp: String }
    private struct VerifyResponse: Decodable { let token: String?; let user: AppUser? }
    private struct AuthErr: Decodable { let code: String?; let message: String? }

    /// Always succeeds for a well-formed email: unknown addresses get no mail (no account probing).
    func sendCode(email: String) async throws {
        let (data, http) = try await client.raw("api/auth/email-otp/send-verification-otp", method: "POST", body: SendBody(email: email))
        try Self.check(data, http)
    }

    /// Returns the bearer token (from `set-auth-token`, else the body) and the user.
    func verify(email: String, otp: String) async throws -> (token: String, user: AppUser?) {
        let (data, http) = try await client.raw("api/auth/sign-in/email-otp", method: "POST", body: VerifyBody(email: email, otp: otp))
        try Self.check(data, http)
        let body = try? JSONCoding.decoder.decode(VerifyResponse.self, from: data)
        guard let token = http.value(forHTTPHeaderField: "set-auth-token") ?? body?.token, !token.isEmpty else {
            throw APIError.decoding("The server didn't return a session.")
        }
        return (token, body?.user)
    }

    func signOut(token: String) async {
        _ = try? await client.raw("api/auth/sign-out", method: "POST", body: nil, token: token)
    }

    private static func check(_ data: Data, _ http: HTTPURLResponse) throws {
        guard !(200..<300).contains(http.statusCode) else { return }
        if http.statusCode == 429 { throw APIError.server(code: "RATE_LIMITED", status: 429, message: "Too many tries. Wait a minute.") }
        let err = try? JSONCoding.decoder.decode(AuthErr.self, from: data)
        let code = err?.code ?? "HTTP_\(http.statusCode)"
        let message: String
        switch code {
        case "INVALID_OTP": message = "That code didn't work."
        case "OTP_EXPIRED": message = "That code expired. Send a new one."
        case "TOO_MANY_ATTEMPTS": message = "Too many tries. Send a new code."
        default: message = err?.message ?? "Something went wrong. Try again."
        }
        throw APIError.server(code: code, status: http.statusCode, message: message)
    }
}

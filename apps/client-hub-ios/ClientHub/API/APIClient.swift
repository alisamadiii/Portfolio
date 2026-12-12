import Foundation

/// Tiny tRPC-over-HTTP client for apps/api (`/api/trpc`, no transformer): queries are GET with
/// `?input=<json>`, mutations POST the input JSON. Every call carries `Authorization: Bearer <session>`.
final class APIClient: @unchecked Sendable {
    let baseURL: URL
    var tokenProvider: () -> String? = { nil }
    var onUnauthorized: () -> Void = {}

    private let session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 20
        config.waitsForConnectivity = false
        return URLSession(configuration: config)
    }()

    /// The Client Hub web app next to this api (local dev: hub on :3007).
    var hubURL: String { baseURL.host == "localhost" ? "http://localhost:3007" : "https://app.alisamadii.com" }

    init() {
        let raw = (Bundle.main.object(forInfoDictionaryKey: "API_BASE_URL") as? String)?.trimmingCharacters(in: .whitespaces)
        baseURL = URL(string: raw?.isEmpty == false ? raw! : "https://api.alisamadii.com")!
    }

    private struct Empty: Encodable {}
    private struct Envelope<T: Decodable>: Decodable { let result: Result; struct Result: Decodable { let data: T } }
    private struct ErrorEnvelope: Decodable {
        let error: Inner
        struct Inner: Decodable { let message: String; let data: Data?; struct Data: Decodable { let code: String?; let httpStatus: Int? } }
    }

    func query<O: Decodable>(_ path: String) async throws -> O {
        try await query(path, Empty?.none)
    }

    func query<I: Encodable, O: Decodable>(_ path: String, _ input: I?) async throws -> O {
        var components = URLComponents(url: baseURL.appendingPathComponent("api/trpc/\(path)"), resolvingAgainstBaseURL: false)!
        if let input {
            let json = String(decoding: try JSONCoding.encoder.encode(input), as: UTF8.self)
            components.queryItems = [URLQueryItem(name: "input", value: json)]
        }
        var request = URLRequest(url: components.url!)
        request.httpMethod = "GET"
        return try await send(request)
    }

    func mutate<I: Encodable, O: Decodable>(_ path: String, _ input: I) async throws -> O {
        var request = URLRequest(url: baseURL.appendingPathComponent("api/trpc/\(path)"))
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONCoding.encoder.encode(input)
        return try await send(request)
    }

    /// Raw request against the api (Better Auth lives at /api/auth). Returns body + response.
    func raw(_ path: String, method: String, body: Encodable? = nil, token: String? = nil) async throws -> (Data, HTTPURLResponse) {
        var request = URLRequest(url: baseURL.appendingPathComponent(path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let body { request.httpBody = try JSONCoding.encoder.encode(body) }
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        do {
            let (data, response) = try await session.data(for: request)
            return (data, response as! HTTPURLResponse)
        } catch {
            throw APIError.network("No connection. Check your internet and try again.")
        }
    }

    private func send<O: Decodable>(_ request: URLRequest) async throws -> O {
        var request = request
        if let token = tokenProvider() { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        let data: Data
        let http: HTTPURLResponse
        do {
            let (d, r) = try await session.data(for: request)
            data = d
            http = r as! HTTPURLResponse
        } catch {
            throw APIError.network("No connection. Check your internet and try again.")
        }
        if http.statusCode == 401 { await MainActor.run { onUnauthorized() } }
        if let err = try? JSONCoding.decoder.decode(ErrorEnvelope.self, from: data) {
            let code = err.error.data?.code ?? "ERROR"
            if code == "UNAUTHORIZED" { await MainActor.run { onUnauthorized() } }
            throw APIError.server(code: code, status: err.error.data?.httpStatus ?? http.statusCode, message: err.error.message)
        }
        guard (200..<300).contains(http.statusCode) else {
            throw APIError.server(code: "HTTP_\(http.statusCode)", status: http.statusCode, message: "Something went wrong (\(http.statusCode)).")
        }
        do {
            return try JSONCoding.decoder.decode(Envelope<O>.self, from: data).result.data
        } catch {
            throw APIError.decoding("Unexpected response from the server.")
        }
    }
}

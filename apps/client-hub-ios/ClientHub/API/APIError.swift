import Foundation

enum APIError: LocalizedError {
    /// tRPC / Better Auth error with the server's code and message.
    case server(code: String, status: Int, message: String)
    case network(String)
    case decoding(String)

    var message: String {
        switch self {
        case .server(_, _, let message): return message
        case .network(let message): return message
        case .decoding(let message): return message
        }
    }
    var code: String? { if case .server(let code, _, _) = self { return code } else { return nil } }
    var status: Int? { if case .server(_, let status, _) = self { return status } else { return nil } }
    var errorDescription: String? { message }
}

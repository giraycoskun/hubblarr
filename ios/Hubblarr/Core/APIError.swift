import Foundation

enum APIError: LocalizedError, Sendable {
    case invalidServerURL
    case notConfigured
    case invalidResponse
    case unauthorized
    case http(status: Int, code: String, message: String)
    case network(String)
    case decoding(String)
    case cancelled

    var errorDescription: String? {
        switch self {
        case .invalidServerURL:
            "Enter a valid server URL, such as https://hubblarr.example.com"
        case .notConfigured:
            "Connect to a Hubblarr gateway first."
        case .invalidResponse:
            "The gateway returned an unexpected response."
        case .unauthorized:
            "Your session has expired. Sign in again."
        case .http(_, _, let message):
            message
        case .network(let message):
            message
        case .decoding:
            "The gateway returned data this app could not read. Update Hubblarr and try again."
        case .cancelled:
            "The request was cancelled."
        }
    }

    var isUnauthorized: Bool {
        if case .unauthorized = self { return true }
        return false
    }

    var isConnectivity: Bool {
        switch self {
        case .network:
            true
        case .http(let status, _, _):
            status >= 500
        default:
            false
        }
    }
}

extension Error {
    var userMessage: String {
        if let api = self as? APIError { return api.errorDescription ?? api.localizedDescription }
        return localizedDescription
    }
}

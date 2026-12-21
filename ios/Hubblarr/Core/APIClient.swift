import Foundation
import OSLog

actor APIClient {
    enum Method: String, Sendable {
        case get = "GET"
        case post = "POST"
        case put = "PUT"
        case delete = "DELETE"
    }

    private let session: URLSession
    private let remoteImageSession: URLSession
    private let redirectGuard: GatewayRedirectGuard
    private let cache: ResponseCache
    private let encoder: JSONEncoder
    private let decoder: JSONDecoder
    private var baseURL: URL?
    private var cacheScope = ""
    private var sessionToken: String?

    nonisolated(unsafe) var onUnauthorized: (@Sendable () -> Void)?
    nonisolated(unsafe) var onConnectivityChange: (@Sendable (Bool) -> Void)?

    init(
        baseURL: URL? = nil,
        configuration: URLSessionConfiguration = .hubblarr,
        cache: ResponseCache = .shared
    ) {
        let config = configuration.copy() as? URLSessionConfiguration ?? configuration
        config.httpCookieStorage = HTTPCookieStorage.shared
        config.httpShouldSetCookies = true
        config.timeoutIntervalForRequest = 30
        config.timeoutIntervalForResource = 60
        config.requestCachePolicy = .reloadIgnoringLocalCacheData
        config.waitsForConnectivity = false
        let redirectGuard = GatewayRedirectGuard(allowedHost: baseURL?.host, allowedPort: baseURL?.port)
        self.redirectGuard = redirectGuard
        self.session = URLSession(configuration: config, delegate: redirectGuard, delegateQueue: nil)
        let remoteConfig = config.copy() as? URLSessionConfiguration ?? config
        remoteConfig.httpCookieStorage = HTTPCookieStorage()
        remoteConfig.httpShouldSetCookies = false
        self.remoteImageSession = URLSession(configuration: remoteConfig)
        self.cache = cache
        self.baseURL = baseURL
        let encoder = JSONEncoder()
        encoder.outputFormatting = []
        self.encoder = encoder
        self.decoder = JSONDecoder()
    }

    // MARK: Configuration

    func configure(baseURL: URL?) {
        self.baseURL = baseURL
        redirectGuard.setAllowedHost(baseURL?.host, port: baseURL?.port)
    }

    func currentBaseURL() -> URL? { baseURL }

    func setCacheScope(_ scope: String) {
        cacheScope = scope
    }

    func restoreSessionCookie() {
        sessionToken = SessionVault.loadToken()
    }

    func clearSession() {
        sessionToken = nil
        SessionVault.clear()
    }

    func persistCurrentSessionCookie() {
        if let sessionToken, !sessionToken.isEmpty {
            SessionVault.save(token: sessionToken)
        }
    }

    func clearCachedResponses() async {
        await cache.clear()
    }

    // MARK: Requests

    func request<Response: Decodable>(
        _ path: String,
        method: Method = .get,
        query: [URLQueryItem] = []
    ) async throws -> Response {
        try await perform(path: path, method: method, query: query, body: nil)
    }

    func request<Body: Encodable, Response: Decodable>(
        _ path: String,
        method: Method,
        query: [URLQueryItem] = [],
        body: Body
    ) async throws -> Response {
        let data = try encoder.encode(body)
        return try await perform(path: path, method: method, query: query, body: data)
    }

    func requestNoContent(
        _ path: String,
        method: Method,
        query: [URLQueryItem] = []
    ) async throws {
        let _: EmptyResponse = try await perform(path: path, method: method, query: query, body: nil)
    }

    func requestNoContent<Body: Encodable>(
        _ path: String,
        method: Method,
        query: [URLQueryItem] = [],
        body: Body
    ) async throws {
        let data = try encoder.encode(body)
        let _: EmptyResponse = try await perform(path: path, method: method, query: query, body: data)
    }

    func imageData(_ path: String) async throws -> Data {
        guard let url = resolve(path) else { throw APIError.invalidServerURL }
        var request = URLRequest(url: url)
        request.httpMethod = Method.get.rawValue
        request.setValue("image/*", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        let gatewayRelative = !(path.hasPrefix("http://") || path.hasPrefix("https://"))
        if gatewayRelative { applySession(to: &request) }
        let imageSession = gatewayRelative ? session : remoteImageSession
        do {
            let (data, response) = try await imageSession.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw APIError.invalidResponse }
            if gatewayRelative {
                captureCookies(from: http)
                if http.statusCode == 401 {
                    onUnauthorized?()
                    throw APIError.unauthorized
                }
            }
            guard (200..<300).contains(http.statusCode) else {
                throw APIError.http(status: http.statusCode, code: "image", message: "Could not load artwork")
            }
            return data
        } catch let error as URLError {
            throw APIError.network(networkMessage(error))
        } catch let error as APIError {
            throw error
        } catch is CancellationError {
            throw APIError.cancelled
        } catch {
            throw APIError.network(error.localizedDescription)
        }
    }

    func resolve(_ raw: String) -> URL? {
        if raw.hasPrefix("http://") || raw.hasPrefix("https://") {
            return URL(string: raw)
        }
        guard let relative = URLComponents(string: raw) else { return nil }
        return try? makeURL(path: relative.path, query: relative.queryItems ?? [])
    }

    // MARK: Internals

    private var userAgent: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
        return "Hubblarr-iOS/\(version) (\(build))"
    }

    private func perform<Response: Decodable>(
        path: String,
        method: Method,
        query: [URLQueryItem],
        body: Data?
    ) async throws -> Response {
        let url = try makeURL(path: path, query: query)
        var request = URLRequest(url: url)
        request.httpMethod = method.rawValue
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        applySession(to: &request)
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }

        let cacheKey = cacheKey(for: url)
        do {
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw APIError.invalidResponse }
            captureCookies(from: http)
            if http.statusCode == 401 {
                if isAuthEndpoint(path) {
                    throw decodeHTTPError(data: data, response: http)
                }
                onUnauthorized?()
                throw APIError.unauthorized
            }
            guard (200..<300).contains(http.statusCode) else {
                throw decodeHTTPError(data: data, response: http)
            }
            onConnectivityChange?(false)
            if method == .get && !isAuthEndpoint(path) {
                await cache.store(data, for: cacheKey)
            }
            return try decode(Response.self, from: data)
        } catch let error as URLError {
            if error.code == .cancelled { throw APIError.cancelled }
            if method == .get, let cached = await cache.load(for: cacheKey),
               let decoded = try? decode(Response.self, from: cached.data) {
                onConnectivityChange?(true)
                AppLog.api.debug("Using cached response for \(url.path, privacy: .public)")
                return decoded
            }
            onConnectivityChange?(true)
            throw APIError.network(networkMessage(error))
        } catch let error as APIError {
            throw error
        } catch is CancellationError {
            throw APIError.cancelled
        } catch {
            throw APIError.decoding(error.localizedDescription)
        }
    }

    private func decode<T: Decodable>(_ type: T.Type, from data: Data) throws -> T {
        if data.isEmpty, type == EmptyResponse.self {
            return EmptyResponse() as! T
        }
        do {
            return try decoder.decode(type, from: data)
        } catch {
            AppLog.api.error("Decode failed: \(error.localizedDescription, privacy: .public)")
            throw APIError.decoding(error.localizedDescription)
        }
    }

    private func decodeHTTPError(data: Data, response: HTTPURLResponse) -> APIError {
        if let payload = try? decoder.decode(APIErrorPayload.self, from: data) {
            return APIError.http(status: response.statusCode, code: payload.error.code, message: payload.error.message)
        }
        return APIError.http(
            status: response.statusCode,
            code: "http_\(response.statusCode)",
            message: "The gateway returned HTTP \(response.statusCode)."
        )
    }

    private func makeURL(path: String, query: [URLQueryItem] = []) throws -> URL {
        guard let baseURL else { throw APIError.notConfigured }
        guard var components = URLComponents(url: baseURL, resolvingAgainstBaseURL: false) else {
            throw APIError.invalidServerURL
        }
        let basePath = components.path.hasSuffix("/") ? String(components.path.dropLast()) : components.path
        let cleanPath = path.hasPrefix("/") ? path : "/\(path)"
        components.path = basePath + cleanPath
        if !query.isEmpty { components.queryItems = query }
        guard let url = components.url else { throw APIError.invalidServerURL }
        return url
    }

    private func cacheKey(for url: URL) -> String {
        "\(cacheScope)|GET|\(url.absoluteString)"
    }

    private func isAuthEndpoint(_ path: String) -> Bool {
        path.hasPrefix("/api/auth/login") || path.hasPrefix("/api/auth/status") || path.hasPrefix("/api/auth/register")
    }

    private func captureCookies(from response: HTTPURLResponse) {
        guard let url = response.url, url.host == baseURL?.host else { return }
        var fields: [String: String] = [:]
        for (key, value) in response.allHeaderFields {
            if let key = key as? String, let value = value as? String {
                fields[key] = value
            }
        }
        let cookies = HTTPCookie.cookies(withResponseHeaderFields: fields, for: url)
        if let cookie = cookies.first(where: { $0.name == API.sessionCookie }), !cookie.value.isEmpty {
            sessionToken = cookie.value
            SessionVault.save(token: cookie.value)
        }
    }

    private func applySession(to request: inout URLRequest) {
        if let sessionToken, !sessionToken.isEmpty {
            request.setValue("\(API.sessionCookie)=\(sessionToken)", forHTTPHeaderField: "Cookie")
        }
    }

    private func networkMessage(_ error: URLError) -> String {
        switch error.code {
        case .notConnectedToInternet:
            "You appear to be offline. Showing saved data where available."
        case .networkConnectionLost:
            "The connection was interrupted. Check your network and try again."
        case .timedOut:
            "The gateway took too long to respond. Check that it is running and reachable."
        case .cannotFindHost, .dnsLookupFailed:
            "That server name could not be found. Check the URL, VPN or DNS."
        case .cannotConnectToHost:
            "Could not connect to the gateway. Check the URL, port, VPN or reverse proxy."
        case .secureConnectionFailed, .serverCertificateUntrusted, .serverCertificateHasBadDate,
             .serverCertificateHasUnknownRoot, .serverCertificateNotYetValid:
            "The HTTPS certificate was rejected. Check the certificate or use a trusted HTTPS endpoint."
        case .appTransportSecurityRequiresSecureConnection:
            "iOS blocked this HTTP connection. Use HTTPS, or a local network address with local networking enabled."
        default:
            error.localizedDescription
        }
    }
}

struct EmptyResponse: Codable, Sendable {}

/// Keeps the gateway session on the gateway. URLSession follows redirects by
/// default; this guard cancels a redirect to any other host so a reverse proxy
/// or image endpoint cannot forward the session token to a third party.
final class GatewayRedirectGuard: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    private let lock = NSLock()
    private var allowedHost: String?
    private var allowedPort: Int?

    init(allowedHost: String?, allowedPort: Int? = nil) {
        self.allowedHost = allowedHost
        self.allowedPort = allowedPort
    }

    func setAllowedHost(_ host: String?, port: Int?) {
        lock.lock()
        allowedHost = host
        allowedPort = port
        lock.unlock()
    }

    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        lock.lock()
        let host = allowedHost
        let port = allowedPort
        lock.unlock()

        let originalScheme = task.originalRequest?.url?.scheme ?? response.url?.scheme
        let newScheme = request.url?.scheme
        let secureOrLocal = newScheme == "https" || (newScheme == "http" && originalScheme == "http")
        guard
            let host,
            request.url?.host == host,
            request.url?.port == port,
            secureOrLocal
        else {
            completionHandler(nil)
            return
        }
        completionHandler(request)
    }
}

extension URLSessionConfiguration {
    static var hubblarr: URLSessionConfiguration {
        let configuration = URLSessionConfiguration.default
        configuration.httpCookieStorage = .shared
        configuration.httpShouldSetCookies = true
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        configuration.timeoutIntervalForRequest = 30
        configuration.timeoutIntervalForResource = 60
        configuration.waitsForConnectivity = false
        return configuration
    }
}

enum API {
    static let sessionCookie = "hubblarr_session"
}

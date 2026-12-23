import Foundation
import XCTest
@testable import Hubblarr

final class MockURLProtocol: URLProtocol, @unchecked Sendable {
    typealias Handler = (URLRequest) throws -> (HTTPURLResponse, Data)

    nonisolated(unsafe) static var handler: Handler?

    override class func canInit(with request: URLRequest) -> Bool { true }

    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = Self.handler else {
            client?.urlProtocol(self, didFailWithError: URLError(.unknown))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

final class Locked<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var value: Value

    init(_ value: Value) {
        self.value = value
    }

    func read() -> Value {
        lock.lock()
        defer { lock.unlock() }
        return value
    }

    func update(_ body: (inout Value) -> Void) {
        lock.lock()
        defer { lock.unlock() }
        body(&value)
    }
}

final class APIClientTests: XCTestCase {
    private var directory: URL!
    private var client: APIClient!

    override func setUp() async throws {
        try await super.setUp()
        directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)

        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [MockURLProtocol.self]
        client = APIClient(
            baseURL: URL(string: "https://hub.example.com")!,
            configuration: configuration,
            cache: ResponseCache(directory: directory.appendingPathComponent("cache"))
        )
        await client.setCacheScope("tests")
        HTTPCookieStorage.shared.removeCookies(since: .distantPast)
        SessionVault.clear()
    }

    override func tearDown() async throws {
        await client.clearSession()
        HTTPCookieStorage.shared.removeCookies(since: .distantPast)
        SessionVault.clear()
        try? FileManager.default.removeItem(at: directory)
        MockURLProtocol.handler = nil
        try await super.tearDown()
    }

    func testLoginStoresCookieAndLaterRequestsSendIt() async throws {
        let login = try Fixture.data("auth-login")
        let dashboard = try Fixture.data("dashboard")
        let sawCookie = Locked(false)

        MockURLProtocol.handler = { request in
            guard let url = request.url else { throw URLError(.badURL) }
            if url.path.hasSuffix("/api/auth/login") {
                let response = HTTPURLResponse(
                    url: url,
                    statusCode: 200,
                    httpVersion: nil,
                    headerFields: ["Set-Cookie": "hubblarr_session=test-token; Path=/; HttpOnly"]
                )!
                return (response, login)
            }
            if url.path.hasSuffix("/api/dashboard") {
                if request.value(forHTTPHeaderField: "Cookie")?.contains("hubblarr_session=test-token") == true {
                    sawCookie.update { $0 = true }
                }
                let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
                return (response, dashboard)
            }
            throw URLError(.badURL)
        }

        let user = try await client.login(username: "demo", password: "hubblarr-demo")
        XCTAssertEqual(user.username, "demo")
        await client.persistCurrentSessionCookie()
        XCTAssertEqual(SessionVault.loadToken(), "test-token")

        let data: DashboardData = try await client.request("/api/dashboard")
        XCTAssertEqual(data.services.count, 9)
        XCTAssertTrue(sawCookie.read())
    }

    func testGetFallsBackToCacheWhenOffline() async throws {
        let dashboard = try Fixture.data("dashboard")
        let fail = Locked(false)
        let connectivity = Locked<[Bool]>([])

        MockURLProtocol.handler = { request in
            guard let url = request.url else { throw URLError(.badURL) }
            if fail.read() { throw URLError(.notConnectedToInternet) }
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, dashboard)
        }
        client.onConnectivityChange = { offline in
            connectivity.update { $0.append(offline) }
        }

        let first: DashboardData = try await client.request("/api/dashboard")
        XCTAssertEqual(first.services.count, 9)
        fail.update { $0 = true }

        let second: DashboardData = try await client.request("/api/dashboard")
        XCTAssertEqual(second.library.total, first.library.total)
        XCTAssertEqual(connectivity.read().last, true)
    }

    func testAuthStatusIsNeverAnsweredFromCache() async throws {
        let status = try Fixture.data("auth-status")
        let fail = Locked(false)
        MockURLProtocol.handler = { request in
            if fail.read() { throw URLError(.notConnectedToInternet) }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, status)
        }

        let first = try await client.authStatus()
        XCTAssertEqual(first.user?.username, "demo")
        fail.update { $0 = true }

        do {
            _ = try await client.authStatus()
            XCTFail("Auth status must not be served from the cache")
        } catch let error as APIError {
            guard case .network = error else { return XCTFail("Unexpected error \(error)") }
        }
    }

    func testPostDoesNotFallBackToCache() async throws {
        let dashboard = try Fixture.data("dashboard")
        let fail = Locked(false)

        MockURLProtocol.handler = { request in
            guard let url = request.url else { throw URLError(.badURL) }
            if fail.read() { throw URLError(.networkConnectionLost) }
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, dashboard)
        }

        let _: DashboardData = try await client.request("/api/dashboard")
        fail.update { $0 = true }

        do {
            let _: DashboardData = try await client.request("/api/dashboard", method: .post)
            XCTFail("A write must not be answered from the cache")
        } catch let error as APIError {
            guard case .network = error else { return XCTFail("Expected a network error, got \(error)") }
        }
    }

    func testUnauthorizedIsSurfacedAndCallbackRuns() async throws {
        let unauthorized = Locked(false)
        let payload = Data(#"{"error":{"code":"unauthorized","message":"Sign in required"}}"#.utf8)
        MockURLProtocol.handler = { request in
            let url = request.url!
            let response = HTTPURLResponse(url: url, statusCode: 401, httpVersion: nil, headerFields: nil)!
            return (response, payload)
        }
        client.onUnauthorized = { unauthorized.update { $0 = true } }

        do {
            let _: DashboardData = try await client.request("/api/dashboard")
            XCTFail("Expected unauthorized")
        } catch let error as APIError {
            guard case .unauthorized = error else { return XCTFail("Unexpected error \(error)") }
        }
        XCTAssertTrue(unauthorized.read())
    }

    func testInvalidLoginUsesGatewayMessageWithoutExpiredSessionCallback() async throws {
        let unauthorized = Locked(false)
        let payload = Data(#"{"error":{"code":"invalid_credentials","message":"Incorrect username or password"}}"#.utf8)
        MockURLProtocol.handler = { request in
            let url = request.url!
            let response = HTTPURLResponse(url: url, statusCode: 401, httpVersion: nil, headerFields: nil)!
            return (response, payload)
        }
        client.onUnauthorized = { unauthorized.update { $0 = true } }

        do {
            _ = try await client.login(username: "wrong", password: "wrong-password")
            XCTFail("Expected invalid credentials")
        } catch let error as APIError {
            guard case .http(let status, let code, let message) = error else {
                return XCTFail("Unexpected error \(error)")
            }
            XCTAssertEqual(status, 401)
            XCTAssertEqual(code, "invalid_credentials")
            XCTAssertEqual(message, "Incorrect username or password")
            XCTAssertEqual(error.userMessage, "Incorrect username or password")
        }
        XCTAssertFalse(unauthorized.read(), "A failed sign-in must not trigger session-expired handling")
    }

    func testGatewaySessionIsNotLeakedToRemoteArtwork() async throws {
        SessionVault.save(token: "secret-gateway-token")
        await client.restoreSessionCookie()
        let sentCookie = Locked(false)
        MockURLProtocol.handler = { request in
            if request.url?.host == "image.tmdb.org" {
                sentCookie.update { $0 = request.value(forHTTPHeaderField: "Cookie") != nil }
            }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data([0x01, 0x02, 0x03]))
        }

        _ = try await client.imageData("https://image.tmdb.org/t/p/w500/poster.jpg")
        XCTAssertFalse(sentCookie.read(), "The gateway session must never be sent to a third-party image host")
    }

    func testGatewayRelativeArtworkUsesTheSession() async throws {
        SessionVault.save(token: "secret-gateway-token")
        await client.restoreSessionCookie()
        let sentCookie = Locked(false)
        let requestedURL = Locked<URL?>(nil)
        MockURLProtocol.handler = { request in
            if request.url?.host == "hub.example.com" {
                sentCookie.update { $0 = request.value(forHTTPHeaderField: "Cookie") == "hubblarr_session=secret-gateway-token" }
                requestedURL.update { $0 = request.url }
            }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data([0x01, 0x02, 0x03]))
        }

        _ = try await client.imageData("/api/services/svc/image?path=%2FMediaCover%2F1.jpg")
        XCTAssertTrue(sentCookie.read(), "Gateway artwork must authenticate with the session")
        let url = try XCTUnwrap(requestedURL.read())
        let components = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false))
        XCTAssertEqual(components.path, "/api/services/svc/image")
        XCTAssertEqual(components.queryItems?.first(where: { $0.name == "path" })?.value, "/MediaCover/1.jpg")
    }

    func testRedirectGuardStaysOnTheGatewayHost() {
        let redirectGuard = GatewayRedirectGuard(allowedHost: "hub.example.com", allowedPort: nil)
        let original = HTTPURLResponse(
            url: URL(string: "https://hub.example.com/api/dashboard")!,
            statusCode: 302,
            httpVersion: nil,
            headerFields: nil
        )!
        let sameHost = URLRequest(url: URL(string: "https://hub.example.com/login")!)
        let crossHost = URLRequest(url: URL(string: "https://evil.example.net/collect")!)
        let downgrade = URLRequest(url: URL(string: "http://hub.example.com/login")!)

        var sameResult: URLRequest?
        redirectGuard.urlSession(
            URLSession.shared,
            task: URLSession.shared.dataTask(with: original.url!),
            willPerformHTTPRedirection: original,
            newRequest: sameHost
        ) {
            sameResult = $0
        }
        XCTAssertNotNil(sameResult)

        var crossResult: URLRequest?
        redirectGuard.urlSession(
            URLSession.shared,
            task: URLSession.shared.dataTask(with: original.url!),
            willPerformHTTPRedirection: original,
            newRequest: crossHost
        ) {
            crossResult = $0
        }
        XCTAssertNil(crossResult)

        var downgradeResult: URLRequest?
        redirectGuard.urlSession(
            URLSession.shared,
            task: URLSession.shared.dataTask(with: original.url!),
            willPerformHTTPRedirection: original,
            newRequest: downgrade
        ) {
            downgradeResult = $0
        }
        XCTAssertNil(downgradeResult, "HTTPS must not be downgraded to HTTP")
    }

    func testGatewayErrorMessageIsPreserved() async throws {
        let payload = Data(#"{"error":{"code":"forbidden","message":"Only the owner can do that"}}"#.utf8)
        MockURLProtocol.handler = { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 403, httpVersion: nil, headerFields: nil)!
            return (response, payload)
        }

        do {
            let _: DashboardData = try await client.request("/api/dashboard")
            XCTFail("Expected an HTTP error")
        } catch let error as APIError {
            guard case .http(let status, let code, let message) = error else {
                return XCTFail("Unexpected error \(error)")
            }
            XCTAssertEqual(status, 403)
            XCTAssertEqual(code, "forbidden")
            XCTAssertEqual(message, "Only the owner can do that")
        }
    }

    func testDecodingFailureIsNotReportedAsNetworkDown() async throws {
        MockURLProtocol.handler = { request in
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, Data("not-json".utf8))
        }
        do {
            let _: DashboardData = try await client.request("/api/dashboard")
            XCTFail("Expected a decoding error")
        } catch let error as APIError {
            guard case .decoding = error else { return XCTFail("Unexpected error \(error)") }
        }
    }

    func testSessionVaultStoresOnlyTheTokenInKeychain() {
        SessionVault.clear()
        SessionVault.save(token: "round-trip-token")
        XCTAssertEqual(SessionVault.loadToken(), "round-trip-token")
        SessionVault.clear()
        XCTAssertNil(SessionVault.loadToken())
    }

    func testBasePathIsPreservedForReverseProxies() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [MockURLProtocol.self]
        let proxied = APIClient(
            baseURL: URL(string: "https://example.com/hubblarr")!,
            configuration: configuration,
            cache: ResponseCache(directory: directory.appendingPathComponent("cache2"))
        )
        let health = try Fixture.data("health")
        let path = Locked<String?>(nil)
        MockURLProtocol.handler = { request in
            path.update { $0 = request.url?.path }
            let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: nil)!
            return (response, health)
        }
        let result = try await proxied.gatewayHealth()
        XCTAssertEqual(result.name, "Hubblarr")
        XCTAssertEqual(path.read(), "/hubblarr/api/health")
    }
}

final class AppNotificationTapTests: XCTestCase {
    private let serverKey = "hubblarr.server"
    private let notificationId = "37ea9654-d5cd-4a9b-a68a-c9cb199dd7ec"

    override func setUp() async throws {
        try await super.setUp()
        cleanUp()
    }

    override func tearDown() async throws {
        cleanUp()
        try await super.tearDown()
    }

    private func cleanUp() {
        let defaults = UserDefaults.standard
        for key in defaults.dictionaryRepresentation().keys
        where key.hasPrefix("hubblarr.notifications") || key == serverKey || key == "hubblarr.lastUser" || key == "hubblarr.deployment" {
            defaults.removeObject(forKey: key)
        }
        SessionVault.clear()
        HTTPCookieStorage.shared.removeCookies(since: .distantPast)
        MockURLProtocol.handler = nil
    }

    @MainActor
    private func makeApp(readPaths: Locked<[String]>) throws -> AppState {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [MockURLProtocol.self]
        let client = APIClient(
            baseURL: URL(string: "https://hub.example.com")!,
            configuration: configuration,
            cache: ResponseCache(
                directory: FileManager.default.temporaryDirectory
                    .appendingPathComponent("hubblarr-notification-tests-\(UUID().uuidString)")
            )
        )
        let auth = try Fixture.data("auth-status")
        let inbox = Data(#"{"items":[],"unread":2,"preferences":[]}"#.utf8)
        let readResponse = Data(#"{"ok":true,"unread":1}"#.utf8)
        MockURLProtocol.handler = { request in
            guard let url = request.url else { throw URLError(.badURL) }
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: nil)!
            if url.path.hasSuffix("/api/auth/status") { return (response, auth) }
            if url.path.hasSuffix("/api/notifications") { return (response, inbox) }
            if url.path.hasSuffix("/read") {
                readPaths.update { $0.append(url.path) }
                return (response, readResponse)
            }
            throw URLError(.badURL)
        }
        SessionVault.save(token: "test-token")
        UserDefaults.standard.set("https://hub.example.com", forKey: serverKey)
        return AppState(client: client)
    }

    @MainActor
    func testNotificationTapMarksItemReadAndOpensLink() async throws {
        let readPaths = Locked<[String]>([])
        let app = try makeApp(readPaths: readPaths)
        await app.start()
        XCTAssertTrue(app.isSignedIn)
        XCTAssertEqual(app.unreadCount, 2)

        await app.openNotification(
            notificationId: notificationId,
            url: URL(string: "hubblarr://notifications")
        )

        XCTAssertEqual(app.unreadCount, 1)
        XCTAssertEqual(app.selectedTab, .more)
        XCTAssertEqual(readPaths.read().count, 1)
        XCTAssertTrue(readPaths.read()[0].hasSuffix("/api/notifications/\(notificationId)/read"))
    }

    @MainActor
    func testNotificationTapBeforeSessionReadyMarksReadAfterStart() async throws {
        let readPaths = Locked<[String]>([])
        let app = try makeApp(readPaths: readPaths)

        await app.openNotification(
            notificationId: notificationId,
            url: URL(string: "hubblarr://notifications")
        )
        XCTAssertTrue(readPaths.read().isEmpty)

        await app.start()

        XCTAssertTrue(app.isSignedIn)
        XCTAssertEqual(app.unreadCount, 1)
        XCTAssertEqual(readPaths.read().count, 1)
    }
}

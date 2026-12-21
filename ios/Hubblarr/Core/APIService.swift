import Foundation

struct OKResponse: Codable, Sendable {
    let ok: Bool
}

struct WebhookTestResult: Codable, Sendable {
    let ok: Bool
    let created: Int
    let sent: Int
}

enum LibrarySort: String, CaseIterable, Sendable {
    case titleAsc = "title-asc"
    case titleDesc = "title-desc"
    case releaseDesc = "release-desc"
    case releaseAsc = "release-asc"
    case addedDesc = "added-desc"
    case addedAsc = "added-asc"
    case runtimeDesc = "runtime-desc"
    case runtimeAsc = "runtime-asc"

    var label: String {
        switch self {
        case .titleAsc: "Name (A–Z)"
        case .titleDesc: "Name (Z–A)"
        case .releaseDesc: "Release date (newest)"
        case .releaseAsc: "Release date (oldest)"
        case .addedDesc: "Recently added"
        case .addedAsc: "Oldest added"
        case .runtimeDesc: "Longest runtime"
        case .runtimeAsc: "Shortest runtime"
        }
    }
}

struct LibraryQuery: Sendable {
    var q: String?
    var type: String = "all"
    var serviceId: String?
    var missing: Bool = false
    var onDisk: Bool = false
    var watched: Bool = false
    var page: Int = 1
    var pageSize: Int = 30
    var sort: LibrarySort = .titleAsc

    var queryItems: [URLQueryItem] {
        var items: [URLQueryItem] = [
            .init(name: "type", value: type),
            .init(name: "sort", value: sort.rawValue),
            .init(name: "page", value: String(page)),
            .init(name: "pageSize", value: String(pageSize))
        ]
        if let q, !q.isEmpty { items.append(.init(name: "q", value: q)) }
        if let serviceId { items.append(.init(name: "serviceId", value: serviceId)) }
        if missing { items.append(.init(name: "missing", value: "true")) }
        if onDisk { items.append(.init(name: "onDisk", value: "true")) }
        if watched { items.append(.init(name: "watched", value: "true")) }
        return items
    }
}

extension APIClient {
    // MARK: Auth

    func authStatus() async throws -> AuthStatus {
        try await request("/api/auth/status")
    }

    func login(username: String, password: String) async throws -> PublicUser {
        let response: AuthUserResponse = try await request(
            "/api/auth/login",
            method: .post,
            body: LoginBody(username: username, password: password)
        )
        return response.user
    }

    func register(username: String, displayName: String, password: String) async throws -> PublicUser {
        let response: AuthUserResponse = try await request(
            "/api/auth/register",
            method: .post,
            body: RegisterBody(username: username, displayName: displayName, password: password)
        )
        return response.user
    }

    func logout() async throws {
        let _: OKResponse = try await request("/api/auth/logout", method: .post)
    }

    func changePassword(current: String, new: String) async throws {
        let _: OKResponse = try await request(
            "/api/auth/password",
            method: .post,
            body: PasswordBody(currentPassword: current, newPassword: new)
        )
    }

    func gatewayHealth() async throws -> GatewayHealth {
        try await request("/api/health")
    }

    // MARK: Dashboard and services

    func dashboard() async throws -> DashboardData {
        try await request("/api/dashboard")
    }

    func services() async throws -> [ServiceSummary] {
        try await request("/api/services")
    }

    func service(id: String) async throws -> ServiceSummary {
        try await request("/api/services/\(id)")
    }

    func createService(_ input: ServiceInput) async throws -> ServiceSummary {
        try await request("/api/services", method: .post, body: input)
    }

    func updateService(id: String, patch: ServicePatch) async throws -> ServiceSummary {
        try await request("/api/services/\(id)", method: .put, body: patch)
    }

    func deleteService(id: String) async throws {
        let _: OKResponse = try await request("/api/services/\(id)", method: .delete)
    }

    func testService(id: String, draft: ServicePatch? = nil) async throws -> ServiceTestResult {
        if let draft {
            return try await request("/api/services/\(id)/test", method: .post, body: draft)
        }
        return try await request("/api/services/\(id)/test", method: .post)
    }

    func testWebhook(id: String) async throws -> WebhookTestResult {
        try await request("/api/services/\(id)/webhook/test", method: .post)
    }

    // MARK: Library

    func library(_ query: LibraryQuery) async throws -> LibraryResponse {
        try await request("/api/library", query: query.queryItems)
    }

    func item(serviceId: String, itemId: Int) async throws -> LibraryItemDetail {
        try await request("/api/services/\(serviceId)/library/\(itemId)")
    }

    func monitor(serviceId: String, itemId: Int, monitored: Bool, seasonNumber: Int? = nil) async throws -> ActionOutcome {
        try await request(
            "/api/services/\(serviceId)/library/\(itemId)/monitor",
            method: .post,
            body: MonitorBody(monitored: monitored, seasonNumber: seasonNumber)
        )
    }

    func searchItem(serviceId: String, itemId: Int, seasonNumber: Int? = nil) async throws -> ActionOutcome {
        try await request(
            "/api/services/\(serviceId)/library/\(itemId)/search",
            method: .post,
            body: LibrarySearchBody(seasonNumber: seasonNumber)
        )
    }

    func removeItem(serviceId: String, itemId: Int, deleteFiles: Bool) async throws -> ActionOutcome {
        try await request(
            "/api/services/\(serviceId)/library/\(itemId)",
            method: .delete,
            query: [.init(name: "deleteFiles", value: deleteFiles ? "true" : "false")]
        )
    }

    func lookup(serviceId: String, term: String) async throws -> [LookupResult] {
        try await request(
            "/api/services/\(serviceId)/lookup",
            query: [.init(name: "term", value: term)]
        )
    }

    func addOptions(serviceId: String) async throws -> AddOptions {
        try await request("/api/services/\(serviceId)/options")
    }

    func addMedia(serviceId: String, body: AddMediaBody) async throws -> ActionOutcome {
        try await request("/api/services/\(serviceId)/add", method: .post, body: body)
    }

    func releases(serviceId: String, seriesId: Int? = nil, movieId: Int? = nil) async throws -> [Release] {
        var query: [URLQueryItem] = []
        if let seriesId { query.append(.init(name: "seriesId", value: String(seriesId))) }
        if let movieId { query.append(.init(name: "movieId", value: String(movieId))) }
        return try await request("/api/services/\(serviceId)/releases", query: query)
    }

    func grab(serviceId: String, guid: String, indexerId: Int) async throws -> ActionOutcome {
        try await request(
            "/api/services/\(serviceId)/releases/grab",
            method: .post,
            body: GrabBody(guid: guid, indexerId: indexerId)
        )
    }

    // MARK: Calendar and downloads

    func calendar(from: String? = nil, to: String? = nil) async throws -> CalendarResponse {
        var query: [URLQueryItem] = []
        if let from { query.append(.init(name: "from", value: from)) }
        if let to { query.append(.init(name: "to", value: to)) }
        return try await request("/api/calendar", query: query)
    }

    func downloads() async throws -> DownloadsData {
        try await request("/api/downloads")
    }

    func downloadAction(
        serviceId: String,
        action: String,
        hashes: [String]? = nil,
        all: Bool? = nil,
        deleteFiles: Bool? = nil
    ) async throws -> ActionOutcome {
        try await request(
            "/api/services/\(serviceId)/downloads",
            method: .post,
            body: DownloadActionBody(action: action, hashes: hashes, all: all, deleteFiles: deleteFiles)
        )
    }

    // MARK: Integrations

    func integration(serviceId: String) async throws -> IntegrationData {
        try await request("/api/services/\(serviceId)/integration")
    }

    func integrationRequestAction(
        serviceId: String,
        requestId: String,
        action: IntegrationActionKind
    ) async throws -> ActionOutcome {
        try await request(
            "/api/services/\(serviceId)/integration/requests/\(requestId)/\(action.rawValue)",
            method: .post
        )
    }

    func submitIntegrationRequest(message: String, contact: String?) async throws -> IntegrationRequestResponse {
        try await request(
            "/api/integration-requests",
            method: .post,
            body: IntegrationRequestBody(message: message, contact: contact)
        )
    }

    // MARK: Household

    func users() async throws -> [UserWithGrants] {
        try await request("/api/users")
    }

    func createUser(username: String, displayName: String, password: String) async throws -> UserWithGrants {
        try await request(
            "/api/users",
            method: .post,
            body: CreateUserBody(username: username, displayName: displayName, password: password)
        )
    }

    func setGrants(userId: String, serviceIds: [String]) async throws -> UserWithGrants {
        try await request(
            "/api/users/\(userId)/grants",
            method: .put,
            body: GrantsBody(serviceIds: serviceIds)
        )
    }

    func resetUserPassword(userId: String, newPassword: String) async throws {
        let _: OKResponse = try await request(
            "/api/users/\(userId)/password",
            method: .post,
            body: ResetPasswordBody(newPassword: newPassword)
        )
    }

    func deleteUser(userId: String) async throws {
        let _: OKResponse = try await request("/api/users/\(userId)", method: .delete)
    }

    // MARK: Notifications

    func notifications(limit: Int = 60) async throws -> NotificationsData {
        try await request("/api/notifications", query: [.init(name: "limit", value: String(limit))])
    }

    func markNotificationRead(id: String) async throws -> ReadResponse {
        try await request("/api/notifications/\(id)/read", method: .post)
    }

    func markAllNotificationsRead() async throws -> ReadResponse {
        try await request("/api/notifications/read-all", method: .post)
    }

    func updateNotificationPreferences(_ preferences: [NotificationPreference]) async throws -> [NotificationPreference] {
        try await request(
            "/api/notification-preferences",
            method: .put,
            body: NotificationPreferencesBody(preferences: preferences)
        )
    }
}

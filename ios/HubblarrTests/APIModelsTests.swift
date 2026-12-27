import Foundation
import XCTest
@testable import Hubblarr

enum Fixture {
    static func data(_ name: String) throws -> Data {
        guard let url = Bundle(for: FixtureAnchor.self).url(forResource: name, withExtension: "json") else {
            throw FixtureError.missing(name)
        }
        return try Data(contentsOf: url)
    }

    static func decode<T: Decodable>(_ type: T.Type, _ name: String) throws -> T {
        try JSONDecoder().decode(type, from: data(name))
    }

    enum FixtureError: Error {
        case missing(String)
    }

    private final class FixtureAnchor {}
}

final class APIModelsTests: XCTestCase {
    func testAuthStatusFromGateway() throws {
        let status = try Fixture.decode(AuthStatus.self, "auth-status")
        XCTAssertEqual(status.user?.username, "demo")
        XCTAssertEqual(status.user?.role, .owner)
        XCTAssertEqual(status.deployment, .production)
    }

    func testDashboardFromGateway() throws {
        let dashboard = try Fixture.decode(DashboardData.self, "dashboard")
        XCTAssertEqual(dashboard.services.count, 9)
        XCTAssertGreaterThan(dashboard.library.total, 0)
        XCTAssertEqual(dashboard.library.total, dashboard.library.have + dashboard.library.missing)
        XCTAssertEqual(dashboard.library.movies.have + dashboard.library.movies.missing, dashboard.library.movies.total)
        XCTAssertEqual(dashboard.downloads.count, 2)
        XCTAssertFalse(dashboard.upcoming.isEmpty)
        XCTAssertNotNil(dashboard.services.first(where: { $0.service.type == .sonarr })?.health.appName)
        let jellyfin = try XCTUnwrap(dashboard.services.first(where: { $0.service.type == .jellyfin }))
        XCTAssertEqual(jellyfin.stats.prefix(2).map(\.label), ["Active streams", "Movies"])
        XCTAssertEqual(jellyfin.stats.first?.value, "1")
    }

    @MainActor
    func testConnectionTestUpdatesHealthBeyondDashboardSnapshot() throws {
        let dashboard = try Fixture.decode(DashboardData.self, "dashboard")
        let existing = try XCTUnwrap(dashboard.services.first)
        let addedServiceId = "svc-newly-added"
        let app = AppState()

        app.updateDashboardSnapshot(dashboard)
        XCTAssertEqual(app.health(for: existing.id)?.status, .ok)
        XCTAssertNil(app.health(for: addedServiceId))

        app.updateServiceHealth(
            ServiceTestResult(
                ok: false,
                appName: nil,
                version: nil,
                latencyMs: 34,
                message: "Could not reach Grimmory"
            ),
            for: addedServiceId
        )
        XCTAssertEqual(app.health(for: addedServiceId)?.status, .error)
        XCTAssertEqual(app.health(for: addedServiceId)?.message, "Could not reach Grimmory")

        app.updateServiceHealth(
            ServiceTestResult(
                ok: true,
                appName: "Grimmory",
                version: "2.0.0",
                latencyMs: 12,
                message: nil
            ),
            for: addedServiceId
        )
        let health = try XCTUnwrap(app.health(for: addedServiceId))
        XCTAssertEqual(health.status, .ok)
        XCTAssertEqual(health.appName, "Grimmory")
        XCTAssertEqual(health.version, "2.0.0")
        XCTAssertFalse(health.checkedAt.isEmpty)
    }

    func testBookFiltersFollowConnectedServices() {
        func service(_ type: ServiceType, enabled: Bool = true) -> ServiceSummary {
            ServiceSummary(
                id: "svc-\(type.rawValue)",
                name: type.meta.label,
                type: type,
                baseUrl: "https://example.test",
                username: nil,
                enabled: enabled,
                webhookUrl: nil,
                createdAt: nil,
                updatedAt: nil
            )
        }

        XCTAssertEqual(
            MediaFilter.available(for: [service(.sonarr), service(.radarr)]),
            [.all, .series, .movie]
        )
        XCTAssertEqual(
            MediaFilter.available(for: [service(.sonarr), service(.radarr), service(.grimmory)]),
            [.all, .series, .movie, .book, .audiobook]
        )
        XCTAssertEqual(
            MediaFilter.available(for: [service(.audiobookshelf)]),
            [.all, .audiobook]
        )
        XCTAssertEqual(
            MediaFilter.available(for: [service(.grimmory, enabled: false)]),
            [.all]
        )
    }

    func testBookAndAudiobookLibraryItemsDecode() throws {
        let payload = Data(#"""
        {
          "items": [
            {
              "key": "svc-grimmory:book:1",
              "serviceId": "svc-grimmory",
              "serviceName": "Grimmory",
              "serviceType": "grimmory",
              "upstreamId": 1,
              "kind": "book",
              "title": "The Name of the Wind",
              "author": "Patrick Rothfuss",
              "year": 2007,
              "quality": "EPUB",
              "monitored": true,
              "hasFile": true,
              "stats": { "total": 1, "have": 1, "missing": 0, "sizeBytes": 2400000 },
              "trackedStats": { "total": 1, "have": 1, "missing": 0, "sizeBytes": 2400000 }
            },
            {
              "key": "svc-audiobookshelf:audiobook:li_way_of_kings",
              "serviceId": "svc-audiobookshelf",
              "serviceName": "Audiobookshelf",
              "serviceType": "audiobookshelf",
              "upstreamId": 42,
              "kind": "audiobook",
              "title": "The Way of Kings",
              "author": "Brandon Sanderson",
              "runtime": 2667,
              "quality": "Audiobook",
              "monitored": true,
              "hasFile": true,
              "stats": { "total": 1, "have": 1, "missing": 0, "sizeBytes": 1500000000 },
              "trackedStats": { "total": 1, "have": 1, "missing": 0, "sizeBytes": 1500000000 }
            }
          ],
          "total": 2,
          "page": 1,
          "pageSize": 30,
          "errors": []
        }
        """#.utf8)
        let response = try JSONDecoder().decode(LibraryResponse.self, from: payload)
        XCTAssertEqual(response.items.count, 2)
        XCTAssertEqual(response.items[0].kind, .book)
        XCTAssertEqual(response.items[0].author, "Patrick Rothfuss")
        XCTAssertEqual(response.items[1].kind, .audiobook)
        XCTAssertEqual(response.items[1].serviceType, .audiobookshelf)
        XCTAssertEqual(response.items[1].runtime, 2667)
    }

    func testLibraryPageFromGateway() throws {
        let page = try Fixture.decode(LibraryResponse.self, "library")
        XCTAssertEqual(page.page, 1)
        XCTAssertEqual(page.pageSize, 10)
        XCTAssertGreaterThan(page.total, 3)
        XCTAssertEqual(page.items.count, min(10, page.total))
        let item = try XCTUnwrap(page.items.first)
        XCTAssertFalse(item.title.isEmpty)
        XCTAssertNotNil(item.stats.total)
        XCTAssertFalse(page.errors.map(\.serviceName).joined().contains("Sonarr"))
    }

    func testLibraryQueryCarriesStatusFilters() {
        let query = LibraryQuery(type: "series", missing: true, onDisk: true, watched: true, page: 2, pageSize: 30, sort: .releaseDesc)
        let items = Dictionary(uniqueKeysWithValues: query.queryItems.compactMap { item -> (String, String)? in
            guard let value = item.value else { return nil }
            return (item.name, value)
        })
        XCTAssertEqual(items["type"], "series")
        XCTAssertEqual(items["sort"], "release-desc")
        XCTAssertEqual(items["missing"], "true")
        XCTAssertEqual(items["onDisk"], "true")
        XCTAssertEqual(items["watched"], "true")
        XCTAssertEqual(items["page"], "2")
    }

    func testBeszelUsesEmailAndPasswordSignIn() {
        if case .login = ServiceType.beszel.meta.credential {} else {
            XCTFail("Beszel should use username/password login credentials")
        }
        XCTAssertEqual(ServiceType.beszel.loginLabel, "Email")
        XCTAssertEqual(ServiceType.beszel.loginPlaceholder, "you@example.com")
        XCTAssertNotNil(ServiceType.beszel.loginHint)
        XCTAssertEqual(ServiceType.grimmory.loginLabel, "Username")
        XCTAssertEqual(ServiceType.grimmory.loginPlaceholder, "admin")
    }

    func testServiceTestResultDecodesMfaChallenge() throws {
        let payload = Data(#"""
        {
          "ok": false,
          "latencyMs": 18,
          "message": "Beszel sent a 6-digit MFA code to your email.",
          "mfaRequired": true,
          "mfaChallenge": { "otpId": "otp-123" }
        }
        """#.utf8)
        let result = try JSONDecoder().decode(ServiceTestResult.self, from: payload)
        XCTAssertFalse(result.ok)
        XCTAssertEqual(result.mfaRequired, true)
        XCTAssertEqual(result.mfaChallenge?.otpId, "otp-123")
    }

    func testServiceGroupingMatchesLandingPage() {
        let grouped = Dictionary(grouping: ServiceType.selectable, by: { $0.meta.group })
        XCTAssertEqual(grouped[.media]?.map(\.rawValue).sorted(), [
            "audiobookshelf", "grimmory", "jellyfin"
        ])
        XCTAssertEqual(grouped[.arr]?.map(\.rawValue).sorted(), [
            "bazarr", "prowlarr", "radarr", "sonarr"
        ])
        XCTAssertEqual(grouped[.downloads]?.map(\.rawValue).sorted(), [
            "qbittorrent", "sabnzbd"
        ])
        XCTAssertEqual(grouped[.integrations]?.map(\.rawValue).sorted(), [
            "seerr"
        ])
        XCTAssertEqual(grouped[.monitoring]?.map(\.rawValue).sorted(), [
            "beszel", "uptime-kuma"
        ])
        XCTAssertEqual(ServiceGroup.allCases.map(\.title), [
            "Media", "*arr", "Downloads", "Integrations", "Monitoring"
        ])
    }

    func testAddMediaBodyEncodesSeriesMonitor() throws {
        let body = AddMediaBody(
            lookupId: "lookup-1",
            qualityProfileId: 1,
            rootFolderPath: "/tv",
            monitored: true,
            search: true,
            seasonNumbers: nil,
            monitor: .firstSeason
        )
        let payload = try JSONSerialization.jsonObject(with: JSONEncoder().encode(body)) as? [String: Any]
        XCTAssertEqual(payload?["monitor"] as? String, "firstSeason")
        XCTAssertEqual(payload?["monitored"] as? Bool, true)
    }

    func testLibraryDetailKeepsSeasonsAndBackdropFields() throws {
        let detail = try Fixture.decode(LibraryItemDetail.self, "library-detail")
        XCTAssertEqual(detail.kind, .series)
        XCTAssertFalse(detail.seasons?.isEmpty ?? true)
        XCTAssertEqual(detail.seasons?.first?.seasonNumber, 1)
        XCTAssertEqual(detail.network, "Disney+")
        XCTAssertEqual(detail.releaseDate, "2022-09-21")
        XCTAssertTrue(detail.tracked.total == 0)
    }

    func testMovieDetailBuildsLetterboxdURLFromStableIDs() throws {
        let withBoth = try movieDetail(tmdbId: 639, imdbId: "tt0098635")
        XCTAssertEqual(withBoth.letterboxdURL?.absoluteString, "https://letterboxd.com/tmdb/639/")

        let imdbOnly = try movieDetail(imdbId: " TT0098635 ")
        XCTAssertEqual(imdbOnly.letterboxdURL?.absoluteString, "https://letterboxd.com/imdb/tt0098635/")

        let fallback = try movieDetail(tmdbId: 0, imdbId: "tt0098635")
        XCTAssertEqual(fallback.letterboxdURL?.absoluteString, "https://letterboxd.com/imdb/tt0098635/")

        let noIDs = try movieDetail()
        XCTAssertNil(noIDs.letterboxdURL)

        let invalidIMDb = try movieDetail(imdbId: "not-an-id")
        XCTAssertNil(invalidIMDb.letterboxdURL)

        let series = try movieDetail(tmdbId: 1396, kind: .series)
        XCTAssertNil(series.letterboxdURL)
    }

    private func movieDetail(
        tmdbId: Int? = nil,
        imdbId: String? = nil,
        kind: MediaKind = .movie
    ) throws -> LibraryItemDetail {
        var payload: [String: Any] = [
            "key": "service:movie:1",
            "serviceId": "service",
            "serviceName": "Radarr",
            "serviceType": "radarr",
            "upstreamId": 1,
            "kind": kind.rawValue,
            "title": "When Harry Met Sally...",
            "monitored": true,
            "stats": [:]
        ]
        if let tmdbId { payload["tmdbId"] = tmdbId }
        if let imdbId { payload["imdbId"] = imdbId }
        let data = try JSONSerialization.data(withJSONObject: payload)
        return try JSONDecoder().decode(LibraryItemDetail.self, from: data)
    }

    func testCalendarFromGateway() throws {
        let calendar = try Fixture.decode(CalendarResponse.self, "calendar")
        XCTAssertFalse(calendar.entries.isEmpty)
        XCTAssertTrue(calendar.errors.isEmpty)
        let series = try XCTUnwrap(calendar.entries.first(where: { $0.kind == .series }))
        XCTAssertNotNil(series.seasonNumber)
        XCTAssertNotNil(Format.parseDate(series.date))
    }

    func testDownloadsFromGateway() throws {
        let downloads = try Fixture.decode(DownloadsData.self, "downloads")
        XCTAssertEqual(downloads.clients.count, 2)
        XCTAssertFalse(downloads.items.isEmpty)
        let qbit = try XCTUnwrap(downloads.clients.first(where: { $0.serviceType == .qbittorrent }))
        XCTAssertGreaterThan(qbit.count(for: .seeding), 0)
        XCTAssertNotNil(downloads.items.first?.status)
    }

    func testIntegrationActionsDecode() throws {
        let integration = try Fixture.decode(IntegrationData.self, "integration")
        XCTAssertEqual(integration.service.type, .seerr)
        let item = try XCTUnwrap(integration.sections.flatMap(\.items).first(where: { $0.actions?.isEmpty == false }))
        XCTAssertEqual(item.actions?.first?.action, .approve)
        XCTAssertNotNil(item.id)
    }

    func testJellyfinIntegrationSeparatesPlayingPausedAndIdleSessions() throws {
        let integration = try Fixture.decode(IntegrationData.self, "integration-jellyfin")
        XCTAssertEqual(integration.service.type, .jellyfin)
        XCTAssertEqual(integration.metrics.first?.label, "Active streams")
        XCTAssertEqual(integration.metrics.first?.value, "1")
        let sessions = try XCTUnwrap(integration.sections.first(where: { $0.title == "Active sessions" }))
        XCTAssertEqual(sessions.variant, .cards)
        XCTAssertEqual(sessions.total, 2)
        XCTAssertEqual(sessions.items.compactMap(\.id), ["session-1", "session-2"])
        XCTAssertEqual(sessions.items.compactMap(\.status), ["Playing", "Paused"])
        XCTAssertEqual(sessions.items.first?.tone, .info)
        XCTAssertEqual(sessions.items.last?.tone, .warn)
    }

    func testNotificationPreferencesAndUnread() throws {
        let notifications = try Fixture.decode(NotificationsData.self, "notifications")
        XCTAssertEqual(notifications.unread, 6)
        XCTAssertEqual(notifications.items.count, 6)
        XCTAssertEqual(notifications.preferences.count, 3)
        XCTAssertEqual(notifications.items.first?.category, .test)
        XCTAssertEqual(notifications.items.first?.isUnread, true)

        let added = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "LibraryAdded" }))
        XCTAssertEqual(added.displaySymbol, "plus.circle.fill")
        XCTAssertEqual(added.url, "/library/svc-sonarr/1")

        let removed = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "LibraryRemoved" }))
        XCTAssertEqual(removed.displaySymbol, "trash.fill")

        let unavailable = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "ServiceUnavailable" }))
        XCTAssertEqual(unavailable.category, .health)
        XCTAssertEqual(unavailable.displaySymbol, "exclamationmark.triangle.fill")

        let recovered = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "ServiceRecovered" }))
        XCTAssertEqual(recovered.displaySymbol, "checkmark.circle.fill")

        let upgraded = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "MovieFileUpgraded" }))
        XCTAssertEqual(upgraded.displaySymbol, "arrow.up.circle.fill")
    }

    func testUpgradedWebhookItemUsesUpgradeIcon() {
        let item = NotificationItem(
            id: "n-upgrade",
            serviceId: "svc-sonarr",
            serviceName: "Sonarr",
            eventType: "Download",
            category: .library,
            title: "Episode upgraded on Sonarr",
            body: "Severance · S2E7",
            url: "/library/svc-sonarr/1",
            readAt: nil,
            createdAt: "2026-12-20T11:32:10.521Z"
        )
        XCTAssertEqual(item.displaySymbol, "arrow.up.circle.fill")
    }

    func testNotificationDeepLinksParse() throws {
        let notifications = try Fixture.decode(NotificationsData.self, "notifications")
        let added = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "LibraryAdded" }))
        XCTAssertEqual(
            DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com\(added.url)"))),
            .media(serviceId: "svc-sonarr", itemId: 1)
        )
        let removed = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "LibraryRemoved" }))
        XCTAssertEqual(
            DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com\(removed.url)"))),
            .library(serviceId: "svc-sonarr")
        )
        let unavailable = try XCTUnwrap(notifications.items.first(where: { $0.eventType == "ServiceUnavailable" }))
        XCTAssertEqual(
            DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com\(unavailable.url)"))),
            .serviceEditor(id: "svc-radarr")
        )
    }

    func testServiceListCoversAllSupportedIntegrations() throws {
        let services = try Fixture.decode([ServiceSummary].self, "services")
        XCTAssertEqual(services.count, 12)
        XCTAssertEqual(Set(services.map(\.type)), Set(ServiceType.selectable))
    }

    func testUsersAndHealth() throws {
        let users = try Fixture.decode([UserWithGrants].self, "users")
        XCTAssertFalse(users.isEmpty)
        XCTAssertEqual(users.first?.user.role, .owner)
        let health = try Fixture.decode(GatewayHealth.self, "health")
        XCTAssertTrue(health.ok)
        XCTAssertEqual(health.name, "Hubblarr")
    }
}

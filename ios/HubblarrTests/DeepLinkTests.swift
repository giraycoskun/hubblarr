import XCTest
@testable import Hubblarr

final class DeepLinkTests: XCTestCase {
    func testGatewayLibraryDetail() throws {
        let url = try XCTUnwrap(URL(string: "https://hub.example.com/library/service-a/42?x=1"))
        XCTAssertEqual(DeepLinkParser.parse(url), .media(serviceId: "service-a", itemId: 42))
    }

    func testGatewayLibraryServiceFilter() throws {
        let url = try XCTUnwrap(URL(string: "https://hub.example.com/library?service=abc"))
        XCTAssertEqual(DeepLinkParser.parse(url), .library(serviceId: "abc"))
    }

    func testGatewayLibraryWithoutFilter() throws {
        XCTAssertEqual(DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com/library"))), .library(serviceId: nil))
    }

    func testCustomSchemeUsesHostAsFirstSegment() throws {
        let url = try XCTUnwrap(URL(string: "hubblarr://settings/services/service-1"))
        XCTAssertEqual(DeepLinkParser.parse(url), .serviceEditor(id: "service-1"))
    }

    func testNewServiceLink() throws {
        XCTAssertEqual(
            DeepLinkParser.parse(try XCTUnwrap(URL(string: "hubblarr://settings/services/new"))),
            .serviceEditor(id: nil)
        )
    }

    func testInboxAndNotificationSettings() throws {
        XCTAssertEqual(DeepLinkParser.parse(try XCTUnwrap(URL(string: "hubblarr://notifications"))), .inbox)
        XCTAssertEqual(
            DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com/settings/notifications"))),
            .notificationSettings
        )
    }

    func testIntegrationAndMissing() throws {
        XCTAssertEqual(
            DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com/integration/service-9"))),
            .integration(serviceId: "service-9")
        )
        XCTAssertEqual(DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com/missing"))), .missing)
    }

    func testUnknownPathIsRejected() throws {
        XCTAssertNil(DeepLinkParser.parse(try XCTUnwrap(URL(string: "https://hub.example.com/not-a-screen"))))
    }
}

final class FormatTests: XCTestCase {
    func testByteAndRateFormatting() {
        XCTAssertFalse(Format.bytes(Int64(0)).isEmpty)
        XCTAssertTrue(Format.bytes(Int64(1_500_000_000)).contains("GB"))
        XCTAssertTrue(Format.bps(42_600_000).hasSuffix("/s"))
        XCTAssertEqual(Format.bps(0), "0 B/s")
    }

    func testEtaFormatting() {
        XCTAssertEqual(Format.eta(nil), "—")
        XCTAssertEqual(Format.eta(45), "45s")
        XCTAssertEqual(Format.eta(90), "1m 30s")
        XCTAssertEqual(Format.eta(3_930), "1h 05m")
    }

    func testDateOnlyAndISODatesParse() throws {
        let dateOnly = try XCTUnwrap(Format.parseDate("2026-12-03"))
        let components = Calendar.current.dateComponents([.year, .month, .day], from: dateOnly)
        XCTAssertEqual(components.year, 2026)
        XCTAssertEqual(components.month, 12)
        XCTAssertEqual(components.day, 3)

        XCTAssertNotNil(Format.parseDate("2026-12-06T11:32:10.521Z"))
        XCTAssertNil(Format.parseDate("not a date"))
    }

    func testSeasonEpisodeAndDayKey() {
        XCTAssertEqual(Format.seasonEpisode(2, 7), "S2E7")
        XCTAssertEqual(Format.seasonEpisode(2, nil), "Season 2")
        XCTAssertNil(Format.seasonEpisode(nil, 7))
        XCTAssertEqual(Format.dayKey("2026-12-03"), "2026-12-03")
    }

    func testPercentIsRounded() {
        XCTAssertEqual(Format.percent(0.626), "63%")
        XCTAssertEqual(Format.percent(1), "100%")
    }

    func testUnreleasedCalendarClassification() throws {
        var components = DateComponents()
        components.calendar = Calendar.current
        components.year = 2026
        components.month = 12
        components.day = 16
        components.hour = 12
        let now = try XCTUnwrap(components.date)

        XCTAssertTrue(Format.isUnreleased("2026-12-16", hasFile: false, now: now))
        XCTAssertTrue(Format.isUnreleased("2026-12-23", hasFile: false, now: now))
        XCTAssertFalse(Format.isUnreleased("2026-12-15", hasFile: false, now: now))
        XCTAssertFalse(Format.isUnreleased("2026-12-23", hasFile: true, now: now))

        let future = ISO8601DateFormatter().string(from: now.addingTimeInterval(3_600))
        let past = ISO8601DateFormatter().string(from: now.addingTimeInterval(-3_600))
        XCTAssertTrue(Format.isUnreleased(future, hasFile: false, now: now))
        XCTAssertFalse(Format.isUnreleased(past, hasFile: false, now: now))
    }

    func testCalendarStampShowsReleaseKindForTimestampDates() {
        let stamp = Format.calendarStamp("2026-12-15T00:00:00Z", kind: "cinemas")
        XCTAssertEqual(stamp?.hasPrefix("Cinemas · "), true)
        XCTAssertEqual(stamp?.contains(":"), false)

        let fallback = Format.calendarStamp("2026-12-15", kind: nil)
        XCTAssertNotNil(fallback)
        XCTAssertTrue(fallback?.contains("15") == true)
    }
}

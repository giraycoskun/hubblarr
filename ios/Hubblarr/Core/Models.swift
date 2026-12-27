import Foundation

// MARK: - Enums

enum Role: String, Codable, Sendable {
    case owner
    case member

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = Role(rawValue: value) ?? .member
    }
}

enum ServiceType: String, Codable, CaseIterable, Sendable {
    case sonarr
    case radarr
    case qbittorrent
    case sabnzbd
    case seerr
    case bazarr
    case prowlarr
    case jellyfin
    case audiobookshelf
    case grimmory
    case beszel
    case uptimeKuma = "uptime-kuma"
    case unknown

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = ServiceType(rawValue: value) ?? .unknown
    }

    static var selectable: [ServiceType] {
        allCases.filter { $0 != .unknown }
    }

    var meta: ServiceMeta {
        switch self {
        case .sonarr:
            ServiceMeta(label: "Sonarr", shortLabel: "TV", group: .arr, credential: .apiKey,
                        hint: "TV library automation", symbol: "tv.fill", tint: .init(hex: 0x4EA3FF))
        case .radarr:
            ServiceMeta(label: "Radarr", shortLabel: "Movies", group: .arr, credential: .apiKey,
                        hint: "Movie library automation", symbol: "film.fill", tint: .init(hex: 0xF6C85F))
        case .qbittorrent:
            ServiceMeta(label: "qBittorrent", shortLabel: "qBittorrent", group: .downloads, credential: .login,
                        hint: "Torrent client", symbol: "arrow.down.circle.fill", tint: .init(hex: 0x56C8F0))
        case .sabnzbd:
            ServiceMeta(label: "SABnzbd", shortLabel: "SABnzbd", group: .downloads, credential: .apiKey,
                        hint: "Usenet client", symbol: "tray.and.arrow.down.fill", tint: .init(hex: 0xF2C94C))
        case .seerr:
            ServiceMeta(label: "Seerr", shortLabel: "Requests", group: .integrations, credential: .apiKey,
                        hint: "Requests and discovery", symbol: "text.bubble.fill", tint: .init(hex: 0xB08CFF))
        case .bazarr:
            ServiceMeta(label: "Bazarr", shortLabel: "Subtitles", group: .arr, credential: .apiKey,
                        hint: "Subtitle automation", symbol: "captions.bubble.fill", tint: .init(hex: 0x63A4FF))
        case .prowlarr:
            ServiceMeta(label: "Prowlarr", shortLabel: "Indexers", group: .arr, credential: .apiKey,
                        hint: "Indexer management", symbol: "magnifyingglass.circle.fill", tint: .init(hex: 0xF2994A))
        case .jellyfin:
            ServiceMeta(label: "Jellyfin", shortLabel: "Jellyfin", group: .media, credential: .apiKey,
                        hint: "Media server health", symbol: "play.tv.fill", tint: .init(hex: 0x9B8CFF))
        case .audiobookshelf:
            ServiceMeta(label: "Audiobookshelf", shortLabel: "Audiobooks", group: .media, credential: .apiKey,
                        hint: "Audiobook and podcast library", symbol: "headphones", tint: .init(hex: 0xD9A441))
        case .grimmory:
            ServiceMeta(label: "Grimmory", shortLabel: "Books", group: .media, credential: .login,
                        hint: "Ebooks, comics and audiobooks", symbol: "books.vertical.fill", tint: .init(hex: 0xF16422))
        case .beszel:
            ServiceMeta(label: "Beszel", shortLabel: "Servers", group: .monitoring, credential: .login,
                        hint: "Server monitoring", symbol: "waveform.path.ecg", tint: .init(hex: 0x4ED6A8))
        case .uptimeKuma:
            ServiceMeta(label: "Uptime Kuma", shortLabel: "Uptime", group: .monitoring, credential: .none,
                        hint: "Uptime monitoring", symbol: "chart.line.uptrend.xyaxis", tint: .init(hex: 0x6EE7A0))
        case .unknown:
            ServiceMeta(label: "Service", shortLabel: "Service", group: .integrations, credential: .apiKey,
                        hint: "Unrecognized service", symbol: "square.stack.3d.up.fill", tint: HexColor(hex: 0x8A97A5))
        }
    }

    var urlPlaceholder: String {
        switch self {
        case .sonarr: "http://192.168.1.10:8989"
        case .radarr: "http://192.168.1.10:7878"
        case .qbittorrent, .sabnzbd: "http://192.168.1.10:8080"
        case .seerr: "http://192.168.1.10:5055"
        case .bazarr: "http://192.168.1.10:6767"
        case .prowlarr: "http://192.168.1.10:9696"
        case .jellyfin: "http://192.168.1.10:8096"
        case .audiobookshelf: "http://192.168.1.10:13378"
        case .grimmory: "http://192.168.1.10:6060"
        case .beszel: "http://192.168.1.10:8090"
        case .uptimeKuma: "http://192.168.1.10:3001/status/default"
        case .unknown: "http://192.168.1.10:8989"
        }
    }

    var apiKeyHelp: String {
        switch self {
        case .audiobookshelf: "Config → Users → your account → API token"
        case .jellyfin: "Dashboard → API Keys"
        default: "Settings → General → API key"
        }
    }

    var loginLabel: String {
        self == .beszel ? "Email" : "Username"
    }

    var loginPlaceholder: String {
        self == .beszel ? "you@example.com" : "admin"
    }

    var loginHint: String? {
        self == .beszel ? "Use the email and password for your Beszel account." : nil
    }
}

enum ServiceGroup: String, CaseIterable, Hashable, Sendable {
    case media
    case arr
    case downloads
    case integrations
    case monitoring

    var title: String {
        switch self {
        case .media: "Media"
        case .arr: "*arr"
        case .downloads: "Downloads"
        case .integrations: "Integrations"
        case .monitoring: "Monitoring"
        }
    }

    var symbol: String {
        switch self {
        case .media: "play.tv.fill"
        case .arr: "movieclapper.fill"
        case .downloads: "arrow.down.circle.fill"
        case .integrations: "puzzlepiece.extension.fill"
        case .monitoring: "waveform.path.ecg"
        }
    }

    var tint: HexColor {
        switch self {
        case .media: HexColor(hex: 0x93C5FD)
        case .arr: HexColor(hex: 0xFCD34D)
        case .downloads: HexColor(hex: 0x6EE7B7)
        case .integrations: HexColor(hex: 0xC4B5FD)
        case .monitoring: HexColor(hex: 0xFDA4AF)
        }
    }
}

enum CredentialKind: Sendable {
    case apiKey
    case login
    case none
}

struct ServiceMeta: Sendable {
    let label: String
    let shortLabel: String
    let group: ServiceGroup
    let credential: CredentialKind
    let hint: String
    let symbol: String
    let tint: HexColor
}

struct HexColor: Sendable {
    let hex: UInt32
}

enum ServiceStatus: String, Codable, Sendable {
    case ok
    case error
    case unknown

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = ServiceStatus(rawValue: value) ?? .unknown
    }
}

enum MediaKind: String, Codable, Sendable {
    case series
    case movie
    case book
    case audiobook

    var label: String {
        switch self {
        case .series: "TV"
        case .movie: "Movie"
        case .book: "Book"
        case .audiobook: "Audiobook"
        }
    }

    var isArr: Bool {
        self == .series || self == .movie
    }
}

enum SeriesMonitor: String, Codable, CaseIterable, Hashable, Sendable {
    case all
    case future
    case missing
    case existing
    case recent
    case pilot
    case firstSeason
    case lastSeason
    case monitorSpecials
    case unmonitorSpecials
    case none

    var label: String {
        switch self {
        case .all: "All Episodes"
        case .future: "Future Episodes"
        case .missing: "Missing Episodes"
        case .existing: "Existing Episodes"
        case .recent: "Recent Episodes"
        case .pilot: "Pilot Episode"
        case .firstSeason: "First Season Only"
        case .lastSeason: "Last Season Only"
        case .monitorSpecials: "Monitor Specials"
        case .unmonitorSpecials: "Unmonitor Specials"
        case .none: "None"
        }
    }

    var detail: String {
        switch self {
        case .all: "Monitor every available episode and all future episodes."
        case .future: "Monitor episodes that have not aired yet across all seasons."
        case .missing: "Monitor episodes without files or that have not aired yet."
        case .existing: "Monitor episodes that already have files."
        case .recent: "Monitor episodes aired in the last 90 days and future episodes."
        case .pilot: "Only monitor the first episode of the first season."
        case .firstSeason: "Monitor all episodes of the first season only."
        case .lastSeason: "Monitor all episodes of the latest season."
        case .monitorSpecials: "Monitor special episodes without changing other episodes."
        case .unmonitorSpecials: "Unmonitor special episodes without changing other episodes."
        case .none: "Do not monitor any episodes."
        }
    }
}

enum QueueStatus: String, Codable, CaseIterable, Sendable {
    case downloading
    case paused
    case queued
    case checking
    case seeding
    case completed
    case error
    case unknown

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = QueueStatus(rawValue: value) ?? .unknown
    }

    var label: String {
        switch self {
        case .downloading: "Downloading"
        case .paused: "Paused"
        case .queued: "Queued"
        case .checking: "Checking"
        case .seeding: "Seeding"
        case .completed: "Completed"
        case .error: "Error"
        case .unknown: "Unknown"
        }
    }

    var sortOrder: Int {
        switch self {
        case .downloading: 0
        case .checking: 1
        case .queued: 2
        case .seeding: 3
        case .paused: 4
        case .error: 5
        case .completed: 6
        case .unknown: 7
        }
    }
}

enum NotificationCategory: String, Codable, CaseIterable, Sendable {
    case library
    case health
    case test

    var label: String {
        switch self {
        case .library: "Library"
        case .health: "Health"
        case .test: "Test"
        }
    }

    var symbol: String {
        switch self {
        case .library: "books.vertical.fill"
        case .health: "heart.text.square.fill"
        case .test: "flask.fill"
        }
    }
}

enum IntegrationTone: String, Codable, Sendable {
    case ok
    case warn
    case error
    case info

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = IntegrationTone(rawValue: value) ?? .info
    }
}

enum IntegrationActionKind: String, Codable, Sendable {
    case approve
    case decline
}

enum DeploymentEnvironment: String, Codable, Sendable {
    case development
    case production

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer().decode(String.self)
        self = DeploymentEnvironment(rawValue: value) ?? .production
    }
}

// MARK: - Auth and users

struct PublicUser: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let username: String
    let displayName: String
    let role: Role

    var initials: String {
        displayName
            .split(separator: " ")
            .prefix(2)
            .compactMap(\.first)
            .map(String.init)
            .joined()
            .uppercased()
    }
}

struct AuthStatus: Codable, Sendable {
    let user: PublicUser?
    let pushEnabled: Bool
    let deployment: DeploymentEnvironment
}

struct ServiceSummary: Codable, Identifiable, Hashable, Sendable {
    let id: String
    let name: String
    let type: ServiceType
    let baseUrl: String
    let username: String?
    let enabled: Bool
    let webhookUrl: String?
    let createdAt: String?
    let updatedAt: String?

    enum CodingKeys: String, CodingKey {
        case id, name, type, baseUrl, username, enabled, webhookUrl, createdAt, updatedAt
    }
}

struct ServiceHealth: Codable, Sendable {
    let status: ServiceStatus
    let appName: String?
    let version: String?
    let latencyMs: Int?
    let message: String?
    let checkedAt: String

    var displayVersion: String? {
        guard let version, !version.isEmpty else { return nil }
        return version
    }
}

struct ServiceMfaChallenge: Codable, Sendable, Equatable {
    let otpId: String
}

struct ServiceTestResult: Codable, Sendable {
    let ok: Bool
    let appName: String?
    let version: String?
    let latencyMs: Int
    let message: String?
    var mfaRequired: Bool? = nil
    var mfaChallenge: ServiceMfaChallenge? = nil
}

struct ServiceInput: Encodable, Sendable {
    var name: String
    var type: ServiceType
    var baseUrl: String
    var apiKey: String?
    var username: String?
    var password: String?
    var headers: [String: String]?
    var enabled: Bool?
}

struct ServicePatch: Encodable, Sendable {
    var name: String?
    var type: ServiceType?
    var baseUrl: String?
    var apiKey: String?
    var username: String?
    var password: String?
    var headers: [String: String]?
    var enabled: Bool?
    var mfaCode: String? = nil
    var otpId: String? = nil
}

// MARK: - Dashboard

struct OverviewStat: Codable, Identifiable, Sendable {
    let label: String
    let value: String

    var id: String { label }
}

struct LibraryBreakdown: Codable, Sendable {
    let total: Int
    let have: Int
    let missing: Int
}

struct LibraryOverview: Codable, Sendable {
    let total: Int
    let have: Int
    let missing: Int
    let movies: LibraryBreakdown
    let episodes: LibraryBreakdown
}

struct DashboardService: Codable, Identifiable, Sendable {
    let service: ServiceSummary
    let health: ServiceHealth
    let stats: [OverviewStat]
    let error: String?

    var id: String { service.id }
}

struct DashboardData: Codable, Sendable {
    let services: [DashboardService]
    let library: LibraryOverview
    let downloads: [DownloadSummary]
    let upcoming: [CalendarEntry]
    let generatedAt: String
}

// MARK: - Library

struct LibraryStats: Codable, Sendable {
    let total: Int?
    let have: Int?
    let missing: Int?
    let sizeBytes: Int64?
}

struct LibrarySeason: Codable, Identifiable, Sendable {
    let seasonNumber: Int
    let monitored: Bool
    let episodeCount: Int
    let episodeFileCount: Int
    let totalEpisodeCount: Int

    var id: Int { seasonNumber }
}

struct LibraryItem: Codable, Identifiable, Sendable {
    let key: String
    let serviceId: String
    let serviceName: String
    let serviceType: ServiceType
    let upstreamId: Int
    let kind: MediaKind
    let title: String
    let author: String?
    let year: Int?
    let releaseDate: String?
    let overview: String?
    let poster: String?
    let monitored: Bool
    let hasFile: Bool?
    let status: String?
    let quality: String?
    let addedAt: String?
    let genres: [String]?
    let runtime: Int?
    let stats: LibraryStats
    let trackedStats: LibraryStats?

    var id: String { key }

    var tracked: LibraryStats { trackedStats ?? stats }
}

struct LibraryItemDetail: Codable, Sendable {
    let key: String
    let serviceId: String
    let serviceName: String
    let serviceType: ServiceType
    let upstreamId: Int
    let kind: MediaKind
    let title: String
    let author: String?
    let year: Int?
    let releaseDate: String?
    let overview: String?
    let poster: String?
    let monitored: Bool
    let hasFile: Bool?
    let status: String?
    let quality: String?
    let addedAt: String?
    let genres: [String]?
    let runtime: Int?
    let tmdbId: Int?
    let imdbId: String?
    let stats: LibraryStats
    let trackedStats: LibraryStats?
    let seasons: [LibrarySeason]?
    let network: String?
    let studio: String?

    var tracked: LibraryStats { trackedStats ?? stats }

    var letterboxdURL: URL? {
        guard kind == .movie else { return nil }
        if let tmdbId, tmdbId > 0 {
            return URL(string: "https://letterboxd.com/tmdb/\(tmdbId)/")
        }
        guard let imdbId else { return nil }
        let normalized = imdbId.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        guard normalized.range(of: #"^tt\d+$"#, options: .regularExpression) != nil else { return nil }
        return URL(string: "https://letterboxd.com/imdb/\(normalized)/")
    }
}

struct ServiceError: Codable, Identifiable, Sendable {
    let serviceId: String
    let serviceName: String
    let message: String

    var id: String { serviceId }
}

struct LibraryResponse: Codable, Sendable {
    let items: [LibraryItem]
    let total: Int
    let page: Int
    let pageSize: Int
    let errors: [ServiceError]
}

struct LookupResult: Codable, Identifiable, Sendable {
    let lookupId: String
    let title: String
    let year: Int?
    let overview: String?
    let poster: String?
    let kind: MediaKind
    let alreadyAdded: Bool
    let network: String?
    let runtime: Int?

    var id: String { lookupId }
}

struct RootFolder: Codable, Identifiable, Sendable {
    let path: String
    let freeSpace: Int64?

    var id: String { path }
}

struct ProfileOption: Codable, Identifiable, Sendable {
    let id: Int
    let name: String
}

struct AddOptions: Codable, Sendable {
    let rootFolders: [RootFolder]
    let qualityProfiles: [ProfileOption]
    let languageProfiles: [ProfileOption]?
}

struct AddMediaBody: Encodable, Sendable {
    let lookupId: String
    let qualityProfileId: Int
    let rootFolderPath: String
    let monitored: Bool
    let search: Bool
    let seasonNumbers: [Int]?
    let monitor: SeriesMonitor?
}

struct Release: Codable, Identifiable, Sendable {
    let guid: String
    let indexerId: Int
    let indexer: String
    let title: String
    let size: Int64?
    let quality: String?
    let protocolName: String?
    let age: Int?
    let seeders: Int?
    let leechers: Int?
    let rejected: Bool
    let rejections: [String]

    var id: String { "\(indexerId)-\(guid)" }

    enum CodingKeys: String, CodingKey {
        case guid, indexerId, indexer, title, size, quality, protocolName = "protocol", age, seeders, leechers, rejected, rejections
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        guid = try container.decode(String.self, forKey: .guid)
        indexerId = try container.decode(Int.self, forKey: .indexerId)
        indexer = try container.decodeIfPresent(String.self, forKey: .indexer) ?? ""
        title = try container.decode(String.self, forKey: .title)
        size = try container.decodeIfPresent(Int64.self, forKey: .size)
        quality = try container.decodeIfPresent(String.self, forKey: .quality)
        protocolName = try container.decodeIfPresent(String.self, forKey: .protocolName)
        age = try container.decodeIfPresent(Int.self, forKey: .age)
        seeders = try container.decodeIfPresent(Int.self, forKey: .seeders)
        leechers = try container.decodeIfPresent(Int.self, forKey: .leechers)
        rejected = try container.decodeIfPresent(Bool.self, forKey: .rejected) ?? false
        rejections = try container.decodeIfPresent([String].self, forKey: .rejections) ?? []
    }
}

struct GrabBody: Encodable, Sendable {
    let guid: String
    let indexerId: Int
}

struct MonitorBody: Encodable, Sendable {
    let monitored: Bool
    let seasonNumber: Int?
}

struct LibrarySearchBody: Encodable, Sendable {
    let seasonNumber: Int?
}

struct ActionOutcome: Codable, Sendable {
    let message: String
}

// MARK: - Calendar

struct CalendarEntry: Codable, Identifiable, Sendable {
    let key: String
    let serviceId: String
    let serviceName: String
    let serviceType: ServiceType
    let kind: MediaKind
    let upstreamId: Int
    let title: String
    let subtitle: String?
    let date: String
    let dateKind: String?
    let releaseDate: String?
    let hasFile: Bool
    let monitored: Bool
    let poster: String?
    let overview: String?
    let seasonNumber: Int?
    let episodeNumber: Int?

    var id: String { key }
}

struct CalendarResponse: Codable, Sendable {
    let entries: [CalendarEntry]
    let errors: [ServiceError]
}

// MARK: - Downloads

struct DownloadSummary: Codable, Identifiable, Sendable {
    let serviceId: String
    let serviceName: String
    let serviceType: ServiceType
    let downloadBps: Double
    let uploadBps: Double
    let active: Int
    let paused: Int
    let queued: Int
    let statusCounts: [String: Int]
    let freeBytes: Int64?
    let stats: [OverviewStat]

    var id: String { serviceId }

    func count(for status: QueueStatus) -> Int {
        statusCounts[status.rawValue] ?? 0
    }
}

struct QueueItem: Codable, Identifiable, Sendable {
    let key: String
    let serviceId: String
    let serviceName: String
    let serviceType: ServiceType
    let upstreamId: String
    let name: String
    let status: QueueStatus
    let progress: Double
    let sizeBytes: Int64?
    let speedBps: Double?
    let etaSeconds: Int?
    let category: String?
    let detail: String?

    var id: String { key }
}

struct DownloadsData: Codable, Sendable {
    let clients: [DownloadSummary]
    let items: [QueueItem]
    let errors: [ServiceError]
    let generatedAt: String
}

struct DownloadActionBody: Encodable, Sendable {
    let action: String
    let hashes: [String]?
    let all: Bool?
    let deleteFiles: Bool?
}

// MARK: - Integrations

struct IntegrationItemAction: Codable, Sendable {
    let label: String
    let action: IntegrationActionKind
}

enum IntegrationSectionVariant: String, Codable, Sendable {
    case list
    case alerts
    case requests
    case cards
    case progress
}

struct IntegrationItem: Codable, Identifiable, Sendable {
    let id: String?
    let title: String
    let subtitle: String?
    let meta: String?
    let status: String?
    let progress: Double?
    let tone: IntegrationTone?
    let actions: [IntegrationItemAction]?

    init(
        id: String? = nil,
        title: String,
        subtitle: String? = nil,
        meta: String? = nil,
        status: String? = nil,
        progress: Double? = nil,
        tone: IntegrationTone? = nil,
        actions: [IntegrationItemAction]? = nil
    ) {
        self.id = id
        self.title = title
        self.subtitle = subtitle
        self.meta = meta
        self.status = status
        self.progress = progress
        self.tone = tone
        self.actions = actions
    }

    var stableID: String { id ?? "\(title)-\(subtitle ?? "")" }
    var identity: String { "\(title)-\(subtitle ?? "")-\(id ?? "")" }
}

struct IntegrationSection: Codable, Identifiable, Sendable {
    let title: String
    let empty: String?
    let items: [IntegrationItem]
    let total: Int?
    let variant: IntegrationSectionVariant?

    init(
        title: String,
        empty: String? = nil,
        items: [IntegrationItem],
        total: Int? = nil,
        variant: IntegrationSectionVariant? = nil
    ) {
        self.title = title
        self.empty = empty
        self.items = items
        self.total = total
        self.variant = variant
    }

    var id: String { title }
}

struct IntegrationData: Codable, Sendable {
    let service: ServiceSummary
    let health: ServiceHealth
    let metrics: [OverviewStat]
    let sections: [IntegrationSection]
    let details: [String]?
    let stale: Bool?
    let generatedAt: String

    init(
        service: ServiceSummary,
        health: ServiceHealth,
        metrics: [OverviewStat],
        sections: [IntegrationSection],
        details: [String]? = nil,
        stale: Bool? = nil,
        generatedAt: String
    ) {
        self.service = service
        self.health = health
        self.metrics = metrics
        self.sections = sections
        self.details = details
        self.stale = stale
        self.generatedAt = generatedAt
    }
}

struct IntegrationRequestBody: Encodable, Sendable {
    let message: String
    let contact: String?
}

struct IntegrationRequestResponse: Codable, Sendable {
    let ok: Bool
    let id: String
}

// MARK: - Notifications

struct NotificationItem: Codable, Identifiable, Sendable {
    let id: String
    let serviceId: String?
    let serviceName: String?
    let eventType: String
    let category: NotificationCategory
    let title: String
    let body: String
    let url: String
    let readAt: String?
    let createdAt: String

    var isUnread: Bool { readAt == nil }

    var displaySymbol: String {
        let type = "\(eventType) \(title)".lowercased()
        switch category {
        case .library:
            if type.contains("upgrad") { return "arrow.up.circle.fill" }
            if type.contains("delete") || type.contains("remove") { return "trash.fill" }
            if type.contains("add") || type.contains("download") || type.contains("import") {
                return "plus.circle.fill"
            }
            return category.symbol
        case .health:
            if type.contains("restor") || type.contains("recover") { return "checkmark.circle.fill" }
            return "exclamationmark.triangle.fill"
        case .test:
            return category.symbol
        }
    }
}

struct NotificationPreference: Codable, Identifiable, Sendable {
    let category: NotificationCategory
    let inApp: Bool
    let push: Bool

    var id: String { category.rawValue }
}

struct NotificationsData: Codable, Sendable {
    let items: [NotificationItem]
    let unread: Int
    let preferences: [NotificationPreference]
}

struct NotificationPreferencesBody: Encodable, Sendable {
    let preferences: [NotificationPreference]
}

struct ReadResponse: Codable, Sendable {
    let ok: Bool
    let unread: Int
    let updated: Int?
}

// MARK: - Household

struct UserWithGrants: Codable, Identifiable, Sendable {
    let user: PublicUser
    let serviceIds: [String]

    var id: String { user.id }
}

struct CreateUserBody: Encodable, Sendable {
    let username: String
    let displayName: String
    let password: String
}

struct GrantsBody: Encodable, Sendable {
    let serviceIds: [String]
}

struct PasswordBody: Encodable, Sendable {
    let currentPassword: String
    let newPassword: String
}

struct ResetPasswordBody: Encodable, Sendable {
    let newPassword: String
}

struct LoginBody: Encodable, Sendable {
    let username: String
    let password: String
}

struct RegisterBody: Encodable, Sendable {
    let username: String
    let displayName: String
    let password: String
}

struct AuthUserResponse: Codable, Sendable {
    let user: PublicUser
}

// MARK: - Gateway

struct GatewayHealth: Codable, Sendable {
    let ok: Bool
    let name: String
    let version: String
    let time: String
}

struct APIErrorPayload: Codable, Sendable {
    let error: APIErrorDetail
}

struct APIErrorDetail: Codable, Sendable {
    let code: String
    let message: String
}

// MARK: - Samples
//
// Sample data powers SwiftUI previews and the debug-only screen gallery. It is
// deliberately compiled into the app so previews do not need a live gateway.
enum SampleData {
    static let user = PublicUser(id: "user-1", username: "owner", displayName: "Giray Coşkun", role: .owner)

    static let sonarr = ServiceSummary(
        id: "svc-sonarr", name: "Sonarr", type: .sonarr, baseUrl: "https://sonarr.lan",
        username: nil, enabled: true, webhookUrl: "https://hub.example.com/api/hooks/svc-sonarr/token",
        createdAt: nil, updatedAt: nil
    )

    static let radarr = ServiceSummary(
        id: "svc-radarr", name: "Radarr", type: .radarr, baseUrl: "https://radarr.lan",
        username: nil, enabled: true, webhookUrl: "https://hub.example.com/api/hooks/svc-radarr/token",
        createdAt: nil, updatedAt: nil
    )

    static let qbit = ServiceSummary(
        id: "svc-qbit", name: "qBittorrent", type: .qbittorrent, baseUrl: "https://qbit.lan",
        username: "admin", enabled: true, webhookUrl: nil, createdAt: nil, updatedAt: nil
    )

    static let health = ServiceHealth(
        status: .ok, appName: "Sonarr", version: "4.0.9", latencyMs: 42,
        message: nil, checkedAt: ISO8601DateFormatter().string(from: Date())
    )

    static let libraryItem = LibraryItem(
        key: "svc-sonarr:12", serviceId: "svc-sonarr", serviceName: "Sonarr", serviceType: .sonarr,
        upstreamId: 12, kind: .series, title: "Severance", author: nil, year: 2022, releaseDate: "2022-02-18",
        overview: "Mark leads a team of office workers whose memories have been surgically divided.",
        poster: nil, monitored: true, hasFile: true, status: "continuing", quality: "WEB-DL 2160p",
        addedAt: "2026-01-04T12:00:00Z", genres: ["Drama", "Mystery"], runtime: 50,
        stats: LibraryStats(total: 20, have: 18, missing: 2, sizeBytes: 84_000_000_000),
        trackedStats: LibraryStats(total: 20, have: 18, missing: 2, sizeBytes: 84_000_000_000)
    )

    static let movie = LibraryItem(
        key: "svc-radarr:98", serviceId: "svc-radarr", serviceName: "Radarr", serviceType: .radarr,
        upstreamId: 98, kind: .movie, title: "Dune: Part Two", author: nil, year: 2024, releaseDate: "2024-02-27",
        overview: "Paul Atreides unites with the Fremen while on a warpath of revenge.",
        poster: nil, monitored: true, hasFile: true, status: "released", quality: "Bluray-2160p",
        addedAt: "2026-02-18T12:00:00Z", genres: ["Science Fiction", "Adventure"], runtime: 167,
        stats: LibraryStats(total: 1, have: 1, missing: 0, sizeBytes: 72_000_000_000),
        trackedStats: LibraryStats(total: 1, have: 1, missing: 0, sizeBytes: 72_000_000_000)
    )

    static let dashboard = DashboardData(
        services: [
            DashboardService(service: sonarr, health: health, stats: [
                OverviewStat(label: "Series", value: "38"),
                OverviewStat(label: "Episodes", value: "1,284")
            ], error: nil),
            DashboardService(service: radarr, health: health, stats: [
                OverviewStat(label: "Movies", value: "412"),
                OverviewStat(label: "On disk", value: "398")
            ], error: nil),
            DashboardService(service: qbit, health: health, stats: [
                OverviewStat(label: "Active", value: "4"),
                OverviewStat(label: "Down", value: "42.6 MB/s")
            ], error: nil)
        ],
        library: LibraryOverview(
            total: 1_696, have: 1_654, missing: 42,
            movies: LibraryBreakdown(total: 412, have: 398, missing: 14),
            episodes: LibraryBreakdown(total: 1_284, have: 1_256, missing: 28)
        ),
        downloads: [
            DownloadSummary(
                serviceId: "svc-qbit", serviceName: "qBittorrent", serviceType: .qbittorrent,
                downloadBps: 42_600_000, uploadBps: 3_400_000, active: 4, paused: 1, queued: 2,
                statusCounts: ["downloading": 4, "seeding": 28, "paused": 1, "queued": 2],
                freeBytes: 1_420_000_000_000,
                stats: [OverviewStat(label: "Down", value: "42.6 MB/s")]
            )
        ],
        upcoming: [
            CalendarEntry(
                key: "ep-1", serviceId: "svc-sonarr", serviceName: "Sonarr", serviceType: .sonarr,
                kind: .series, upstreamId: 12, title: "Severance", subtitle: "S2E7",
                date: ISO8601DateFormatter().string(from: Date().addingTimeInterval(86_400)),
                dateKind: nil,
                releaseDate: nil,
                hasFile: false, monitored: true, poster: nil, overview: nil, seasonNumber: 2, episodeNumber: 7
            ),
            CalendarEntry(
                key: "mv-1", serviceId: "svc-radarr", serviceName: "Radarr", serviceType: .radarr,
                kind: .movie, upstreamId: 98, title: "Dune: Part Two", subtitle: nil,
                date: ISO8601DateFormatter().string(from: Date().addingTimeInterval(172_800)),
                dateKind: "digital",
                releaseDate: nil,
                hasFile: false, monitored: true, poster: nil, overview: nil, seasonNumber: nil, episodeNumber: nil
            )
        ],
        generatedAt: ISO8601DateFormatter().string(from: Date())
    )

    static let queue = QueueItem(
        key: "qbit:abc", serviceId: "svc-qbit", serviceName: "qBittorrent", serviceType: .qbittorrent,
        upstreamId: "abc", name: "Severance.S02E07.2160p.WEB-DL", status: .downloading,
        progress: 0.62, sizeBytes: 18_400_000_000, speedBps: 32_400_000, etaSeconds: 340,
        category: "tv", detail: "62% · 18.4 GB"
    )

    static let notifications = NotificationsData(
        items: [
            NotificationItem(
                id: "n1", serviceId: "svc-sonarr", serviceName: "Sonarr", eventType: "Download",
                category: .library, title: "Sonarr: Download",
                body: "Severance · S2E7", url: "/library?service=svc-sonarr",
                readAt: nil, createdAt: ISO8601DateFormatter().string(from: Date())
            ),
            NotificationItem(
                id: "n2", serviceId: "svc-radarr", serviceName: "Radarr", eventType: "Health",
                category: .health, title: "Radarr: health issue",
                body: "Indexer unavailable", url: "/settings/services/svc-radarr",
                readAt: nil, createdAt: ISO8601DateFormatter().string(from: Date().addingTimeInterval(-3_600))
            )
        ],
        unread: 2,
        preferences: NotificationCategory.allCases.map {
            NotificationPreference(category: $0, inApp: true, push: $0 != .test)
        }
    )

    static let integration = IntegrationData(
        service: ServiceSummary(
            id: "svc-seerr", name: "Seerr", type: .seerr, baseUrl: "https://seerr.lan",
            username: nil, enabled: true, webhookUrl: nil, createdAt: nil, updatedAt: nil
        ),
        health: health,
        metrics: [
            OverviewStat(label: "Pending", value: "3"),
            OverviewStat(label: "Approved", value: "18"),
            OverviewStat(label: "Users", value: "6")
        ],
        sections: [
            IntegrationSection(
                title: "Pending requests",
                empty: "No pending requests.",
                items: [
                    IntegrationItem(
                        id: "41", title: "The Bear", subtitle: "Season 4 · requested by Alex",
                        meta: "2h ago", tone: .warn,
                        actions: [
                            IntegrationItemAction(label: "Approve", action: .approve),
                            IntegrationItemAction(label: "Decline", action: .decline)
                        ]
                    )
                ]
            )
        ],
        generatedAt: ISO8601DateFormatter().string(from: Date())
    )
}

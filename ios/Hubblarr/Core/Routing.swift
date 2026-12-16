import Foundation

enum AppTab: String, Hashable, CaseIterable, Sendable {
    case home
    case library
    case calendar
    case downloads
    case more

    var label: String {
        switch self {
        case .home: "Home"
        case .library: "Library"
        case .calendar: "Calendar"
        case .downloads: "Downloads"
        case .more: "More"
        }
    }

    var symbol: String {
        switch self {
        case .home: "house.fill"
        case .library: "books.vertical.fill"
        case .calendar: "calendar"
        case .downloads: "arrow.down.circle.fill"
        case .more: "ellipsis.circle.fill"
        }
    }
}

enum AppRoute: Hashable, Sendable {
    case media(serviceId: String, itemId: Int)
    case integration(serviceId: String)
    case missing
    case inbox
    case notificationSettings
    case serviceEditor(id: String?)
    case members
    case account
    case about
    case integrationRequest
}

enum AppLink: Equatable, Sendable {
    case home
    case library(serviceId: String?)
    case media(serviceId: String, itemId: Int)
    case missing
    case calendar
    case downloads
    case inbox
    case integration(serviceId: String)
    case settings
    case serviceEditor(id: String?)
    case members
    case notificationSettings
    case account
    case about
}

enum DeepLinkParser {
    /// Parses gateway paths (`/library/service/12`) and the app's own
    /// `hubblarr://` links. Both forms are used by webhook notifications.
    static func parse(_ url: URL) -> AppLink? {
        guard let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            return nil
        }
        var segments: [String] = []
        if components.scheme?.lowercased() == "hubblarr" {
            if let host = components.host, host.lowercased() != "open" {
                segments.append(host)
            }
            segments.append(contentsOf: components.path.split(separator: "/").map(String.init))
        } else {
            segments = components.path.split(separator: "/").map(String.init)
        }

        var query: [String: String] = [:]
        for item in components.queryItems ?? [] {
            if let value = item.value { query[item.name] = value }
        }

        guard let first = segments.first?.lowercased() else { return .home }

        switch first {
        case "library":
            if segments.count >= 3, let itemId = Int(segments[2]) {
                return .media(serviceId: segments[1], itemId: itemId)
            }
            return .library(serviceId: query["service"].flatMap { $0.isEmpty ? nil : $0 })
        case "missing":
            return .missing
        case "calendar":
            return .calendar
        case "downloads":
            return .downloads
        case "notifications":
            return .inbox
        case "integration":
            if segments.count >= 2 { return .integration(serviceId: segments[1]) }
            return .home
        case "settings":
            guard segments.count >= 2 else { return .settings }
            switch segments[1].lowercased() {
            case "notifications":
                return .notificationSettings
            case "members":
                return .members
            case "account":
                return .account
            case "about":
                return .about
            case "services":
                if segments.count >= 3, segments[2].lowercased() != "new" {
                    return .serviceEditor(id: segments[2])
                }
                return .serviceEditor(id: nil)
            default:
                return .settings
            }
        default:
            return nil
        }
    }

    static func url(for route: AppRoute) -> URL? {
        switch route {
        case .media(let serviceId, let itemId):
            URL(string: "hubblarr://library/\(serviceId)/\(itemId)")
        case .integration(let serviceId):
            URL(string: "hubblarr://integration/\(serviceId)")
        case .missing:
            URL(string: "hubblarr://missing")
        case .inbox:
            URL(string: "hubblarr://notifications")
        case .notificationSettings:
            URL(string: "hubblarr://settings/notifications")
        case .serviceEditor(let id):
            if let id { URL(string: "hubblarr://settings/services/\(id)") }
            else { URL(string: "hubblarr://settings/services/new") }
        case .members:
            URL(string: "hubblarr://settings/members")
        case .account:
            URL(string: "hubblarr://settings/account")
        case .about:
            URL(string: "hubblarr://settings/about")
        case .integrationRequest:
            URL(string: "hubblarr://integration-request")
        }
    }
}

import Foundation

enum Format {
    static func bytes(_ value: Int64?) -> String {
        guard let value else { return "—" }
        let formatter = ByteCountFormatter()
        formatter.countStyle = .file
        formatter.allowedUnits = [.useGB, .useMB, .useKB, .useBytes]
        formatter.includesUnit = true
        formatter.isAdaptive = true
        return formatter.string(fromByteCount: value)
    }

    static func bytes(_ value: Double?) -> String {
        guard let value else { return "—" }
        return bytes(Int64(value))
    }

    static func bps(_ value: Double?) -> String {
        guard let value, value > 0 else { return "0 B/s" }
        return "\(bytes(Int64(value)))/s"
    }

    static func eta(_ seconds: Int?) -> String {
        guard let seconds, seconds > 0 else { return "—" }
        if seconds < 60 { return "\(seconds)s" }
        if seconds < 3_600 {
            let minutes = seconds / 60
            let rest = seconds % 60
            return rest == 0 ? "\(minutes)m" : "\(minutes)m \(rest)s"
        }
        let hours = seconds / 3_600
        let minutes = (seconds % 3_600) / 60
        return String(format: "%ldh %02ldm", hours, minutes)
    }

    static func percent(_ value: Double) -> String {
        "\(Int((value * 100).rounded()))%"
    }

    static func parseDate(_ value: String?) -> Date? {
        guard let value, !value.isEmpty else { return nil }
        // Calendar entry dates are sometimes date-only. Parse those in the
        // user's calendar instead of UTC so the day never shifts west of UTC.
        if value.count == 10 {
            let parts = value.split(separator: "-").compactMap { Int($0) }
            if parts.count == 3 {
                var components = DateComponents()
                components.calendar = Calendar.current
                components.timeZone = Calendar.current.timeZone
                components.year = parts[0]
                components.month = parts[1]
                components.day = parts[2]
                if let date = components.date { return date }
            }
        }
        if let date = try? Date(value, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)) {
            return date
        }
        if let date = try? Date(value, strategy: Date.ISO8601FormatStyle()) {
            return date
        }
        if let date = try? Date(value, strategy: .iso8601.year().month().day()) {
            return date
        }
        return nil
    }

    static func date(
        _ value: String?,
        dateStyle: Date.FormatStyle.DateStyle = .abbreviated,
        timeStyle: Date.FormatStyle.TimeStyle = .omitted
    ) -> String {
        guard let date = parseDate(value) else { return "—" }
        return date.formatted(Date.FormatStyle(date: dateStyle, time: timeStyle))
    }

    static func relative(_ value: String?) -> String {
        guard let date = parseDate(value) else { return "—" }
        let seconds = Date().timeIntervalSince(date)
        if abs(seconds) < 60 { return "just now" }
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter.localizedString(for: date, relativeTo: Date())
    }

    static func monthShort(_ value: String?) -> String {
        guard let date = parseDate(value) else { return "—" }
        return date.formatted(.dateTime.month(.abbreviated)).uppercased()
    }

    static func dayNumber(_ value: String?) -> String {
        guard let date = parseDate(value) else { return "—" }
        return date.formatted(.dateTime.day())
    }

    static func shortDate(_ value: String?) -> String {
        guard let date = parseDate(value) else { return "—" }
        return date.formatted(.dateTime.month(.abbreviated).day())
    }

    static func time(_ value: String?) -> String {
        guard let value, value.contains("T"), let date = parseDate(value) else { return "" }
        return date.formatted(date: .omitted, time: .shortened)
    }

    static func shortDate(_ value: String?) -> String? {
        guard let date = parseDate(value) else { return nil }
        return date.formatted(.dateTime.month(.abbreviated).day())
    }

    static func releaseStamp(_ value: String?, kind: String?) -> String? {
        guard let short = shortDate(value) else { return nil }
        switch kind {
        case "digital": return "Digital · \(short)"
        case "physical": return "Physical · \(short)"
        case "cinemas": return "Cinemas · \(short)"
        default: return short
        }
    }

    static func calendarStamp(_ value: String?, kind: String?) -> String? {
        if let kind { return releaseStamp(value, kind: kind) }
        let clock = time(value)
        if !clock.isEmpty { return clock }
        return releaseStamp(value, kind: nil)
    }

    static func dayLabel(_ value: String?) -> String {
        guard let date = parseDate(value) else { return "Unknown date" }
        let calendar = Calendar.current
        if calendar.isDateInToday(date) { return "Today" }
        if calendar.isDateInTomorrow(date) { return "Tomorrow" }
        if calendar.isDateInYesterday(date) { return "Yesterday" }
        return date.formatted(.dateTime.weekday(.wide).month(.abbreviated).day())
    }

    static func dayKey(_ value: String?) -> String {
        guard let date = parseDate(value) else { return "unknown" }
        let components = Calendar.current.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", components.year ?? 0, components.month ?? 0, components.day ?? 0)
    }

    static func seasonEpisode(_ season: Int?, _ episode: Int?) -> String? {
        guard let season else { return nil }
        guard let episode else { return "Season \(season)" }
        return "S\(season)E\(episode)"
    }

    static func greeting(now: Date = Date()) -> String {
        let hour = Calendar.current.component(.hour, from: now)
        switch hour {
        case 5..<12: return "Good morning"
        case 12..<18: return "Good afternoon"
        default: return "Good evening"
        }
    }

    static func epoch(_ value: String?) -> Date {
        parseDate(value) ?? .distantPast
    }

    static func isUnreleased(_ value: String?, hasFile: Bool, now: Date = Date()) -> Bool {
        guard !hasFile, let parsed = parseDate(value) else { return false }
        if let value, value.count == 10 {
            return parsed >= Calendar.current.startOfDay(for: now)
        }
        return parsed > now
    }
}

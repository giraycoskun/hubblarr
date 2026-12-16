import SwiftUI

struct CalendarView: View {
    private enum RangeOption: String, CaseIterable {
        case around
        case next30
        case recent30

        var label: String {
            switch self {
            case .around: "Recent & upcoming"
            case .next30: "Next 30 days"
            case .recent30: "Last 30 days"
            }
        }

        var bounds: (from: Date?, to: Date?) {
            let now = Date()
            let calendar = Calendar.current
            switch self {
            case .around:
                return (nil, nil)
            case .next30:
                return (calendar.startOfDay(for: now), calendar.date(byAdding: .day, value: 30, to: now))
            case .recent30:
                return (calendar.date(byAdding: .day, value: -30, to: now), now)
            }
        }
    }

    @Environment(AppState.self) private var app

    @State private var entries: [CalendarEntry] = []
    @State private var serviceErrors: [ServiceError] = []
    @State private var filter: MediaFilter = .all
    @State private var range: RangeOption = .around
    @State private var loading = true
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                PageHeader(eyebrow: "Recent & upcoming", title: "Calendar", subtitle: "Air dates and digital releases from your library services") {
                    Menu {
                        ForEach(RangeOption.allCases, id: \.self) { option in
                            Button {
                                range = option
                            } label: {
                                if option == range {
                                    Label(option.label, systemImage: "checkmark")
                                } else {
                                    Text(option.label)
                                }
                            }
                        }
                    } label: {
                        Image(systemName: "calendar.badge.clock")
                    }
                    .buttonStyle(IconButtonStyle())
                    .accessibilityLabel("Choose calendar range")
                }

                if app.isOffline { OfflineBanner() }

                HStack(spacing: 8) {
                    ForEach(MediaFilter.allCases, id: \.self) { option in
                        FilterChip(title: option.label, selected: filter == option) {
                            filter = option
                        }
                    }
                    Spacer()
                    Text(range.label)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .lineLimit(1)
                }

                if let error {
                    ErrorBanner(message: error) { Task { await load() } }
                }
                ForEach(serviceErrors) { item in
                    ErrorBanner(message: "\(item.serviceName): \(item.message)")
                }

                if loading && entries.isEmpty {
                    LoadingCard(height: 100)
                    LoadingCard(height: 140)
                } else if groups.isEmpty {
                    EmptyStateView(
                        symbol: "calendar.badge.exclamationmark",
                        title: "Nothing scheduled",
                        message: "Once Sonarr or Radarr has monitored releases, upcoming titles appear here."
                    )
                    .card()
                } else {
                    ForEach(groups, id: \.key) { group in
                        VStack(alignment: .leading, spacing: 9) {
                            HStack(alignment: .firstTextBaseline) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(Format.dayLabel(group.entries.first?.date))
                                        .font(.headline)
                                        .foregroundStyle(AppTheme.text)
                                    if let subtitle = daySubtitle(group.entries.first?.date) {
                                        Text(subtitle)
                                            .font(.caption2)
                                            .foregroundStyle(AppTheme.textFaint)
                                    }
                                }
                                Spacer()
                                Text("\(group.entries.count)")
                                    .font(.caption2.weight(.bold))
                                    .foregroundStyle(AppTheme.accent)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(AppTheme.accent.opacity(0.1), in: Capsule())
                            }
                            VStack(spacing: 0) {
                                ForEach(Array(group.entries.enumerated()), id: \.element.id) { index, entry in
                                    NavigationLink(value: AppRoute.media(serviceId: entry.serviceId, itemId: entry.upstreamId)) {
                                        CalendarRow(entry: entry)
                                    }
                                    .buttonStyle(.plain)
                                    if index < group.entries.count - 1 {
                                        GlassDivider().padding(.leading, 64)
                                    }
                                }
                            }
                            .card(padding: 0)
                        }
                    }
                }
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 26)
        }
        .scrollIndicators(.hidden)
        .refreshable { await load() }
        .toolbar(.hidden, for: .navigationBar)
        .task(id: "\(filter.rawValue)|\(range.rawValue)|\(app.libraryRevision)") { await load() }
    }

    private func daySubtitle(_ date: String?) -> String? {
        let label = Format.dayLabel(date)
        guard ["Today", "Tomorrow", "Yesterday"].contains(label) else { return nil }
        return Format.date(date, dateStyle: .long)
    }

    private var filtered: [CalendarEntry] {
        entries.filter { filter == .all || $0.kind == (filter == .series ? .series : .movie) }
    }

    private var groups: [(key: String, entries: [CalendarEntry])] {
        let dictionary = Dictionary(grouping: filtered) { Format.dayKey($0.date) }
        return dictionary
            .map { (key: $0.key, entries: $0.value.sorted { Format.epoch($0.date) < Format.epoch($1.date) }) }
            .sorted { $0.key < $1.key }
    }

    private func load() async {
        loading = true
        error = nil
        let bounds = range.bounds
        do {
            let response = try await app.client.calendar(
                from: bounds.from.map { ISO8601DateFormatter().string(from: $0) },
                to: bounds.to.map { ISO8601DateFormatter().string(from: $0) }
            )
            guard !Task.isCancelled else { return }
            entries = response.entries
            serviceErrors = response.errors
        } catch {
            if !isCancelled(error) {
                self.error = error.userMessage
                app.handleAPIError(error)
            }
        }
        loading = false
    }
}

private struct CalendarRow: View {
    let entry: CalendarEntry

    var body: some View {
        HStack(spacing: 11) {
            RemoteImage(path: entry.poster, title: entry.title)
                .frame(width: 42, height: 60)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

            VStack(alignment: .leading, spacing: 3) {
                Text(entry.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(2)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                    .lineLimit(1)
            }
            Spacer(minLength: 4)
            VStack(alignment: .trailing, spacing: 4) {
                Badge(text: badgeText, tone: badgeTone)
                if let stamp = releaseStamp {
                    Text(stamp)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                }
            }
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 9)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }

    private var subtitle: String {
        let episode = Format.seasonEpisode(entry.seasonNumber, entry.episodeNumber)
        return [episode ?? entry.subtitle, entry.serviceName].compactMap { $0 }.joined(separator: " · ")
    }

    private var releaseStamp: String? {
        let time = Format.time(entry.date)
        if !time.isEmpty { return time }
        return Format.releaseStamp(entry.date, kind: entry.dateKind)
    }

    private var isUnreleased: Bool {
        Format.isUnreleased(entry.date, hasFile: entry.hasFile)
    }

    private var badgeText: String {
        if entry.hasFile { return "On disk" }
        return isUnreleased ? "Unreleased" : "Missing"
    }

    private var badgeTone: BadgeTone {
        if entry.hasFile { return .muted }
        return isUnreleased ? .accent : .warning
    }
}

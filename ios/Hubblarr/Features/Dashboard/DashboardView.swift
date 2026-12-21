import SwiftUI

struct DashboardView: View {
    @Environment(AppState.self) private var app
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var data: DashboardData?
    @State private var error: String?
    @State private var loading = true

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                header

                if app.isOffline {
                    OfflineBanner()
                }
                if let error {
                    ErrorBanner(message: error, retry: { Task { await load(silent: false) } })
                }

                if data == nil && loading {
                    LoadingCard(height: 242)
                    HStack(spacing: 12) {
                        LoadingCard(height: 154)
                        LoadingCard(height: 154)
                    }
                } else if let data {
                    content(data)
                } else {
                    EmptyStateView(
                        symbol: "server.rack",
                        title: "Connect your first service",
                        message: "Add Sonarr, Radarr, qBittorrent or SABnzbd with the details you already use. The gateway keeps the credentials.",
                        actionTitle: "Add a service",
                        action: { app.open(.serviceEditor(id: nil)) }
                    )
                    .card()
                }
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 28)
        }
        .scrollIndicators(.hidden)
        .refreshable { await load(silent: false) }
        .toolbar(.hidden, for: .navigationBar)
        .task {
            await load(silent: false)
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(30))
                guard !Task.isCancelled else { break }
                if app.selectedTab == .home { await load(silent: true) }
            }
        }
    }

    private var header: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text("\(Format.greeting()), \(app.user?.displayName.split(separator: " ").first.map(String.init) ?? "there")")
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.accent)
                    .lineLimit(1)
                Text("Your stack")
                    .font(.system(.largeTitle, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.text)
                Text(Date().formatted(.dateTime.weekday(.wide).month(.wide).day()))
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.textMuted)
            }
            Spacer()
            HStack(spacing: 9) {
                if app.deployment == .development {
                    Badge(text: "DEV", tone: .warning)
                }
                Button {
                    app.open(.inbox)
                } label: {
                    ZStack(alignment: .topTrailing) {
                        Image(systemName: "bell.fill")
                        if app.unreadCount > 0 {
                            Text(app.unreadCount > 99 ? "99+" : "\(app.unreadCount)")
                                .font(.system(size: 9, weight: .bold))
                                .foregroundStyle(Color(hex: 0x06201B))
                                .padding(.horizontal, 4)
                                .frame(minWidth: 16, minHeight: 16)
                                .background(AppTheme.accent, in: Capsule())
                                .offset(x: 7, y: -7)
                        }
                    }
                }
                .buttonStyle(IconButtonStyle())
                .accessibilityLabel(app.unreadCount > 0 ? "Notifications, \(app.unreadCount) unread" : "Notifications")
            }
        }
        .padding(.top, 12)
    }

    @ViewBuilder
    private func content(_ data: DashboardData) -> some View {
        hero(data)

        let groups = ServiceGroup.allCases.filter { group in
            data.services.contains { $0.service.type.meta.group == group }
        }
        ForEach(groups, id: \.rawValue) { group in
            let services = data.services
                .filter { $0.service.type.meta.group == group }
                .sorted { lhs, rhs in
                    if (lhs.health.status == .ok) != (rhs.health.status == .ok) {
                        return lhs.health.status != .ok
                    }
                    return lhs.service.name.localizedCaseInsensitiveCompare(rhs.service.name) == .orderedAscending
                }
            HStack(spacing: 8) {
                ServiceGroupIcon(group: group, size: 24)
                Text(group.title)
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                Text("\(services.count)")
                    .font(.caption2.weight(.bold))
                    .foregroundStyle(AppTheme.textMuted)
                    .padding(.horizontal, 7)
                    .padding(.vertical, 3)
                    .background(AppTheme.backgroundLift, in: Capsule())
                Spacer()
                Button("Manage") { app.open(.settings) }
                    .buttonStyle(GhostButtonStyle())
            }
            .padding(.top, 8)
            LazyVGrid(
                columns: [GridItem(.adaptive(minimum: dynamicTypeSize.isAccessibilitySize ? 280 : 158), spacing: 12)],
                spacing: 12
            ) {
                ForEach(services) { entry in
                    ServiceTile(entry: entry) {
                        open(entry.service)
                    }
                }
            }
        }

        SectionHeader("Coming up") {
            Button("Calendar") { app.selectedTab = .calendar }
                .buttonStyle(GhostButtonStyle())
        }
        if data.upcoming.isEmpty {
            HStack(spacing: 10) {
                Image(systemName: "calendar.badge.clock")
                    .foregroundStyle(AppTheme.textFaint)
                Text("Nothing scheduled in the next ten days.")
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.textMuted)
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
            }
        } else {
            VStack(spacing: 0) {
                ForEach(Array(data.upcoming.prefix(8).enumerated()), id: \.element.id) { index, entry in
                    Button {
                        app.homePath.append(AppRoute.media(serviceId: entry.serviceId, itemId: entry.upstreamId))
                    } label: {
                        UpcomingRow(entry: entry)
                    }
                    .buttonStyle(.plain)
                    if index < min(8, data.upcoming.count) - 1 {
                        GlassDivider().padding(.leading, 58)
                    }
                }
            }
            .card(padding: 0)
        }

        if let generated = Format.parseDate(data.generatedAt), data.services.isEmpty == false {
            Text("Updated \(generated.formatted(.relative(presentation: .named)))")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .frame(maxWidth: .infinity, alignment: .center)
        }
    }

    private func hero(_ data: DashboardData) -> some View {
        let ratio = data.library.total > 0 ? Double(data.library.have) / Double(data.library.total) : 0
        let downloadBps = data.downloads.reduce(0) { $0 + $1.downloadBps }

        return VStack(alignment: .leading, spacing: 15) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 5) {
                    Eyebrow(text: "Library health")
                    HStack(alignment: .firstTextBaseline, spacing: 3) {
                        Text(data.library.have.formatted())
                            .font(.system(size: 36, weight: .bold, design: .rounded))
                            .foregroundStyle(AppTheme.text)
                            .contentTransition(.numericText())
                        Text("/ \(data.library.total.formatted())")
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(AppTheme.textFaint)
                    }
                    Button {
                        app.open(.missing)
                    } label: {
                        HStack(spacing: 4) {
                            Text(
                                data.library.missing > 0
                                    ? "\(data.library.missing.formatted()) still missing"
                                    : "Everything wanted is on disk"
                            )
                            if data.library.missing > 0 {
                                Image(systemName: "chevron.right").font(.system(size: 9, weight: .bold))
                            }
                        }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(data.library.missing > 0 ? AppTheme.warning : AppTheme.success)
                    }
                    .buttonStyle(.plain)
                }
                Spacer()
                ZStack {
                    Circle()
                        .stroke(Color.white.opacity(0.07), lineWidth: 7)
                    Circle()
                        .trim(from: 0, to: max(0.001, ratio))
                        .stroke(AppTheme.accentGradient, style: StrokeStyle(lineWidth: 7, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    Text(Format.percent(ratio))
                        .font(.system(.subheadline, design: .rounded).weight(.bold))
                        .foregroundStyle(AppTheme.text)
                }
                .frame(width: 68, height: 68)
                .accessibilityLabel("Library completeness")
                .accessibilityValue(Format.percent(ratio))
            }

            ProgressBar(value: ratio, height: 6)

            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 12) {
                    librarySplit("Movies", data.library.movies, symbol: "film.fill")
                    librarySplit("TV episodes", data.library.episodes, symbol: "tv.fill")
                }
            } else {
                HStack(spacing: 0) {
                    librarySplit("Movies", data.library.movies, symbol: "film.fill")
                    Rectangle().fill(AppTheme.stroke).frame(width: 1, height: 38)
                    librarySplit("TV episodes", data.library.episodes, symbol: "tv.fill")
                }
            }

            GlassDivider()

            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 9) {
                    metricLine("Download", Format.bps(downloadBps), symbol: "arrow.down")
                    metricLine("Services", "\(data.services.count)", symbol: "square.stack.3d.up")
                    metricLine("Upcoming", "\(data.upcoming.count)", symbol: "calendar")
                }
            } else {
                HStack(spacing: 0) {
                    metric("Download", Format.bps(downloadBps), symbol: "arrow.down")
                    metric("Services", "\(data.services.count)", symbol: "square.stack.3d.up")
                    metric("Upcoming", "\(data.upcoming.count)", symbol: "calendar")
                }
            }
        }
        .padding(19)
        .background {
            RoundedRectangle(cornerRadius: 24, style: .continuous)
                .fill(AppTheme.cardGradient)
                .overlay(alignment: .topTrailing) {
                    Circle()
                        .fill(AppTheme.accent.opacity(0.16))
                        .frame(width: 180, height: 180)
                        .blur(radius: 55)
                        .offset(x: 50, y: -90)
                        .clipped()
                }
                .overlay {
                    RoundedRectangle(cornerRadius: 24, style: .continuous)
                        .strokeBorder(AppTheme.stroke, lineWidth: 1)
                }
        }
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
    }

    private func librarySplit(_ title: String, _ breakdown: LibraryBreakdown, symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 5) {
                Image(systemName: symbol).font(.caption2)
                Text(title)
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(AppTheme.textMuted)
            Text("\(breakdown.have.formatted()) / \(breakdown.total.formatted())")
                .font(.system(.subheadline, design: .rounded).weight(.bold))
                .foregroundStyle(AppTheme.text)
            Text("\(breakdown.missing.formatted()) missing")
                .font(.caption2)
                .foregroundStyle(breakdown.missing > 0 ? AppTheme.warning : AppTheme.textFaint)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func metric(_ label: String, _ value: String, symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 4) {
                Image(systemName: symbol).font(.system(size: 9, weight: .bold))
                Text(label)
            }
            .font(.caption2.weight(.semibold))
            .foregroundStyle(AppTheme.textFaint)
            Text(value)
                .font(.footnote.weight(.bold))
                .foregroundStyle(AppTheme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func metricLine(_ label: String, _ value: String, symbol: String) -> some View {
        HStack(spacing: 7) {
            Image(systemName: symbol)
                .font(.system(size: 10, weight: .bold))
                .foregroundStyle(AppTheme.textFaint)
                .frame(width: 16)
            Text(label)
                .font(.caption.weight(.semibold))
                .foregroundStyle(AppTheme.textFaint)
            Spacer()
            Text(value)
                .font(.footnote.weight(.bold))
                .foregroundStyle(AppTheme.text)
        }
    }

    private func open(_ service: ServiceSummary) {
        switch service.type {
        case .sonarr, .radarr:
            app.open(.library(serviceId: service.id))
        case .qbittorrent, .sabnzbd:
            app.selectedTab = .downloads
        default:
            app.selectedTab = .home
            app.homePath.append(AppRoute.integration(serviceId: service.id))
        }
    }

    private func load(silent: Bool) async {
        if !silent { loading = true }
        defer { loading = false }
        do {
            let result = try await app.client.dashboard()
            data = result
            error = nil
            app.updateDashboardSnapshot(result)
        } catch {
            if !apiCancelled(error) {
                self.error = data == nil ? error.userMessage : "Some data may be stale."
                app.handleAPIError(error)
            }
        }
    }
}

private struct ServiceTile: View {
    let entry: DashboardService
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 11) {
                HStack {
                    ServiceIcon(type: entry.service.type, size: 34)
                    Spacer()
                    StatusDot(status: entry.health.status)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(entry.service.name)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                        .lineLimit(1)
                    Text(subtitle)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .lineLimit(1)
                }
                if let error = entry.error {
                    Text(error)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.warning)
                        .lineLimit(2)
                } else {
                    HStack(spacing: 10) {
                        ForEach(entry.stats.prefix(2)) { stat in
                            VStack(alignment: .leading, spacing: 1) {
                                Text(stat.label.uppercased())
                                    .font(.system(size: 8, weight: .bold))
                                    .tracking(0.5)
                                    .foregroundStyle(AppTheme.textFaint)
                                Text(stat.value)
                                    .font(.caption.weight(.semibold))
                                    .foregroundStyle(AppTheme.text)
                                    .lineLimit(1)
                            }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(13)
            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
            }
            .contentShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
        .accessibilityElement(children: .combine)
        .accessibilityHint(destinationHint)
    }

    private var destinationHint: String {
        switch entry.service.type {
        case .sonarr, .radarr: "Opens library"
        case .qbittorrent, .sabnzbd: "Opens downloads"
        default: "Opens integration details"
        }
    }

    private var subtitle: String {
        if entry.health.status == .error { return entry.health.message ?? "Needs attention" }
        guard let appName = entry.health.appName else { return entry.service.type.meta.label }
        if let version = entry.health.displayVersion { return "\(appName) \(version)" }
        return appName
    }
}

private struct UpcomingRow: View {
    let entry: CalendarEntry

    var body: some View {
        HStack(spacing: 11) {
            VStack(spacing: 0) {
                Text(Format.monthShort(entry.date))
                    .font(.system(size: 9, weight: .bold))
                    .foregroundStyle(AppTheme.accent)
                Text(Format.dayNumber(entry.date))
                    .font(.system(.headline, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.text)
            }
            .frame(width: 40, height: 44)
            .background(AppTheme.accent.opacity(0.08), in: RoundedRectangle(cornerRadius: 11, style: .continuous))

            RemoteImage(path: entry.poster, title: entry.title)
                .frame(width: 36, height: 50)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

            VStack(alignment: .leading, spacing: 3) {
                Text(entry.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(1)
                Text(subtitle)
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                    .lineLimit(1)
            }
            Spacer(minLength: 4)
            Text(Format.dayLabel(entry.date))
                .font(.caption2.weight(.medium))
                .foregroundStyle(AppTheme.textFaint)
                .frame(maxWidth: 70, alignment: .trailing)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .contentShape(Rectangle())
    }

    private var subtitle: String {
        let episode = Format.seasonEpisode(entry.seasonNumber, entry.episodeNumber)
        return [episode ?? entry.subtitle, entry.serviceName].compactMap { $0 }.joined(separator: " · ")
    }
}

private func apiCancelled(_ error: Error) -> Bool {
    if let api = error as? APIError, case .cancelled = api { return true }
    return error is CancellationError
}

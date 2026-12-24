import SwiftUI

struct MediaDetailView: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    let serviceId: String
    let itemId: Int

    @State private var item: LibraryItemDetail?
    @State private var loading = true
    @State private var error: String?
    @State private var busyAction: String?
    @State private var seasonBusy: Set<Int> = []
    @State private var releasesPresented = false
    @State private var removePresented = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                if let error, item == nil {
                    ErrorBanner(message: error) { Task { await load() } }
                }
                if app.isOffline { OfflineBanner() }
                if loading && item == nil {
                    LoadingCard(height: 210)
                    LoadingCard(height: 100)
                } else if let item {
                    hero(item)
                    if item.kind.isArr {
                        actions(item)
                    }
                    stats(item)
                    if let overview = item.overview, !overview.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            SectionHeader("Overview")
                            Text(overview)
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.textMuted)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .card(padding: 16)
                    }
                    if item.kind == .series, let seasons = item.seasons, !seasons.isEmpty {
                        seasonsSection(item, seasons: seasons)
                    }
                    Text(item.kind.isArr
                        ? "Changes apply directly to \(item.serviceName). Search commands run in the background."
                        : "This library is read-only in Hubblarr and synced from \(item.serviceName).")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .padding(.horizontal, 4)
                }
            }
            .contentMaxWidth(760)
            .screenPadding()
            .padding(.bottom, 28)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle(item?.title ?? "Details")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    Task { await load() }
                } label: {
                    Image(systemName: "arrow.clockwise")
                }
                .accessibilityLabel("Refresh details")
            }
        }
        .refreshable { await load() }
        .task { await load() }
        .sheet(isPresented: $releasesPresented) {
            if let item {
                ReleasesSheet(serviceId: serviceId, item: item)
                    .environment(app)
            }
        }
        .sheet(isPresented: $removePresented) {
            if let item {
                RemoveMediaSheet(item: item) {
                    dismiss()
                }
                .environment(app)
            }
        }
    }

    private func hero(_ item: LibraryItemDetail) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top, spacing: 14) {
                RemoteImage(path: item.poster, title: item.title)
                    .frame(width: 112, height: 168)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay {
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .strokeBorder(AppTheme.stroke, lineWidth: 1)
                    }
                VStack(alignment: .leading, spacing: 7) {
                    Badge(text: item.serviceName, tone: .service)
                    Text(item.title)
                        .font(.system(.title2, design: .rounded).weight(.bold))
                        .foregroundStyle(AppTheme.text)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(metadata(item))
                        .font(.caption)
                        .foregroundStyle(AppTheme.textMuted)
                        .fixedSize(horizontal: false, vertical: true)
                    HStack(spacing: 5) {
                        if item.kind.isArr {
                            Badge(text: item.monitored ? "Monitored" : "Unmonitored", tone: item.monitored ? .accent : .muted)
                        } else {
                            Badge(text: item.kind.label, tone: .accent)
                        }
                        if isUnreleased(item) {
                            Badge(text: "Unreleased", tone: .muted)
                        } else if (item.stats.missing ?? 0) > 0 {
                            Badge(text: "\(item.stats.missing ?? 0) missing", tone: .warning)
                        }
                    }
                }
                Spacer(minLength: 0)
            }
            if let genres = item.genres, !genres.isEmpty {
                ScrollView(.horizontal) {
                    HStack(spacing: 6) {
                        ForEach(genres.prefix(6), id: \.self) { genre in
                            Badge(text: genre, tone: .muted)
                        }
                    }
                }
                .scrollIndicators(.hidden)
            }
        }
        .card(padding: 16, raised: true)
    }

    private func actions(_ item: LibraryItemDetail) -> some View {
        VStack(spacing: 10) {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                actionButton(
                    title: item.monitored ? "Unmonitor" : "Monitor",
                    symbol: item.monitored ? "eye.slash" : "eye",
                    busy: busyAction == "monitor"
                ) {
                    Task { await toggleMonitor(item) }
                }
                actionButton(title: "Search", symbol: "magnifyingglass", busy: busyAction == "search") {
                    Task { await search(item) }
                }
                actionButton(title: "Releases", symbol: "list.bullet.rectangle", busy: false) {
                    releasesPresented = true
                }
                actionButton(title: "Remove", symbol: "trash", busy: false, destructive: true) {
                    removePresented = true
                }
            }
            if let url = item.letterboxdURL {
                Link(destination: url) {
                    HStack(spacing: 7) {
                        Image(systemName: "arrow.up.right.square")
                        Text("View on Letterboxd")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(ActionButtonStyle())
                .accessibilityIdentifier("media-letterboxd-link")
                .accessibilityLabel("View \(item.title) on Letterboxd")
            }
        }
    }

    private func actionButton(
        title: String,
        symbol: String,
        busy: Bool,
        destructive: Bool = false,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            HStack(spacing: 7) {
                if busy {
                    ProgressView().tint(destructive ? AppTheme.danger : AppTheme.text)
                } else {
                    Image(systemName: symbol)
                }
                Text(title)
            }
            .frame(maxWidth: .infinity)
        }
        .buttonStyle(
            destructive
                ? AnyButtonStyle(DestructiveActionButtonStyle())
                : AnyButtonStyle(ActionButtonStyle())
        )
        .disabled(busy)
        .accessibilityIdentifier("media-action-\(title.lowercased())")
    }

    @ViewBuilder
    private func stats(_ item: LibraryItemDetail) -> some View {
        if item.kind == .book {
            LazyVGrid(
                columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())],
                spacing: 8
            ) {
                compactStatTile(
                    label: "Format",
                    value: item.quality ?? item.kind.label,
                    symbol: "book.closed"
                )
                compactStatTile(label: "File size", value: Format.bytes(item.stats.sizeBytes), symbol: "internaldrive")
                compactStatTile(label: "Added", value: Format.date(item.addedAt), symbol: "calendar")
            }
        } else {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 10) {
                if item.kind == .series {
                    statTile(
                        label: "Episodes",
                        value: "\(item.stats.have ?? 0) / \(item.stats.total ?? 0)",
                        symbol: "play.rectangle"
                    )
                } else if item.kind == .movie {
                    statTile(
                        label: "File",
                        value: item.hasFile == true ? (item.quality ?? "On disk") : isUnreleased(item) ? "Unreleased" : "Missing",
                        symbol: "play.rectangle"
                    )
                } else {
                    statTile(
                        label: "Format",
                        value: item.quality ?? item.kind.label,
                        symbol: "book.closed"
                    )
                }
                if item.kind.isArr {
                    statTile(
                        label: "Missing",
                        value: "\(isUnreleased(item) ? 0 : (item.stats.missing ?? 0))",
                        symbol: "questionmark.folder"
                    )
                } else {
                    statTile(
                        label: "Duration",
                        value: item.runtime.map { "\($0) min" } ?? "—",
                        symbol: "clock"
                    )
                }
                if item.kind.isArr {
                    statTile(label: "On disk", value: Format.bytes(item.stats.sizeBytes), symbol: "internaldrive")
                } else {
                    statTile(label: "File size", value: Format.bytes(item.stats.sizeBytes), symbol: "internaldrive")
                }
                statTile(label: "Added", value: Format.date(item.addedAt), symbol: "calendar")
            }
        }
    }

    private func isUnreleased(_ item: LibraryItemDetail) -> Bool {
        Format.isUnreleased(item.releaseDate, hasFile: item.hasFile == true)
    }

    private func compactStatTile(label: String, value: String, symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(spacing: 5) {
                Image(systemName: symbol)
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(AppTheme.accent)
                    .frame(width: 22, height: 22)
                    .background(AppTheme.accent.opacity(0.09), in: RoundedRectangle(cornerRadius: 7, style: .continuous))
                Text(label)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            Text(value)
                .font(.caption.weight(.semibold))
                .foregroundStyle(AppTheme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.75)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 15, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }

    private func statTile(label: String, value: String, symbol: String) -> some View {
        HStack(spacing: 10) {
            Image(systemName: symbol)
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(AppTheme.accent)
                .frame(width: 30, height: 30)
                .background(AppTheme.accent.opacity(0.09), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(label)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                Text(value)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            Spacer(minLength: 0)
        }
        .padding(11)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 15, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }

    private func seasonsSection(_ item: LibraryItemDetail, seasons: [LibrarySeason]) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            SectionHeader("Seasons")
            VStack(spacing: 0) {
                ForEach(Array(seasons.enumerated()), id: \.element.id) { index, season in
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(season.seasonNumber == 0 ? "Specials" : "Season \(season.seasonNumber)")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(AppTheme.text)
                            Text("\(season.episodeFileCount) / \(season.episodeCount) episodes")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.textFaint)
                        }
                        Spacer()
                        if seasonBusy.contains(season.seasonNumber) {
                            ProgressView().tint(AppTheme.accent)
                        } else {
                            Toggle("Monitor season \(season.seasonNumber)", isOn: Binding(
                                get: { season.monitored },
                                set: { value in
                                    Task { await setSeason(item, season: season, monitored: value) }
                                }
                            ))
                            .labelsHidden()
                            .tint(AppTheme.accent)
                        }
                    }
                    .padding(.vertical, 10)
                    if index < seasons.count - 1 { GlassDivider() }
                }
            }
            .card(padding: 14)
        }
    }

    private func metadata(_ item: LibraryItemDetail) -> String {
        [
            item.author,
            item.year.map(String.init),
            item.network ?? item.studio,
            item.runtime.map { "\($0) min" },
            item.quality
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    private func load() async {
        loading = true
        error = nil
        do {
            item = try await app.client.item(serviceId: serviceId, itemId: itemId)
        } catch {
            if !isCancelled(error) {
                self.error = error.userMessage
                app.handleAPIError(error)
            }
        }
        loading = false
    }

    private func toggleMonitor(_ item: LibraryItemDetail) async {
        busyAction = "monitor"
        defer { busyAction = nil }
        do {
            let outcome = try await app.client.monitor(
                serviceId: serviceId,
                itemId: itemId,
                monitored: !item.monitored
            )
            app.showToast(outcome.message, tone: .success)
            app.bumpLibraryRevision()
            await load()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func search(_ item: LibraryItemDetail) async {
        busyAction = "search"
        defer { busyAction = nil }
        do {
            let outcome = try await app.client.searchItem(serviceId: serviceId, itemId: itemId)
            app.showToast(outcome.message, tone: .success)
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func setSeason(_ item: LibraryItemDetail, season: LibrarySeason, monitored: Bool) async {
        seasonBusy.insert(season.seasonNumber)
        defer { seasonBusy.remove(season.seasonNumber) }
        do {
            let outcome = try await app.client.monitor(
                serviceId: serviceId,
                itemId: itemId,
                monitored: monitored,
                seasonNumber: season.seasonNumber
            )
            app.showToast(outcome.message, tone: .success)
            app.bumpLibraryRevision()
            await load()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }
}

// MARK: - Button styles

struct ActionButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(AppTheme.text)
            .frame(height: 44)
            .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
            }
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct DestructiveActionButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(AppTheme.danger)
            .frame(height: 44)
            .background(AppTheme.danger.opacity(0.08), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 14, style: .continuous)
                    .strokeBorder(AppTheme.danger.opacity(0.18), lineWidth: 1)
            }
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

struct AnyButtonStyle: ButtonStyle {
    private let make: (Configuration) -> AnyView

    init<S: ButtonStyle>(_ style: S) {
        make = { configuration in AnyView(style.makeBody(configuration: configuration)) }
    }

    func makeBody(configuration: Configuration) -> some View {
        make(configuration)
    }
}

// MARK: - Releases

private struct ReleasesSheet: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    let serviceId: String
    let item: LibraryItemDetail

    @State private var releases: [Release] = []
    @State private var loading = true
    @State private var error: String?
    @State private var grabbing: String?

    var body: some View {
        NavigationStack {
            Group {
                if loading {
                    VStack {
                        ProgressView().tint(AppTheme.accent)
                        Text("Searching indexers…")
                            .font(.caption)
                            .foregroundStyle(AppTheme.textMuted)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if let error {
                    ScrollView {
                        ErrorBanner(message: error) { Task { await load() } }
                            .screenPadding()
                    }
                } else if releases.isEmpty {
                    EmptyStateView(
                        symbol: "antenna.radiowaves.left.and.right.slash",
                        title: "No releases",
                        message: "The service did not return any releases. Check that its indexers are enabled."
                    )
                } else {
                    ScrollView {
                        LazyVStack(spacing: 0) {
                            ForEach(Array(sorted.enumerated()), id: \.element.id) { index, release in
                                ReleaseRow(release: release, grabbing: grabbing == release.id) {
                                    Task { await grab(release) }
                                }
                                if index < sorted.count - 1 { GlassDivider().padding(.leading, 16) }
                            }
                        }
                        .card(padding: 0)
                        .screenPadding()
                        .padding(.vertical, 10)
                    }
                }
            }
            .background(AppBackground())
            .navigationTitle("Releases")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close") { dismiss() }
                        .foregroundStyle(AppTheme.textMuted)
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        Task { await load() }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .disabled(loading)
                }
            }
            .task { await load() }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private var sorted: [Release] {
        releases.sorted {
            if $0.rejected != $1.rejected { return !$0.rejected }
            return ($0.seeders ?? 0) > ($1.seeders ?? 0)
        }
    }

    private func load() async {
        loading = true
        error = nil
        do {
            releases = try await app.client.releases(
                serviceId: serviceId,
                seriesId: item.kind == .series ? item.upstreamId : nil,
                movieId: item.kind == .movie ? item.upstreamId : nil
            )
        } catch {
            if !isCancelled(error) { self.error = error.userMessage }
        }
        loading = false
    }

    private func grab(_ release: Release) async {
        guard grabbing == nil else { return }
        grabbing = release.id
        defer { grabbing = nil }
        do {
            let outcome = try await app.client.grab(
                serviceId: serviceId,
                guid: release.guid,
                indexerId: release.indexerId
            )
            app.showToast(outcome.message, tone: .success)
            dismiss()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }
}

private struct ReleaseRow: View {
    let release: Release
    let grabbing: Bool
    let onGrab: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(release.title)
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .fixedSize(horizontal: false, vertical: true)
                Text(
                    [release.quality, release.indexer, Format.bytes(release.size)]
                        .compactMap { $0 }
                        .joined(separator: " · ")
                )
                .font(.caption2)
                .foregroundStyle(AppTheme.textMuted)
                HStack(spacing: 8) {
                    if let seeders = release.seeders {
                        Label("\(seeders)", systemImage: "arrow.up.circle")
                    }
                    if let age = release.age {
                        Label("\(age)d", systemImage: "clock")
                    }
                    if release.rejected {
                        Badge(text: "Rejected", tone: .warning)
                    }
                }
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                if !release.rejections.isEmpty {
                    Text(release.rejections.prefix(3).joined(separator: " · "))
                        .font(.caption2)
                        .foregroundStyle(AppTheme.warning.opacity(0.9))
                        .lineLimit(2)
                }
            }
            Spacer(minLength: 6)
            Button {
                onGrab()
            } label: {
                if grabbing {
                    ProgressView().tint(AppTheme.accent)
                } else {
                    Text("Grab")
                }
            }
            .buttonStyle(release.rejected ? AnyButtonStyle(GhostButtonStyle()) : AnyButtonStyle(PrimaryButtonStyle()))
            .disabled(grabbing)
        }
        .padding(14)
    }
}

// MARK: - Remove

private struct RemoveMediaSheet: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    let item: LibraryItemDetail
    let onRemoved: () -> Void

    @State private var deleteFiles = false
    @State private var removing = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 16) {
                HStack(spacing: 12) {
                    Image(systemName: "trash")
                        .font(.system(size: 20, weight: .semibold))
                        .foregroundStyle(AppTheme.danger)
                        .frame(width: 46, height: 46)
                        .background(AppTheme.danger.opacity(0.1), in: Circle())
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Remove \(item.title)?")
                            .font(.headline)
                            .foregroundStyle(AppTheme.text)
                        Text("This removes the title from \(item.serviceName).")
                            .font(.caption)
                            .foregroundStyle(AppTheme.textMuted)
                    }
                }
                Toggle(isOn: $deleteFiles) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Also delete files from disk")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(AppTheme.text)
                        Text("This cannot be undone. Off by default.")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                    }
                }
                .tint(AppTheme.danger)
                .padding(14)
                .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                .overlay {
                    RoundedRectangle(cornerRadius: 15, style: .continuous)
                        .strokeBorder(AppTheme.stroke, lineWidth: 1)
                }
                if let error { ErrorBanner(message: error) }
                Spacer()
                Button {
                    Task { await remove() }
                } label: {
                    HStack {
                        if removing { ProgressView().tint(.white) }
                        Text(deleteFiles ? "Remove title and files" : "Remove title")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(DestructiveFullButtonStyle())
                .disabled(removing)
            }
            .padding(20)
            .background(AppBackground())
            .navigationTitle("Remove")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(AppTheme.textMuted)
                }
            }
        }
        .presentationDetents([.medium])
    }

    private func remove() async {
        removing = true
        error = nil
        defer { removing = false }
        do {
            let outcome = try await app.client.removeItem(
                serviceId: item.serviceId,
                itemId: item.upstreamId,
                deleteFiles: deleteFiles
            )
            app.showToast(outcome.message, tone: .success)
            app.bumpLibraryRevision()
            dismiss()
            onRemoved()
        } catch {
            self.error = error.userMessage
        }
    }
}

struct DestructiveFullButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(.white)
            .frame(height: 48)
            .background(AppTheme.danger, in: Capsule())
            .opacity(configuration.isPressed ? 0.8 : 1)
    }
}

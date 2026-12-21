import SwiftUI

enum MediaFilter: String, CaseIterable, Hashable {
    case all
    case series
    case movie
    case book
    case audiobook

    var label: String {
        switch self {
        case .all: "All"
        case .series: "TV"
        case .movie: "Movies"
        case .book: "Books"
        case .audiobook: "Audiobooks"
        }
    }

    static func available(for services: [ServiceSummary]) -> [MediaFilter] {
        let enabled = services.filter(\.enabled)
        var filters: [MediaFilter] = [.all]
        if enabled.contains(where: { $0.type == .sonarr }) { filters.append(.series) }
        if enabled.contains(where: { $0.type == .radarr }) { filters.append(.movie) }
        if enabled.contains(where: { $0.type == .grimmory }) { filters.append(.book) }
        if enabled.contains(where: { $0.type == .grimmory || $0.type == .audiobookshelf }) {
            filters.append(.audiobook)
        }
        return filters
    }
}

struct LibraryView: View {
    @Environment(AppState.self) private var app
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var items: [LibraryItem] = []
    @State private var serviceErrors: [ServiceError] = []
    @State private var total = 0
    @State private var page = 1
    @State private var hasMore = false
    @State private var loading = true
    @State private var loadingMore = false
    @State private var error: String?
    @State private var search = ""
    @State private var debouncedSearch = ""
    @State private var filter: MediaFilter = .all
    @State private var sort: LibrarySort = .titleAsc
    @State private var missingOnly = false
    @State private var onDiskOnly = false
    @State private var watchedOnly = false
    @State private var serviceId: String?
    @State private var services: [ServiceSummary] = []
    @State private var addPresented = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(eyebrow: "Your collection", title: "Library", subtitle: subtitle) {
                    if !arrServices.isEmpty {
                        Button {
                            addPresented = true
                        } label: {
                            Label("Add", systemImage: "plus")
                        }
                        .buttonStyle(PrimaryButtonStyle())
                        .accessibilityLabel("Add media")
                        .accessibilityIdentifier("library-add")
                    }
                }

                if app.isOffline { OfflineBanner() }

                SearchField(text: $search, placeholder: "Search titles")

                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        ForEach(availableFilters, id: \.self) { option in
                            FilterChip(title: option.label, selected: filter == option) {
                                filter = option
                            }
                        }
                    }
                }
                .scrollIndicators(.hidden)

                HStack(spacing: 8) {
                    FilterChip(
                        title: "Missing",
                        selected: missingOnly,
                        symbol: missingOnly ? "line.3.horizontal.decrease.circle.fill" : "line.3.horizontal.decrease.circle"
                    ) {
                        missingOnly.toggle()
                        if missingOnly {
                            onDiskOnly = false
                            watchedOnly = false
                        }
                    }
                    FilterChip(
                        title: "On disk",
                        selected: onDiskOnly,
                        symbol: onDiskOnly ? "internaldrive.fill" : "internaldrive"
                    ) {
                        onDiskOnly.toggle()
                        if onDiskOnly {
                            missingOnly = false
                            watchedOnly = false
                        }
                    }
                    FilterChip(
                        title: "Watched",
                        selected: watchedOnly,
                        symbol: watchedOnly ? "eye.fill" : "eye"
                    ) {
                        watchedOnly.toggle()
                        if watchedOnly {
                            missingOnly = false
                            onDiskOnly = false
                        }
                    }
                    Spacer()
                }

                HStack(spacing: 8) {
                    Menu {
                        ForEach(LibrarySort.allCases, id: \.self) { option in
                            Button {
                                sort = option
                            } label: {
                                if option == sort {
                                    Label(option.label, systemImage: "checkmark")
                                } else {
                                    Text(option.label)
                                }
                            }
                        }
                    } label: {
                        HStack(spacing: 6) {
                            Image(systemName: "arrow.up.arrow.down")
                                .font(.system(size: 10, weight: .bold))
                            Text("Sort: \(sort.label)")
                                .font(.caption.weight(.semibold))
                                .lineLimit(1)
                            Image(systemName: "chevron.down")
                                .font(.system(size: 9, weight: .bold))
                        }
                        .foregroundStyle(AppTheme.textMuted)
                        .padding(.horizontal, 12)
                        .frame(height: 34)
                        .background(AppTheme.surface, in: Capsule())
                        .overlay {
                            Capsule().strokeBorder(AppTheme.stroke, lineWidth: 1)
                        }
                    }
                    .accessibilityLabel("Sort library")
                    .accessibilityValue(sort.label)
                    .accessibilityIdentifier("library-sort")
                    Spacer()
                }

                if libraryServices.count > 1 {
                    ScrollView(.horizontal) {
                        HStack(spacing: 8) {
                            FilterChip(title: "All services", selected: serviceId == nil) {
                                serviceId = nil
                            }
                            ForEach(libraryServices) { service in
                                FilterChip(title: service.name, selected: serviceId == service.id) {
                                    serviceId = service.id
                                }
                            }
                        }
                    }
                    .scrollIndicators(.hidden)
                }

                if let error {
                    ErrorBanner(message: error) { Task { await reload() } }
                }
                ForEach(serviceErrors) { serviceError in
                    ErrorBanner(message: "\(serviceError.serviceName): \(serviceError.message)")
                }

                if loading && items.isEmpty {
                    skeletonGrid
                } else if items.isEmpty {
                    EmptyStateView(
                        symbol: search.isEmpty
                            ? (missingOnly ? "checkmark.seal" : onDiskOnly ? "internaldrive" : watchedOnly ? "eye" : "books.vertical")
                            : "magnifyingglass",
                        title: search.isEmpty
                            ? (missingOnly ? "Nothing missing" : onDiskOnly ? "Nothing on disk" : watchedOnly ? "No watched titles" : "Your library is empty")
                            : "No matches",
                        message: emptyMessage,
                        actionTitle: emptyActionTitle,
                        action: emptyAction
                    )
                    .card()
                } else {
                    LazyVGrid(columns: posterColumns, spacing: 18) {
                        ForEach(items) { item in
                            NavigationLink(value: AppRoute.media(serviceId: item.serviceId, itemId: item.upstreamId)) {
                                MediaCard(item: item)
                            }
                            .buttonStyle(.plain)
                            .onAppear {
                                if item.id == items.last?.id { Task { await loadMore() } }
                            }
                        }
                    }
                    if hasMore {
                        HStack {
                            Spacer()
                            ProgressView().tint(AppTheme.accent)
                            Text("Loading more")
                                .font(.caption)
                                .foregroundStyle(AppTheme.textMuted)
                            Spacer()
                        }
                        .padding(.vertical, 12)
                    } else {
                        Text("\(total.formatted()) title\(total == 1 ? "" : "s") · \(Format.bytes(items.compactMap(\.stats.sizeBytes).reduce(0, +))) on disk")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 8)
                    }
                }
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 24)
        }
        .scrollIndicators(.hidden)
        .refreshable { await reload() }
        .toolbar(.hidden, for: .navigationBar)
        .task(id: app.libraryRevision) {
            await loadServices()
        }
        .task(id: search) {
            try? await Task.sleep(for: .milliseconds(320))
            guard !Task.isCancelled else { return }
            debouncedSearch = search
        }
        .task(id: "\(debouncedSearch)|\(filter.rawValue)|\(missingOnly)|\(onDiskOnly)|\(watchedOnly)|\(serviceId ?? "")|\(sort.rawValue)|\(app.libraryRevision)") {
            await reload()
        }
        .onChange(of: app.libraryServiceFilter) { _, value in
            serviceId = value
        }
        .onChange(of: services) { _, _ in
            if !availableFilters.contains(filter) { filter = .all }
        }
        .onAppear {
            if serviceId == nil { serviceId = app.libraryServiceFilter }
#if DEBUG
            if let raw = ProcessInfo.processInfo.environment["HUBBLARR_LIBRARY_FILTER"],
               let value = MediaFilter(rawValue: raw) {
                filter = value
            }
            if ProcessInfo.processInfo.environment["HUBBLARR_OPEN_ADD"] == "1" {
                addPresented = true
            }
#endif
        }
        .sheet(isPresented: $addPresented) {
            AddMediaView(
                services: arrServices,
                preselectedServiceId: serviceId
            )
        }
    }

    private var posterColumns: [GridItem] {
        let count = horizontalSizeClass == .regular ? 4 : (dynamicTypeSize.isAccessibilitySize ? 1 : 2)
        return Array(repeating: GridItem(.flexible(), spacing: 13), count: count)
    }

    private var availableFilters: [MediaFilter] {
        MediaFilter.available(for: services)
    }

    private var libraryServices: [ServiceSummary] {
        services.filter { service in
            service.enabled &&
                (service.type == .sonarr ||
                    service.type == .radarr ||
                    service.type == .audiobookshelf ||
                    service.type == .grimmory)
        }
    }

    private var arrServices: [ServiceSummary] {
        libraryServices.filter { $0.type == .sonarr || $0.type == .radarr }
    }

    private var emptyActionTitle: String? {
        if !arrServices.isEmpty { return "Add media" }
        return libraryServices.isEmpty ? "Connect a service" : nil
    }

    private var emptyAction: (() -> Void)? {
        if !arrServices.isEmpty { return { addPresented = true } }
        if libraryServices.isEmpty { return { app.open(.serviceEditor(id: nil)) } }
        return nil
    }

    private var subtitle: String {
        if total > 0 {
            if missingOnly { return "\(total.formatted()) missing title\(total == 1 ? "" : "s") across your services" }
            if onDiskOnly { return "\(total.formatted()) title\(total == 1 ? "" : "s") on disk across your services" }
            if watchedOnly { return "\(total.formatted()) watched title\(total == 1 ? "" : "s") across your services" }
            return "\(total.formatted()) titles across your services"
        }
        return "Browse everything your gateway manages"
    }

    private var emptyMessage: String {
        if !search.isEmpty { return "Try a different title or clear the filters." }
        if missingOnly { return "Everything tracked has a file, or nothing is monitored right now." }
        if onDiskOnly { return "Titles with files on disk will appear here." }
        if watchedOnly {
            return services.contains(where: { $0.enabled && $0.type == .jellyfin })
                ? "Titles marked played in Jellyfin will appear here."
                : "Connect Jellyfin in Settings to filter by watched titles."
        }
        if libraryServices.isEmpty {
            return "Connect Sonarr, Radarr, Audiobookshelf or Grimmory first to browse your media here."
        }
        if arrServices.isEmpty {
            return "Your connected book services did not return any titles for this view."
        }
        return "Add a title or adjust the filters."
    }

    private var skeletonGrid: some View {
        LazyVGrid(columns: posterColumns, spacing: 18) {
            ForEach(0..<6, id: \.self) { _ in
                VStack(alignment: .leading, spacing: 8) {
                    RoundedRectangle(cornerRadius: 14, style: .continuous)
                        .fill(AppTheme.surface)
                        .aspectRatio(2 / 3, contentMode: .fit)
                    Capsule().fill(AppTheme.surface).frame(height: 10)
                    Capsule().fill(AppTheme.surface).frame(width: 70, height: 8)
                }
            }
        }
    }

    private func loadServices() async {
        do {
            services = try await app.client.services()
        } catch {
            app.handleAPIError(error)
        }
    }

    private func reload() async {
        loading = true
        defer { loading = false }
        error = nil
        let requestPage = 1
        do {
            let response = try await app.client.library(
                LibraryQuery(
                    q: debouncedSearch,
                    type: filter.rawValue,
                    serviceId: serviceId,
                    missing: missingOnly,
                    onDisk: onDiskOnly,
                    watched: watchedOnly,
                    page: requestPage,
                    pageSize: 30,
                    sort: sort
                )
            )
            guard !Task.isCancelled else { return }
            items = response.items
            total = response.total
            page = response.page
            hasMore = response.page * response.pageSize < response.total
            serviceErrors = response.errors
        } catch {
            if !isCancelled(error) {
                self.error = error.userMessage
                app.handleAPIError(error)
            }
        }
    }

    private func loadMore() async {
        guard hasMore, !loadingMore, !loading else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let response = try await app.client.library(
                LibraryQuery(
                    q: debouncedSearch,
                    type: filter.rawValue,
                    serviceId: serviceId,
                    missing: missingOnly,
                    onDisk: onDiskOnly,
                    watched: watchedOnly,
                    page: page + 1,
                    pageSize: 30,
                    sort: sort
                )
            )
            guard !Task.isCancelled else { return }
            let existing = Set(items.map(\.id))
            items.append(contentsOf: response.items.filter { !existing.contains($0.id) })
            total = response.total
            page = response.page
            hasMore = response.page * response.pageSize < response.total
            serviceErrors = response.errors
        } catch {
            if !isCancelled(error) { self.error = error.userMessage }
        }
    }
}

struct SearchField: View {
    @Binding var text: String
    var placeholder: String

    var body: some View {
        HStack(spacing: 9) {
            Image(systemName: "magnifyingglass")
                .foregroundStyle(AppTheme.textFaint)
            TextField(placeholder, text: $text)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .accessibilityLabel(placeholder)
                .foregroundStyle(AppTheme.text)
                .submitLabel(.search)
            if !text.isEmpty {
                Button {
                    text = ""
                } label: {
                    Image(systemName: "xmark.circle.fill")
                        .foregroundStyle(AppTheme.textFaint)
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Clear search")
            }
        }
        .padding(.horizontal, 14)
        .frame(height: 46)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 15, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }
}

struct FilterChip: View {
    let title: String
    let selected: Bool
    var symbol: String?
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 4) {
                if let symbol {
                    Image(systemName: symbol).font(.system(size: 10, weight: .bold))
                }
                Text(title)
                    .font(.caption.weight(.semibold))
            }
            .foregroundStyle(selected ? Color(hex: 0x06201B) : AppTheme.textMuted)
            .padding(.horizontal, 12)
            .frame(height: 32)
            .background(selected ? AppTheme.accent : AppTheme.surface, in: Capsule())
            .overlay {
                if !selected { Capsule().strokeBorder(AppTheme.stroke, lineWidth: 1) }
            }
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

struct MediaCard: View {
    let item: LibraryItem

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            ZStack(alignment: .topLeading) {
                PosterImage(path: item.poster, title: item.title)
                HStack(spacing: 4) {
                    Text(item.serviceName)
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(AppTheme.text)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 4)
                        .background(.ultraThinMaterial, in: Capsule())
                    if item.kind.isArr && !item.monitored {
                        Image(systemName: "eye.slash.fill")
                            .font(.system(size: 9, weight: .bold))
                            .foregroundStyle(AppTheme.textMuted)
                            .padding(5)
                            .background(.ultraThinMaterial, in: Circle())
                    }
                }
                .padding(7)
                VStack {
                    Spacer()
                    HStack {
                        if isUnreleased {
                            Badge(text: "Unreleased", tone: .accent)
                        } else if (item.stats.missing ?? 0) > 0 {
                            Badge(
                                text: item.kind == .movie ? "Missing" : "\((item.stats.missing ?? 0)) missing",
                                tone: .warning
                            )
                        } else if item.hasFile == true {
                            Badge(text: "On disk", tone: .success)
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(7)
                }
            }
            Text(item.title)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(AppTheme.text)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
            Text(meta)
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .lineLimit(1)
        }
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(item.title), \(meta)")
    }

    private var meta: String {
        switch item.kind {
        case .series:
            return [item.year.map(String.init), "\(item.stats.have ?? 0)/\(item.stats.total ?? 0) eps"]
                .compactMap { $0 }
                .joined(separator: " · ")
        case .movie:
            return [item.year.map(String.init), item.quality]
                .compactMap { $0 }
                .joined(separator: " · ")
        case .book, .audiobook:
            return [item.author, item.year.map(String.init), item.quality]
                .compactMap { $0 }
                .joined(separator: " · ")
        }
    }

    private var isUnreleased: Bool {
        Format.isUnreleased(item.releaseDate, hasFile: item.hasFile == true)
    }
}

func isCancelled(_ error: Error) -> Bool {
    if let api = error as? APIError, case .cancelled = api { return true }
    return error is CancellationError
}

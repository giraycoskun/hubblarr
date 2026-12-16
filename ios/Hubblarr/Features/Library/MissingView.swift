import SwiftUI

struct MissingView: View {
    @Environment(AppState.self) private var app
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    @State private var items: [LibraryItem] = []
    @State private var filter: MediaFilter = .all
    @State private var loading = true
    @State private var loadingMore = false
    @State private var total = 0
    @State private var page = 1
    @State private var hasMore = false
    @State private var error: String?
    @State private var serviceErrors: [ServiceError] = []

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                PageHeader(
                    eyebrow: "Attention",
                    title: "Missing",
                    subtitle: total > 0 ? "\(total.formatted()) tracked titles still need files" : "Everything tracked is on disk"
                )

                if app.isOffline { OfflineBanner() }
                HStack(spacing: 8) {
                    ForEach(MediaFilter.allCases, id: \.self) { option in
                        FilterChip(title: option.label, selected: filter == option) {
                            filter = option
                        }
                    }
                    Spacer()
                }
                if let error {
                    ErrorBanner(message: error) { Task { await reload() } }
                }
                ForEach(serviceErrors) { item in
                    ErrorBanner(message: "\(item.serviceName): \(item.message)")
                }

                if loading && items.isEmpty {
                    ProgressView().tint(AppTheme.accent).frame(maxWidth: .infinity).padding(.vertical, 40)
                } else if items.isEmpty {
                    EmptyStateView(
                        symbol: "checkmark.seal",
                        title: "Nothing missing",
                        message: "Every monitored title in the current filter has a file."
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
                        ProgressView().tint(AppTheme.accent).frame(maxWidth: .infinity).padding(.vertical, 12)
                    }
                }
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 24)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("Missing")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await reload() }
        .task(id: "\(filter.rawValue)-\(app.libraryRevision)") { await reload() }
    }

    private var posterColumns: [GridItem] {
        let count = horizontalSizeClass == .regular ? 4 : (dynamicTypeSize.isAccessibilitySize ? 1 : 2)
        return Array(repeating: GridItem(.flexible(), spacing: 13), count: count)
    }

    private func reload() async {
        if loading { return }
        loading = true
        error = nil
        do {
            let response = try await app.client.library(
                LibraryQuery(type: filter.rawValue, missing: true, page: 1, pageSize: 30)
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
        loading = false
    }

    private func loadMore() async {
        guard hasMore, !loadingMore, !loading else { return }
        loadingMore = true
        defer { loadingMore = false }
        do {
            let response = try await app.client.library(
                LibraryQuery(type: filter.rawValue, missing: true, page: page + 1, pageSize: 30)
            )
            let existing = Set(items.map(\.id))
            items.append(contentsOf: response.items.filter { !existing.contains($0.id) })
            total = response.total
            page = response.page
            hasMore = response.page * response.pageSize < response.total
        } catch {
            if !isCancelled(error) { self.error = error.userMessage }
        }
    }
}

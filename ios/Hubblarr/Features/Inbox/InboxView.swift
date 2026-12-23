import SwiftUI

struct InboxView: View {
    private enum Filter: String, CaseIterable {
        case all
        case unread

        var label: String {
            switch self {
            case .all: "All"
            case .unread: "Unread"
            }
        }
    }

    @Environment(AppState.self) private var app

    @State private var data: NotificationsData?
    @State private var loading = true
    @State private var error: String?
    @State private var filter: Filter = .all
    @State private var markingAll = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                PageHeader(
                    eyebrow: "Inbox",
                    title: "Notifications",
                    subtitle: subtitle
                ) {
                    Button {
                        app.morePath.append(AppRoute.notificationSettings)
                    } label: {
                        Image(systemName: "gearshape")
                    }
                    .buttonStyle(IconButtonStyle())
                    .accessibilityLabel("Notification settings")
                }

                if app.isOffline { OfflineBanner() }
                if let error { ErrorBanner(message: error) { Task { await load() } } }

                HStack(spacing: 8) {
                    ForEach(Filter.allCases, id: \.self) { option in
                        FilterChip(
                            title: option == .unread && app.unreadCount > 0 ? "Unread \(app.unreadCount)" : option.label,
                            selected: filter == option
                        ) {
                            filter = option
                        }
                    }
                    Spacer()
                    Button {
                        Task { await markAll() }
                    } label: {
                        if markingAll {
                            ProgressView()
                        } else {
                            Text("Mark all read")
                        }
                    }
                    .buttonStyle(GhostButtonStyle())
                    .disabled(app.unreadCount == 0 || markingAll)
                }

                if loading && data == nil {
                    LoadingCard(height: 90)
                    LoadingCard(height: 90)
                } else if items.isEmpty {
                    EmptyStateView(
                        symbol: filter == .unread ? "bell" : "bell.badge",
                        title: filter == .unread ? "No unread notifications" : "No notifications yet",
                        message: filter == .unread
                            ? "Everything is read. Library changes from Sonarr and Radarr, service health problems and test events appear here."
                            : "The gateway checks every enabled service for access or health problems and watches Sonarr and Radarr libraries. Those events land here and can trigger local alerts."
                    )
                    .card()
                } else {
                    VStack(spacing: 0) {
                        ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                            Button {
                                open(item)
                            } label: {
                                NotificationRow(item: item)
                            }
                            .buttonStyle(.plain)
                            if index < items.count - 1 {
                                GlassDivider().padding(.leading, 55)
                            }
                        }
                    }
                    .card(padding: 0)
                }
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 26)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("Inbox")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task {
            await load()
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(30))
                guard !Task.isCancelled else { break }
                if app.selectedTab == .more { await load() }
            }
        }
    }

    private var items: [NotificationItem] {
        (data?.items ?? []).filter { filter == .all || $0.isUnread }
    }

    private var subtitle: String {
        if loading && data == nil { return "Loading alerts…" }
        let unread = data?.unread ?? app.unreadCount
        return unread > 0 ? "\(unread) unread alert\(unread == 1 ? "" : "s") from your stack" : "You are all caught up"
    }

    private func load() async {
        loading = true
        error = nil
        do {
            let result = try await app.client.notifications(limit: 100)
            guard !Task.isCancelled else { return }
            data = result
            app.updateUnreadCount(result.unread)
        } catch {
            if !isCancelled(error) {
                self.error = error.userMessage
                app.handleAPIError(error)
            }
        }
        loading = false
    }

    private func open(_ item: NotificationItem) {
        if item.isUnread {
            Task {
                do {
                    let response = try await app.client.markNotificationRead(id: item.id)
                    app.updateUnreadCount(response.unread)
                    if let data {
                        let updated = data.items.map { existing in
                            existing.id == item.id
                                ? NotificationItem(
                                    id: existing.id, serviceId: existing.serviceId,
                                    serviceName: existing.serviceName, eventType: existing.eventType,
                                    category: existing.category, title: existing.title, body: existing.body,
                                    url: existing.url, readAt: ISO8601DateFormatter().string(from: Date()),
                                    createdAt: existing.createdAt
                                )
                                : existing
                        }
                        self.data = NotificationsData(items: updated, unread: response.unread, preferences: data.preferences)
                    }
                } catch {
                    app.showToast(error.userMessage, tone: .error)
                }
            }
        }
        if let url = URL(string: item.url) {
            app.open(url: url)
        }
    }

    private func markAll() async {
        markingAll = true
        defer { markingAll = false }
        do {
            let response = try await app.client.markAllNotificationsRead()
            app.showToast("Marked \(response.updated ?? 0) notifications as read", tone: .success)
            await load()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }
}

private struct NotificationRow: View {
    let item: NotificationItem

    var body: some View {
        HStack(alignment: .top, spacing: 11) {
            Image(systemName: item.displaySymbol)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(tint)
                .frame(width: 34, height: 34)
                .background(tint.opacity(0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                HStack(alignment: .top, spacing: 6) {
                    Text(item.title)
                        .font(.subheadline.weight(item.isUnread ? .semibold : .regular))
                        .foregroundStyle(AppTheme.text)
                        .multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    if item.isUnread {
                        Circle()
                            .fill(AppTheme.accent)
                            .frame(width: 7, height: 7)
                            .padding(.top, 5)
                    }
                }
                Text(item.body)
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                    .multilineTextAlignment(.leading)
                    .lineLimit(3)
                Text(meta)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .padding(.top, 1)
            }
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 11)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("notification-\(item.id)")
        .accessibilityValue(item.isUnread ? "Unread" : "Read")
    }

    private var tint: Color {
        let text = "\(item.eventType) \(item.title)".lowercased()
        switch item.category {
        case .library:
            if text.contains("upgrad") { return AppTheme.accent }
            if text.contains("delete") || text.contains("remove") { return AppTheme.warning }
            return AppTheme.accent
        case .health:
            if text.contains("restor") || text.contains("recover") { return AppTheme.success }
            return AppTheme.warning
        case .test:
            return AppTheme.indigo
        }
    }

    private var meta: String {
        [item.category.label, item.serviceName, Format.relative(item.createdAt)]
            .compactMap { $0 }
            .joined(separator: " · ")
    }
}

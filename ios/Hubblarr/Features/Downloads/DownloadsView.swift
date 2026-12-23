import SwiftUI

struct DownloadsView: View {
    private enum Filter: String, CaseIterable {
        case all
        case downloading
        case seeding
        case queued
        case paused
        case error

        var label: String {
            switch self {
            case .all: "All"
            case .downloading: "Downloading"
            case .seeding: "Seeding"
            case .queued: "Queued"
            case .paused: "Paused"
            case .error: "Error"
            }
        }
    }

    @Environment(AppState.self) private var app

    @State private var data: DownloadsData?
    @State private var loading = true
    @State private var error: String?
    @State private var filter: Filter = .all
    @State private var actingOn: String?
    @State private var pendingDelete: QueueItem?
    @State private var deleteFiles = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(
                    eyebrow: "Live",
                    title: "Downloads",
                    subtitle: headerSubtitle
                ) {
                    Button {
                        Task { await load(silent: false) }
                    } label: {
                        Image(systemName: "arrow.clockwise")
                    }
                    .buttonStyle(IconButtonStyle())
                    .accessibilityLabel("Refresh downloads")
                }

                if app.isOffline { OfflineBanner() }
                if let error { ErrorBanner(message: error) { Task { await load(silent: false) } } }
                ForEach(data?.errors ?? []) { item in
                    ErrorBanner(message: "\(item.serviceName): \(item.message)")
                }

                if loading && data == nil {
                    LoadingCard(height: 150)
                    LoadingCard(height: 130)
                } else if let data {
                    if data.clients.isEmpty {
                        EmptyStateView(
                            symbol: "arrow.down.circle",
                            title: "No download clients",
                            message: "Connect qBittorrent or SABnzbd to see speeds, queues and controls here.",
                            actionTitle: "Add a download client",
                            action: { app.open(.serviceEditor(id: nil)) }
                        )
                        .card()
                    } else {
                        clients(data.clients)
                        queue(data)
                    }
                }
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 26)
        }
        .scrollIndicators(.hidden)
        .refreshable { await load(silent: false) }
        .toolbar(.hidden, for: .navigationBar)
        .task {
            await load(silent: false)
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(5))
                guard !Task.isCancelled else { break }
                if app.selectedTab == .downloads { await load(silent: true) }
            }
        }
        .sheet(item: $pendingDelete) { item in
            RemoveDownloadSheet(item: item, deleteFiles: $deleteFiles) {
                Task { await remove(item, deleteFiles: deleteFiles) }
            }
            .environment(app)
        }
    }

    private var headerSubtitle: String {
        guard let data else { return "Queues, speeds and controls" }
        let active = data.clients.reduce(0) { $0 + $1.active }
        return "\(data.items.count) items · \(active) active · refreshed \(Format.time(data.generatedAt))"
    }

    private func clients(_ clients: [DownloadSummary]) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 280), spacing: 12)], spacing: 12) {
            ForEach(clients) { client in
                ClientCard(
                    client: client,
                    busy: actingOn == client.serviceId,
                    onPause: { Task { await clientAction(client, action: "pause") } },
                    onResume: { Task { await clientAction(client, action: "resume") } }
                )
            }
        }
    }

    private func queue(_ data: DownloadsData) -> some View {
        let filtered = data.items.filter { item in
            switch filter {
            case .all: true
            case .downloading: item.status == .downloading || item.status == .checking
            case .seeding: item.status == .seeding
            case .queued: item.status == .queued
            case .paused: item.status == .paused
            case .error: item.status == .error
            }
        }

        return VStack(alignment: .leading, spacing: 10) {
            SectionHeader("Queue") {
                Menu {
                    ForEach(Filter.allCases, id: \.self) { option in
                        let count = count(for: option, in: data.items)
                        Button {
                            filter = option
                        } label: {
                            if option == filter {
                                Label("\(option.label) \(count)", systemImage: "checkmark")
                            } else {
                                Text("\(option.label) \(count)")
                            }
                        }
                    }
                } label: {
                    HStack(spacing: 6) {
                        Image(systemName: "line.3.horizontal.decrease.circle")
                            .font(.system(size: 11, weight: .bold))
                        Text(filter == .all ? "Filter · All" : "Filter · \(filter.label)")
                            .font(.caption.weight(.semibold))
                            .lineLimit(1)
                        Image(systemName: "chevron.down")
                            .font(.system(size: 9, weight: .bold))
                    }
                    .foregroundStyle(filter == .all ? AppTheme.textMuted : AppTheme.accent)
                    .padding(.horizontal, 12)
                    .frame(minHeight: 40)
                    .background(
                        filter == .all ? AppTheme.surface : AppTheme.accent.opacity(0.09),
                        in: Capsule()
                    )
                    .overlay {
                        Capsule().strokeBorder(
                            filter == .all ? AppTheme.stroke : AppTheme.accent.opacity(0.3),
                            lineWidth: 1
                        )
                    }
                }
                .accessibilityLabel("Filter queue")
                .accessibilityValue(filter.label)
            }

            if filtered.isEmpty {
                HStack(spacing: 9) {
                    Image(systemName: "checkmark.circle")
                        .foregroundStyle(AppTheme.success)
                    Text(filter == .all ? "Queues are empty. Everything is caught up." : "Nothing in this status.")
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
                LazyVStack(spacing: 10) {
                    ForEach(filtered) { item in
                        QueueRow(
                            item: item,
                            busy: actingOn == item.id,
                            onPauseResume: {
                                Task {
                                    await itemAction(
                                        item,
                                        action: item.status == .paused ? "resume" : "pause"
                                    )
                                }
                            },
                            onDelete: {
                                deleteFiles = false
                                pendingDelete = item
                            },
                            onRecheck: {
                                guard item.serviceType == .qbittorrent else { return nil }
                                return { Task { await itemAction(item, action: "recheck") } }
                            }(),
                            onReannounce: {
                                guard item.serviceType == .qbittorrent else { return nil }
                                return { Task { await itemAction(item, action: "reannounce") } }
                            }()
                        )
                    }
                }
            }
            Text("Status counts come from the download clients. A stalled item is not the same as a failed one.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .padding(.horizontal, 4)
        }
    }

    private func count(for filter: Filter, in items: [QueueItem]) -> Int {
        switch filter {
        case .all: items.count
        case .downloading: items.filter { $0.status == .downloading || $0.status == .checking }.count
        case .seeding: items.filter { $0.status == .seeding }.count
        case .queued: items.filter { $0.status == .queued }.count
        case .paused: items.filter { $0.status == .paused }.count
        case .error: items.filter { $0.status == .error }.count
        }
    }

    private func load(silent: Bool) async {
        if !silent { loading = true }
        error = nil
        do {
            let result = try await app.client.downloads()
            guard !Task.isCancelled else { return }
            data = result
        } catch {
            if !isCancelled(error) {
                self.error = data == nil ? error.userMessage : "Some download data may be stale."
                app.handleAPIError(error)
            }
        }
        loading = false
    }

    private func clientAction(_ client: DownloadSummary, action: String) async {
        actingOn = client.serviceId
        defer { actingOn = nil }
        do {
            let outcome = try await app.client.downloadAction(serviceId: client.serviceId, action: action, all: true)
            app.showToast(outcome.message, tone: .success)
            await load(silent: true)
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func itemAction(_ item: QueueItem, action: String) async {
        actingOn = item.id
        defer { actingOn = nil }
        do {
            let outcome = try await app.client.downloadAction(
                serviceId: item.serviceId,
                action: action,
                hashes: [item.upstreamId]
            )
            app.showToast(outcome.message, tone: .success)
            await load(silent: true)
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func remove(_ item: QueueItem, deleteFiles: Bool) async {
        actingOn = item.id
        defer { actingOn = nil }
        do {
            let outcome = try await app.client.downloadAction(
                serviceId: item.serviceId,
                action: "delete",
                hashes: [item.upstreamId],
                deleteFiles: deleteFiles
            )
            app.showToast(outcome.message, tone: .success)
            pendingDelete = nil
            await load(silent: true)
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }
}

private struct ClientCard: View {
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    let client: DownloadSummary
    let busy: Bool
    let onPause: () -> Void
    let onResume: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                ServiceIcon(type: client.serviceType, size: 32)
                VStack(alignment: .leading, spacing: 1) {
                    Text(client.serviceName)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                    Text(client.serviceType.meta.hint)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                }
                Spacer()
                HStack(spacing: 5) {
                    Button(action: onPause) {
                        Image(systemName: "pause.fill")
                    }
                    .buttonStyle(IconButtonStyle(size: 32))
                    .disabled(busy)
                    .accessibilityLabel("Pause all \(client.serviceName) downloads")
                    Button(action: onResume) {
                        Image(systemName: "play.fill")
                    }
                    .buttonStyle(IconButtonStyle(size: 32))
                    .disabled(busy)
                    .accessibilityLabel("Resume all \(client.serviceName) downloads")
                }
            }
            if dynamicTypeSize.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 8) {
                    speed("Down", Format.bps(client.downloadBps), "arrow.down")
                    speed("Up", Format.bps(client.uploadBps), "arrow.up")
                    if let free = client.freeBytes {
                        speed("Free", Format.bytes(free), "internaldrive")
                    }
                }
            } else {
                HStack(spacing: 18) {
                    speed("Down", Format.bps(client.downloadBps), "arrow.down")
                    speed("Up", Format.bps(client.uploadBps), "arrow.up")
                    if let free = client.freeBytes {
                        speed("Free", Format.bytes(free), "internaldrive")
                    }
                }
            }
            Text(summary)
                .font(.caption2)
                .foregroundStyle(AppTheme.textMuted)
                .monospacedDigit()
        }
        .card(padding: 14)
    }

    private var summary: String {
        [
            "\(client.active) active",
            client.queued > 0 ? "\(client.queued) queued" : nil,
            client.paused > 0 ? "\(client.paused) paused" : nil
        ]
        .compactMap { $0 }
        .joined(separator: " · ")
    }

    private func speed(_ label: String, _ value: String, _ symbol: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 3) {
                Image(systemName: symbol).font(.system(size: 8, weight: .bold))
                Text(label.uppercased())
            }
            .font(.system(size: 8, weight: .bold))
            .foregroundStyle(AppTheme.textFaint)
            Text(value)
                .font(.footnote.weight(.bold))
                .foregroundStyle(AppTheme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }
}

private struct QueueRow: View {
    let item: QueueItem
    let busy: Bool
    let onPauseResume: () -> Void
    let onDelete: () -> Void
    let onRecheck: (() -> Void)?
    let onReannounce: (() -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.name)
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                        .lineLimit(2)
                    Text(meta)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textMuted)
                        .lineLimit(1)
                }
                Spacer(minLength: 6)
                QueueBadge(status: item.status)
            }
            ProgressBar(
                value: item.progress,
                tone: item.status == .error ? AppTheme.danger : item.status == .paused ? AppTheme.warning : AppTheme.accent
            )
            HStack(spacing: 8) {
                Text("\(Format.bytes(item.sizeBytes)) · \(Format.percent(item.progress))")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                Spacer()
                Text("\(item.speedBps.map { Format.bps($0) } ?? "—") · ETA \(Format.eta(item.etaSeconds))")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                if !busy {
                    Menu {
                        Button {
                            onPauseResume()
                        } label: {
                            Label(item.status == .paused ? "Resume" : "Pause", systemImage: item.status == .paused ? "play" : "pause")
                        }
                        if let onRecheck {
                            Button { onRecheck() } label: { Label("Recheck", systemImage: "arrow.triangle.2.circlepath") }
                        }
                        if let onReannounce {
                            Button { onReannounce() } label: { Label("Reannounce", systemImage: "antenna.radiowaves.left.and.right") }
                        }
                        Divider()
                        Button(role: .destructive) {
                            onDelete()
                        } label: {
                            Label("Remove", systemImage: "trash")
                        }
                    } label: {
                        Image(systemName: "ellipsis")
                            .font(.system(size: 14, weight: .bold))
                            .foregroundStyle(AppTheme.textMuted)
                            .frame(width: 30, height: 26)
                            .background(AppTheme.backgroundLift, in: Capsule())
                    }
                    .accessibilityIdentifier("queue-actions-\(item.id)")
                    .accessibilityLabel("Actions for \(item.name)")
                } else {
                    ProgressView().tint(AppTheme.accent)
                }
            }
        }
        .padding(13)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 17, style: .continuous)
                .strokeBorder(item.status == .error ? AppTheme.danger.opacity(0.28) : AppTheme.stroke, lineWidth: 1)
        }
        .accessibilityElement(children: .combine)
    }

    private var meta: String {
        let detail = item.detail?.trimmingCharacters(in: .whitespacesAndNewlines)
        let extraDetail = detail?.caseInsensitiveCompare(item.status.label) == .orderedSame ? nil : detail
        return [item.serviceName, item.category, extraDetail].compactMap { $0 }.joined(separator: " · ")
    }
}

private struct RemoveDownloadSheet: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    let item: QueueItem
    @Binding var deleteFiles: Bool
    let onRemove: () -> Void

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
                        Text("Remove download?")
                            .font(.headline)
                            .foregroundStyle(AppTheme.text)
                        Text("“\(item.name)” will be removed from \(item.serviceName).")
                            .font(.caption)
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(3)
                    }
                }
                Toggle(isOn: $deleteFiles) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Also delete downloaded files")
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(AppTheme.text)
                        Text("Off by default. This cannot be undone.")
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
                Spacer()
                Button {
                    dismiss()
                    onRemove()
                } label: {
                    Text(deleteFiles ? "Remove and delete files" : "Remove download")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(DestructiveFullButtonStyle())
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
}

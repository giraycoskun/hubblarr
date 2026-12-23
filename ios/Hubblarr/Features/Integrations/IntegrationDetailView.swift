import SwiftUI

struct IntegrationDetailView: View {
    @Environment(AppState.self) private var app

    let serviceId: String

    @State private var data: IntegrationData?
    @State private var loading = true
    @State private var error: String?
    @State private var actingOn: String?
    @State private var pendingDecline: IntegrationItem?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if app.isOffline { OfflineBanner() }
                if loading && data == nil {
                    LoadingCard(height: 120)
                    LoadingCard(height: 160)
                } else if let data {
                    header(data)
                    if let error {
                        ErrorBanner(message: friendlyFailure(error, name: data.service.name)) {
                            Task { await load() }
                        }
                    }
                    if data.health.status != .ok {
                        outageCard(
                            data,
                            message: friendlyFailure(
                                data.health.message ?? "The integration could not be reached.",
                                name: data.service.name
                            ),
                            raw: data.health.message ?? "The integration could not be reached."
                        )
                    }
                    if !data.metrics.isEmpty {
                        LazyVGrid(
                            columns: [GridItem(.flexible(), spacing: 9), GridItem(.flexible(), spacing: 9)],
                            spacing: 9
                        ) {
                            ForEach(data.metrics) { metric in
                                metricTile(metric)
                            }
                        }
                    }
                    ForEach(data.sections) { section in
                        sectionView(section, data: data)
                    }
                    if data.health.status == .ok && data.sections.isEmpty {
                        EmptyStateView(
                            symbol: "sparkles",
                            title: "No integration data",
                            message: "The service responded but did not return any showcase data."
                        )
                        .card()
                    }
                    if let generated = Format.parseDate(data.generatedAt) {
                        Text(data.stale == true
                            ? "Last successful snapshot \(generated.formatted(date: .omitted, time: .shortened))"
                            : "Updated \(generated.formatted(date: .omitted, time: .shortened)) · \(data.health.latencyMs.map { "\($0) ms" } ?? "no latency")")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                            .frame(maxWidth: .infinity)
                    }
                } else if let error {
                    unavailableCard(error)
                }
            }
            .contentMaxWidth(760)
            .screenPadding()
            .padding(.bottom, 26)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle(data?.service.name ?? "Integration")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        .confirmationDialog(
            "Decline \(pendingDecline?.title ?? "request")?",
            isPresented: Binding(
                get: { pendingDecline != nil },
                set: { if !$0 { pendingDecline = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("Decline request", role: .destructive) {
                if let item = pendingDecline, let id = item.id {
                    Task {
                        await perform(id: id, action: .decline, key: item.identity)
                        pendingDecline = nil
                    }
                }
            }
            Button("Cancel", role: .cancel) { pendingDecline = nil }
        } message: {
            Text("Seerr will mark this request as declined. The requester is not automatically notified from this screen.")
        }
    }

    private func header(_ data: IntegrationData) -> some View {
        let canApprove = app.canManageHousehold && data.service.type == .seerr
        let meta = [
            [data.health.appName, data.health.displayVersion].compactMap { $0 }.joined(separator: " "),
            (data.details ?? []).joined(separator: " · ")
        ]
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
        return HStack(alignment: .top, spacing: 12) {
            ServiceIcon(type: data.service.type, size: 44)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .center, spacing: 8) {
                    Text(data.service.name)
                        .font(.system(.title2, design: .rounded).weight(.bold))
                        .foregroundStyle(AppTheme.text)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                    Spacer(minLength: 4)
                    HStack(spacing: 8) {
                        if app.canManageHousehold {
                            NavigationLink(value: AppRoute.serviceEditor(id: serviceId)) {
                                Image(systemName: "slider.horizontal.3")
                            }
                            .buttonStyle(IconButtonStyle())
                            .accessibilityLabel("Edit connection")
                        }
                        if let url = URL(string: data.service.baseUrl), !data.service.baseUrl.isEmpty {
                            Link(destination: url) {
                                Image(systemName: "arrow.up.right.square")
                            }
                            .buttonStyle(IconButtonStyle())
                            .accessibilityLabel("Open \(data.service.name) in Safari")
                        }
                    }
                }
                if !meta.isEmpty {
                    Text(meta)
                        .font(.caption)
                        .foregroundStyle(AppTheme.textMuted)
                        .lineLimit(2)
                }
                HStack(spacing: 8) {
                    StatusDot(status: data.health.status, label: data.health.status == .ok ? "Online" : "Needs attention")
                    Badge(
                        text: canApprove ? "Owner approvals" : "Read-only",
                        tone: canApprove ? .accent : .muted
                    )
                }
            }
        }
        .card(padding: 16)
    }

    private func metricTile(_ metric: OverviewStat) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(metric.label.uppercased())
                .font(.system(size: 9, weight: .bold))
                .tracking(0.4)
                .foregroundStyle(AppTheme.textFaint)
                .lineLimit(1)
            Text(metric.value)
                .font(.system(.title3, design: .rounded).weight(.bold))
                .foregroundStyle(AppTheme.text)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 15, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }

    @ViewBuilder
    private func sectionView(_ section: IntegrationSection, data: IntegrationData) -> some View {
        let variant = section.variant ?? .list
        let total = max(section.total ?? section.items.count, section.items.count)
        let hasMore = total > section.items.count
        VStack(alignment: .leading, spacing: 8) {
            SectionHeader(section.title) {
                if hasMore {
                    Text("Showing \(section.items.count) of \(total)")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textMuted)
                        .monospacedDigit()
                }
            }
            if section.items.isEmpty {
                HStack(spacing: 8) {
                    Image(systemName: "checkmark.circle")
                        .foregroundStyle(AppTheme.success)
                    Text(section.empty ?? "Nothing to show here.")
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.textMuted)
                }
                .padding(15)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
                .overlay {
                    RoundedRectangle(cornerRadius: 17, style: .continuous)
                        .strokeBorder(AppTheme.stroke, lineWidth: 1)
                }
            } else {
                switch variant {
                case .alerts:
                    VStack(spacing: 8) {
                        ForEach(Array(section.items.enumerated()), id: \.offset) { _, item in
                            IntegrationAlertRow(item: item)
                        }
                    }
                case .requests:
                    VStack(spacing: 8) {
                        ForEach(Array(section.items.enumerated()), id: \.offset) { _, item in
                            IntegrationRequestCard(
                                item: item,
                                canAct: app.canManageHousehold,
                                busy: actingOn == item.identity
                            ) { action in
                                if action.action == .decline {
                                    pendingDecline = item
                                } else if let id = item.id {
                                    Task { await perform(id: id, action: .approve, key: item.identity) }
                                }
                            }
                        }
                    }
                case .cards:
                    VStack(spacing: 9) {
                        ForEach(Array(section.items.enumerated()), id: \.offset) { _, item in
                            IntegrationInfoCard(item: item)
                        }
                    }
                case .progress, .list:
                    VStack(spacing: 0) {
                        ForEach(Array(section.items.enumerated()), id: \.offset) { index, item in
                            if variant == .progress {
                                IntegrationProgressRow(item: item)
                            } else {
                                IntegrationListRow(item: item)
                            }
                            if index < section.items.count - 1 {
                                GlassDivider().padding(.leading, 14)
                            }
                        }
                    }
                    .card(padding: 0)
                }
            }
            if hasMore, app.canManageHousehold,
               let url = URL(string: data.service.baseUrl), !data.service.baseUrl.isEmpty {
                Link(destination: url) {
                    HStack(spacing: 4) {
                        Text("Open \(data.service.name) for all")
                        Image(systemName: "arrow.up.right")
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.accent)
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
    }

    private func outageCard(_ data: IntegrationData, message: String, raw: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ErrorBanner(message: message) { Task { await load() } }
            if app.canManageHousehold {
                NavigationLink(value: AppRoute.serviceEditor(id: serviceId)) {
                    Label("Edit connection", systemImage: "slider.horizontal.3")
                }
                .buttonStyle(SecondaryButtonStyle())
            }
            if data.stale == true {
                Text("Showing the last successful snapshot. Values may be out of date.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
            }
            if app.canManageHousehold {
                DisclosureGroup("Technical details") {
                    Text(raw)
                        .font(.caption2.monospaced())
                        .foregroundStyle(AppTheme.textMuted)
                        .textSelection(.enabled)
                        .padding(.top, 4)
                }
                .font(.caption)
                .tint(AppTheme.textMuted)
            }
        }
        .padding(12)
        .background(AppTheme.danger.opacity(0.045), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .strokeBorder(AppTheme.danger.opacity(0.18), lineWidth: 1)
        }
    }

    private func unavailableCard(_ raw: String) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            ErrorBanner(message: friendlyFailure(raw, name: "this integration")) { Task { await load() } }
            if app.canManageHousehold {
                NavigationLink(value: AppRoute.serviceEditor(id: serviceId)) {
                    Label("Edit connection", systemImage: "slider.horizontal.3")
                }
                .buttonStyle(SecondaryButtonStyle())
                DisclosureGroup("Technical details") {
                    Text(raw)
                        .font(.caption2.monospaced())
                        .foregroundStyle(AppTheme.textMuted)
                        .textSelection(.enabled)
                        .padding(.top, 4)
                }
                .font(.caption)
                .tint(AppTheme.textMuted)
            }
        }
        .padding(12)
        .background(AppTheme.danger.opacity(0.045), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .strokeBorder(AppTheme.danger.opacity(0.18), lineWidth: 1)
        }
    }

    private func load() async {
        loading = true
        error = nil
        do {
            data = try await app.client.integration(serviceId: serviceId)
        } catch {
            if !isCancelled(error) {
                self.error = error.userMessage
                app.handleAPIError(error)
            }
        }
        loading = false
    }

    private func perform(id: String, action: IntegrationActionKind, key: String) async {
        guard actingOn == nil else { return }
        actingOn = key
        defer { actingOn = nil }
        do {
            let outcome = try await app.client.integrationRequestAction(
                serviceId: serviceId,
                requestId: id,
                action: action
            )
            app.showToast(outcome.message, tone: .success)
            await load()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }
}

private func friendlyFailure(_ message: String, name: String) -> String {
    let detail = message.lowercased()
    let connectivity = ["econnrefused", "enotfound", "etimedout", "fetch failed", "network", "socket", "connect", "reach"]
    if connectivity.contains(where: { detail.contains($0) }) {
        return "Can’t reach \(name) from the gateway. Check that it is running and that its server URL is reachable."
    }
    let trimmed = message.trimmingCharacters(in: .whitespacesAndNewlines)
    return trimmed.isEmpty ? "Can’t load \(name) right now." : trimmed
}

private func integrationToneColor(_ tone: IntegrationTone?) -> Color {
    switch tone ?? .info {
    case .ok: AppTheme.success
    case .warn: AppTheme.warning
    case .error: AppTheme.danger
    case .info: AppTheme.indigo
    }
}

private func integrationBadgeTone(_ tone: IntegrationTone?) -> BadgeTone {
    switch tone ?? .info {
    case .ok: .success
    case .warn: .warning
    case .error: .danger
    case .info: .accent
    }
}

private struct IntegrationStatusBadge: View {
    let text: String
    let tone: IntegrationTone?

    var body: some View {
        Badge(text: text, tone: integrationBadgeTone(tone))
    }
}

private struct IntegrationListRow: View {
    let item: IntegrationItem

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(2)
                if let subtitle = item.subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textMuted)
                        .lineLimit(2)
                }
            }
            Spacer(minLength: 6)
            VStack(alignment: .trailing, spacing: 4) {
                if let status = item.status, !status.isEmpty {
                    IntegrationStatusBadge(text: status, tone: item.tone)
                }
                if let meta = item.meta, !meta.isEmpty {
                    Text(meta)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .multilineTextAlignment(.trailing)
                        .lineLimit(2)
                        .monospacedDigit()
                }
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
    }
}

private struct IntegrationProgressRow: View {
    let item: IntegrationItem

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Text(item.title)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.text)
                            .lineLimit(2)
                        if let status = item.status, !status.isEmpty {
                            IntegrationStatusBadge(text: status, tone: item.tone)
                        }
                    }
                    if let subtitle = item.subtitle, !subtitle.isEmpty {
                        Text(subtitle)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 4)
                if let meta = item.meta, !meta.isEmpty {
                    Text(meta)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .multilineTextAlignment(.trailing)
                        .monospacedDigit()
                }
            }
            if let progress = item.progress {
                ProgressBar(value: max(0, min(1, progress)))
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
    }
}

private struct IntegrationAlertRow: View {
    let item: IntegrationItem

    var body: some View {
        HStack(alignment: .top, spacing: 11) {
            RoundedRectangle(cornerRadius: 2, style: .continuous)
                .fill(integrationToneColor(item.tone))
                .frame(width: 3)
            VStack(alignment: .leading, spacing: 4) {
                HStack(alignment: .firstTextBaseline, spacing: 6) {
                    Text(item.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                        .lineLimit(2)
                    if let status = item.status, !status.isEmpty {
                        IntegrationStatusBadge(text: status, tone: item.tone)
                    }
                }
                if let subtitle = item.subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .font(.caption)
                        .foregroundStyle(AppTheme.textMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 4)
            if let meta = item.meta, !meta.isEmpty {
                Text(meta)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .multilineTextAlignment(.trailing)
                    .lineLimit(2)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }
}

private struct IntegrationInfoCard: View {
    let item: IntegrationItem

    var body: some View {
        VStack(alignment: .leading, spacing: 7) {
            HStack(alignment: .top, spacing: 8) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                        .lineLimit(2)
                    if let subtitle = item.subtitle, !subtitle.isEmpty {
                        Text(subtitle)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 4)
                if let status = item.status, !status.isEmpty {
                    IntegrationStatusBadge(text: status, tone: item.tone)
                }
            }
            if let meta = item.meta, !meta.isEmpty {
                Text(meta)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .fixedSize(horizontal: false, vertical: true)
                    .monospacedDigit()
            }
            if let progress = item.progress {
                ProgressBar(value: max(0, min(1, progress)))
            }
        }
        .padding(13)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }
}

private struct IntegrationRequestCard: View {
    let item: IntegrationItem
    let canAct: Bool
    let busy: Bool
    let onAction: (IntegrationItemAction) -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 3) {
                    HStack(spacing: 6) {
                        Text(item.title)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.text)
                            .lineLimit(2)
                        if let status = item.status, !status.isEmpty {
                            IntegrationStatusBadge(text: status, tone: item.tone)
                        }
                    }
                    if let subtitle = item.subtitle, !subtitle.isEmpty {
                        Text(subtitle)
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(2)
                    }
                }
                Spacer(minLength: 4)
                if let meta = item.meta, !meta.isEmpty {
                    Text(meta)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .lineLimit(1)
                        .monospacedDigit()
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 12)

            if canAct, let actions = item.actions, !actions.isEmpty, item.id != nil {
                GlassDivider()
                if busy {
                    ProgressView()
                        .tint(AppTheme.accent)
                        .frame(maxWidth: .infinity, minHeight: 44)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 8)
                } else {
                    HStack(spacing: 8) {
                        ForEach(actions, id: \.action) { action in
                            Button {
                                onAction(action)
                            } label: {
                                Text(action.label)
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(action.action == .decline ? AppTheme.danger : AppTheme.accent)
                                    .frame(maxWidth: .infinity, minHeight: 44)
                                    .background(
                                        (action.action == .decline ? AppTheme.danger : AppTheme.accent).opacity(0.1),
                                        in: Capsule()
                                    )
                                    .overlay {
                                        Capsule()
                                            .strokeBorder(
                                                (action.action == .decline ? AppTheme.danger : AppTheme.accent).opacity(0.24),
                                                lineWidth: 1
                                            )
                                    }
                            }
                            .buttonStyle(.plain)
                            .accessibilityIdentifier("request-\(action.action.rawValue)-\(item.id ?? "")")
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                }
            }
        }
        .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }
}

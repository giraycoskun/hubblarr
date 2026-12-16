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
                    if let error { ErrorBanner(message: error) { Task { await load() } } }
                    if data.health.status != .ok {
                        ErrorBanner(message: data.health.message ?? "The integration could not be reached.") {
                            Task { await load() }
                        }
                    }
                    if !data.metrics.isEmpty {
                        LazyVGrid(columns: [GridItem(.adaptive(minimum: 105), spacing: 9)], spacing: 9) {
                            ForEach(data.metrics) { metric in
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
                        }
                    }
                    ForEach(data.sections) { section in
                        VStack(alignment: .leading, spacing: 8) {
                            SectionHeader(section.title)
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
                                VStack(spacing: 0) {
                                    ForEach(Array(section.items.enumerated()), id: \.offset) { index, item in
                                        IntegrationRow(
                                            item: item,
                                            busy: actingOn == item.identity,
                                            canAct: app.canManageHousehold,
                                            onAction: { action in
                                                if action.action == .decline {
                                                    pendingDecline = item
                                                } else if let id = item.id {
                                                    Task { await perform(id: id, action: .approve, key: item.identity) }
                                                }
                                            }
                                        )
                                        if index < section.items.count - 1 {
                                            GlassDivider().padding(.leading, 28)
                                        }
                                    }
                                }
                                .card(padding: 0)
                            }
                        }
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
                        Text("Updated \(generated.formatted(date: .omitted, time: .shortened)) · \(data.health.latencyMs.map { "\($0) ms" } ?? "no latency")")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                            .frame(maxWidth: .infinity)
                    }
                } else if let error {
                    ErrorBanner(message: error) { Task { await load() } }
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
        HStack(alignment: .top, spacing: 12) {
            ServiceIcon(type: data.service.type, size: 44)
            VStack(alignment: .leading, spacing: 4) {
                Text(data.service.name)
                    .font(.system(.title2, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.text)
                Text([data.health.appName, data.health.displayVersion].compactMap { $0 }.joined(separator: " ") )
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                HStack(spacing: 8) {
                    StatusDot(status: data.health.status, label: data.health.status == .ok ? "Online" : "Needs attention")
                    Badge(
                        text: data.service.type == .seerr ? "Approvals enabled" : "Read-only",
                        tone: data.service.type == .seerr ? .accent : .muted
                    )
                }
            }
            Spacer()
            if let url = URL(string: data.service.baseUrl), !data.service.baseUrl.isEmpty {
                Link(destination: url) {
                    Image(systemName: "arrow.up.right.square")
                }
                .buttonStyle(IconButtonStyle())
                .accessibilityLabel("Open \(data.service.name) in Safari")
            }
        }
        .card(padding: 16)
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

private struct IntegrationRow: View {
    let item: IntegrationItem
    let busy: Bool
    let canAct: Bool
    let onAction: (IntegrationItemAction) -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Circle()
                .fill(tone)
                .frame(width: 7, height: 7)
            VStack(alignment: .leading, spacing: 2) {
                Text(item.title)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(2)
                if let subtitle = item.subtitle {
                    Text(subtitle)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textMuted)
                        .lineLimit(2)
                }
            }
            Spacer(minLength: 4)
            if let meta = item.meta {
                Text(meta)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .lineLimit(1)
            }
            if canAct, let actions = item.actions, !actions.isEmpty, item.id != nil {
                if busy {
                    ProgressView().tint(AppTheme.accent)
                } else {
                    ForEach(actions, id: \.action) { action in
                        Button(action.label) {
                            onAction(action)
                        }
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(action.action == .decline ? AppTheme.danger : AppTheme.accent)
                        .padding(.horizontal, 10)
                        .frame(height: 30)
                        .background(
                            (action.action == .decline ? AppTheme.danger : AppTheme.accent).opacity(0.1),
                            in: Capsule()
                        )
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("request-\(action.action.rawValue)-\(item.id ?? "")")
                    }
                }
            }
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 11)
    }

    private var tone: Color {
        switch item.tone ?? .info {
        case .ok: AppTheme.success
        case .warn: AppTheme.warning
        case .error: AppTheme.danger
        case .info: AppTheme.textFaint
        }
    }
}

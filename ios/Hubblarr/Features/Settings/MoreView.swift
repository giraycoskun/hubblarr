import SwiftUI

struct MoreView: View {
    @Environment(AppState.self) private var app
    @Environment(\.openURL) private var openURL

    @State private var services: [ServiceSummary] = []
    @State private var loading = true
    @State private var error: String?
    @State private var signOutPresented = false
    @State private var checking: Set<String> = []
    @State private var checkGeneration = 0

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(eyebrow: "Configure", title: "More", subtitle: "Account, services, household and alerts")

                if let user = app.user {
                    NavigationLink(value: AppRoute.account) {
                        accountCard(user)
                    }
                    .buttonStyle(.plain)
                }

                if app.isOffline { OfflineBanner() }
                if let error { ErrorBanner(message: error) { Task { await load() } } }

                SectionHeader("Services") {
                    if app.canManageHousehold {
                        Button {
                            app.morePath.append(AppRoute.serviceEditor(id: nil))
                        } label: {
                            Label("Add", systemImage: "plus")
                        }
                        .buttonStyle(GhostButtonStyle())
                    }
                }
                if loading && services.isEmpty {
                    LoadingCard(height: 120)
                } else if services.isEmpty {
                    EmptyStateView(
                        symbol: "server.rack",
                        title: "No services yet",
                        message: app.canManageHousehold
                            ? "Connect the services you already run. Hubblarr talks to them directly from this gateway."
                            : "The owner has not shared any services with you yet.",
                        actionTitle: app.canManageHousehold ? "Add a service" : nil,
                        action: app.canManageHousehold ? { app.morePath.append(AppRoute.serviceEditor(id: nil)) } : nil
                    )
                    .card()
                } else {
                    VStack(alignment: .leading, spacing: 14) {
                        ForEach(ServiceGroup.allCases, id: \.rawValue) { group in
                            let groupServices = services.filter { $0.type.meta.group == group }
                            if !groupServices.isEmpty {
                                VStack(alignment: .leading, spacing: 8) {
                                    HStack(spacing: 7) {
                                        ServiceGroupIcon(group: group, size: 20)
                                        Text(group.title)
                                            .font(.caption.weight(.semibold))
                                            .foregroundStyle(AppTheme.textMuted)
                                        Spacer()
                                        Text("\(groupServices.count)")
                                            .font(.caption2.weight(.bold))
                                            .foregroundStyle(AppTheme.textFaint)
                                    }
                                    VStack(spacing: 0) {
                                        ForEach(Array(groupServices.enumerated()), id: \.element.id) { index, service in
                                            serviceHubRow(service)
                                            if index < groupServices.count - 1 {
                                                GlassDivider().padding(.leading, 54)
                                            }
                                        }
                                    }
                                    .card(padding: 0)
                                }
                            }
                        }
                    }
                }

                SectionHeader("Household")
                VStack(spacing: 0) {
                    if app.canManageHousehold {
                        NavigationLink(value: AppRoute.members) {
                            SettingsLinkRow(
                                symbol: "person.2.fill",
                                title: "Members & access",
                                subtitle: "Invite people and choose which services they can use"
                            )
                        }
                        .buttonStyle(.plain)
                        GlassDivider().padding(.leading, 54)
                    }
                    NavigationLink(value: AppRoute.notificationSettings) {
                        SettingsLinkRow(
                            symbol: "bell.badge.fill",
                            title: "Notifications",
                            subtitle: "Local alerts, inbox categories and Web Push"
                        )
                    }
                    .buttonStyle(.plain)
                }
                .card(padding: 0)

                SectionHeader("Support")
                VStack(spacing: 0) {
                    NavigationLink(value: AppRoute.about) {
                        SettingsLinkRow(
                            symbol: "info.circle.fill",
                            title: "About Hubblarr",
                            subtitle: "Version, source, SideStore and privacy"
                        )
                    }
                    .buttonStyle(.plain)
                    GlassDivider().padding(.leading, 54)
                    Button {
                        app.morePath.append(AppRoute.integrationRequest)
                    } label: {
                        SettingsLinkRow(
                            symbol: "wand.and.stars",
                            title: "Request an integration",
                            subtitle: "Tell the operator which service you need"
                        )
                    }
                    .buttonStyle(.plain)
                    if app.canManageHousehold, let adminURL = adminURL {
                        GlassDivider().padding(.leading, 54)
                        Button {
                            openURL(adminURL)
                        } label: {
                            SettingsLinkRow(
                                symbol: "shield.lefthalf.filled",
                                title: "Operator console",
                                subtitle: "Open the token-protected web console"
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
                .card(padding: 0)

                VStack(spacing: 0) {
                    Button {
                        signOutPresented = true
                    } label: {
                        HStack {
                            Image(systemName: "rectangle.portrait.and.arrow.right")
                                .foregroundStyle(AppTheme.danger)
                            Text("Sign out")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(AppTheme.danger)
                            Spacer()
                        }
                        .padding(15)
                    }
                    .buttonStyle(.plain)
                }
                .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                .overlay {
                    RoundedRectangle(cornerRadius: 18, style: .continuous)
                        .strokeBorder(AppTheme.danger.opacity(0.15), lineWidth: 1)
                }

                Text("Hubblarr \(app.appVersion) · self-hosted, no vendor account")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .frame(maxWidth: .infinity)
            }
            .contentMaxWidth()
            .screenPadding()
            .padding(.bottom, 28)
        }
        .scrollIndicators(.hidden)
        .toolbar(.hidden, for: .navigationBar)
        .refreshable { await load() }
        .task(id: app.servicesRevision) { await load() }
        .confirmationDialog("Sign out of Hubblarr?", isPresented: $signOutPresented, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) {
                Task { await app.signOut() }
            }
            Button("Sign out and forget server", role: .destructive) {
                Task { await app.signOut(forgetServer: true) }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("The gateway session is revoked on the server. The app clears its Keychain session and cached data.")
        }
    }

    private var adminURL: URL? {
        app.serverURL?.appendingPathComponent("admin")
    }

    @ViewBuilder
    private func serviceHubRow(_ service: ServiceSummary) -> some View {
        let row = ServiceRow(
            service: service,
            health: app.health(for: service.id),
            checking: checking.contains(service.id)
        )
        HStack(spacing: 0) {
            if service.type == .qbittorrent || service.type == .sabnzbd {
                Button {
                    app.selectedTab = .downloads
                } label: {
                    row
                }
                .buttonStyle(.plain)
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                NavigationLink(value: AppRoute.integration(serviceId: service.id)) {
                    row
                }
                .buttonStyle(.plain)
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if app.canManageHousehold {
                NavigationLink(value: AppRoute.serviceEditor(id: service.id)) {
                    Image(systemName: "pencil")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(AppTheme.textMuted)
                        .frame(width: 38, height: 38)
                        .background(AppTheme.surfaceRaised, in: Circle())
                        .overlay { Circle().strokeBorder(AppTheme.stroke, lineWidth: 1) }
                }
                .buttonStyle(.plain)
                .padding(.trailing, 10)
                .accessibilityLabel("Edit \(service.name)")
            }
        }
    }

    private func accountCard(_ user: PublicUser) -> some View {
        HStack(spacing: 13) {
            Avatar(initials: user.initials, size: 48)
            VStack(alignment: .leading, spacing: 3) {
                Text(user.displayName)
                    .font(.headline)
                    .foregroundStyle(AppTheme.text)
                Text("@\(user.username) · \(user.role.rawValue)")
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                HStack(spacing: 6) {
                    Image(systemName: "lock.shield.fill")
                        .font(.system(size: 9))
                    Text(app.serverURL?.host ?? "Not connected")
                        .lineLimit(1)
                    if app.deployment == .development {
                        Text("DEV")
                            .font(.system(size: 8, weight: .bold))
                            .foregroundStyle(AppTheme.warning)
                    }
                }
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
            }
            Spacer()
            Image(systemName: "chevron.right")
                .font(.system(size: 12, weight: .bold))
                .foregroundStyle(AppTheme.textFaint)
        }
        .card(padding: 16, raised: true)
    }

    private func load() async {
        loading = true
        error = nil
        do {
            services = try await app.client.services()
            loading = false
            await checkConnections()
        } catch {
            if !isCancelled(error) {
                self.error = error.userMessage
                app.handleAPIError(error)
            }
            loading = false
        }
    }

    private func checkConnections() async {
        checkGeneration += 1
        let generation = checkGeneration
        let enabled = services.filter(\.enabled)
        checking = Set(enabled.map(\.id))
        guard !enabled.isEmpty else { return }

        let client = app.client
        await withTaskGroup(of: (String, ServiceTestResult?).self) { group in
            for service in enabled {
                group.addTask {
                    (service.id, try? await client.testService(id: service.id))
                }
            }
            for await (serviceId, result) in group {
                guard generation == checkGeneration else { continue }
                if let result {
                    app.updateServiceHealth(result, for: serviceId)
                }
                checking.remove(serviceId)
            }
        }
        if generation == checkGeneration {
            checking.removeAll()
        }
    }
}

private struct ServiceRow: View {
    let service: ServiceSummary
    let health: ServiceHealth?
    let checking: Bool

    var body: some View {
        HStack(spacing: 11) {
            ServiceIcon(type: service.type, size: 34)
            VStack(alignment: .leading, spacing: 2) {
                Text(service.name)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(1)
                Text(service.type.meta.hint)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .lineLimit(1)
                status
            }
            Spacer()
            Image(systemName: "chevron.right")
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(AppTheme.textFaint)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .contentShape(Rectangle())
    }

    @ViewBuilder
    private var status: some View {
        if !service.enabled {
            StatusDot(status: .unknown, label: "Disabled")
        } else if let health {
            StatusDot(
                status: health.status,
                label: health.status == .ok
                    ? onlineLabel(health)
                    : health.message ?? "Offline"
            )
        } else if checking {
            StatusDot(status: .unknown, label: "Checking…")
        } else {
            StatusDot(status: .unknown, label: "Status unavailable")
        }
    }

    private func onlineLabel(_ health: ServiceHealth) -> String {
        var parts = [health.appName ?? service.name]
        if let version = health.displayVersion {
            parts.append(version)
        }
        return parts.joined(separator: " ")
    }
}

private struct SettingsLinkRow: View {
    let symbol: String
    let title: String
    let subtitle: String

    var body: some View {
        HStack(spacing: 11) {
            Image(systemName: symbol)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(AppTheme.accent)
                .frame(width: 34, height: 34)
                .background(AppTheme.accent.opacity(0.08), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            VStack(alignment: .leading, spacing: 1) {
                Text(title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                Text(subtitle)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .lineLimit(2)
            }
            Spacer()
            Image(systemName: "chevron.right")
                .font(.system(size: 11, weight: .bold))
                .foregroundStyle(AppTheme.textFaint)
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 11)
        .contentShape(Rectangle())
    }
}

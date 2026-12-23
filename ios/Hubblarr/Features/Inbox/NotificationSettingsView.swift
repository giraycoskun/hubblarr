import SwiftUI
import UIKit
import UserNotifications

struct NotificationSettingsView: View {
    @Environment(AppState.self) private var app
    @Environment(\.openURL) private var openURL

    @State private var preferences: [NotificationPreference] = []
    @State private var loading = true
    @State private var error: String?
    @State private var saving = false
    @State private var authorization: UNAuthorizationStatus = .notDetermined

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(
                    eyebrow: "Alerts",
                    title: "Alert delivery",
                    subtitle: "Native alerts are fetched in the background. Web Push settings below apply to the Home Screen PWA."
                )

                if app.isOffline { OfflineBanner() }
                if let error { ErrorBanner(message: error) }

                nativeAlertsCard
                if loading {
                    LoadingCard(height: 180)
                } else {
                    categoriesCard
                }
                webPushCard
            }
            .contentMaxWidth(700)
            .screenPadding()
            .padding(.bottom, 26)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("Notifications")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            authorization = await NotificationScheduler.shared.authorizationStatus()
            await load()
        }
        .onChange(of: app.localAlertsEnabled) { _, enabled in
            if !enabled {
                NotificationScheduler.shared.applyBadge(0)
            } else {
                NotificationScheduler.shared.applyBadge(app.unreadCount)
            }
        }
    }

    private var nativeAlertsCard: some View {
        VStack(alignment: .leading, spacing: 13) {
            HStack(spacing: 11) {
                Image(systemName: app.localAlertsEnabled ? "bell.badge.fill" : "bell.slash.fill")
                    .font(.system(size: 18, weight: .semibold))
                    .foregroundStyle(app.localAlertsEnabled ? AppTheme.accent : AppTheme.textFaint)
                    .frame(width: 42, height: 42)
                    .background(AppTheme.accent.opacity(app.localAlertsEnabled ? 0.1 : 0), in: Circle())
                VStack(alignment: .leading, spacing: 2) {
                    Text("Alerts on this iPhone")
                        .font(.headline)
                        .foregroundStyle(AppTheme.text)
                    Text(statusText)
                        .font(.caption)
                        .foregroundStyle(AppTheme.textMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Toggle("", isOn: Binding(
                    get: { app.localAlertsEnabled },
                    set: { value in
                        Task {
                            if value {
                                let granted = await app.enableLocalAlerts()
                                authorization = await NotificationScheduler.shared.authorizationStatus()
                                if !granted { openSettings() }
                            } else {
                                app.disableLocalAlerts()
                            }
                        }
                    }
                ))
                .labelsHidden()
                .tint(AppTheme.accent)
                .accessibilityLabel("Alerts on this iPhone")
            }

            if app.localAlertsEnabled {
                Button("Send test alert") {
                    app.sendLocalTestAlert()
                }
                .buttonStyle(GhostButtonStyle())
            }

            if authorization == .denied {
                Button("Open iOS notification settings") {
                    openSettings()
                }
                .buttonStyle(GhostButtonStyle())
            }

            Text("This self-signed build cannot use Apple Push Notification service. Hubblarr refreshes the inbox in the background and posts local alerts for library changes and server access problems when new events arrive. Timing is controlled by iOS; open the app for an immediate refresh.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .fixedSize(horizontal: false, vertical: true)
        }
        .card(padding: 16)
    }

    private var categoriesCard: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("Inbox categories")
                .font(.headline)
                .foregroundStyle(AppTheme.text)
                .padding(.bottom, 5)
            Text("Turn off a category to stop the gateway from creating those inbox entries and local alerts.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .padding(.bottom, 12)

            ForEach(Array(preferences.enumerated()), id: \.element.id) { index, preference in
                HStack(spacing: 11) {
                    Image(systemName: preference.category.symbol)
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(AppTheme.accent)
                        .frame(width: 30, height: 30)
                        .background(AppTheme.accent.opacity(0.08), in: RoundedRectangle(cornerRadius: 9, style: .continuous))
                    VStack(alignment: .leading, spacing: 1) {
                        Text(preference.category.label)
                            .font(.subheadline.weight(.medium))
                            .foregroundStyle(AppTheme.text)
                        Text(categoryHint(preference.category))
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                    }
                    Spacer()
                    Toggle("", isOn: Binding(
                        get: { preference.inApp },
                        set: { value in
                            var updated = preferences
                            updated[index] = NotificationPreference(
                                category: preference.category,
                                inApp: value,
                                push: preference.push
                            )
                            preferences = updated
                            Task { await save(updated) }
                        }
                    ))
                    .labelsHidden()
                    .tint(AppTheme.accent)
                    .accessibilityLabel("\(preference.category.label) inbox notifications")
                }
                .padding(.vertical, 9)
                if index < preferences.count - 1 { GlassDivider() }
            }
        }
        .card(padding: 16)
    }

    private var webPushCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Web Push (PWA)")
                .font(.headline)
                .foregroundStyle(AppTheme.text)
            Text("Web Push is delivered by the gateway to an installed Home Screen app. It is separate from this app's local alerts and does not require the native app to be open.")
                .font(.caption)
                .foregroundStyle(AppTheme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
            ForEach(Array(preferences.enumerated()), id: \.element.id) { index, preference in
                Toggle(isOn: Binding(
                    get: { preference.push },
                    set: { value in
                        var updated = preferences
                        updated[index] = NotificationPreference(
                            category: preference.category,
                            inApp: preference.inApp,
                            push: value
                        )
                        preferences = updated
                        Task { await save(updated) }
                    }
                )) {
                    Text(preference.category.label)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.text)
                }
                .tint(AppTheme.indigo)
            }
            Text("An installed Home Screen app must enable notifications on its own device. Turning it off here updates only this gateway account's preference.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
        }
        .card(padding: 16)
    }

    private var statusText: String {
        if saving { return "Saving preference…" }
        switch authorization {
        case .authorized, .provisional, .ephemeral:
            return app.localAlertsEnabled ? "On · local alerts while the app is closed" : "Permission granted, alerts are off"
        case .denied:
            return "Blocked in iOS Settings"
        case .notDetermined:
            return "Off · iOS will ask when you enable"
        @unknown default:
            return "Off"
        }
    }

    private func categoryHint(_ category: NotificationCategory) -> String {
        switch category {
        case .library: "Sonarr and Radarr additions, deletions, upgrades and webhook events"
        case .health: "Access or health problems and recoveries from any enabled service"
        case .test: "Webhook test events"
        }
    }

    private func load() async {
        loading = true
        error = nil
        do {
            let data = try await app.client.notifications(limit: 1)
            preferences = data.preferences
        } catch {
            if !isCancelled(error) { self.error = error.userMessage }
        }
        loading = false
    }

    private func save(_ updated: [NotificationPreference]) async {
        saving = true
        defer { saving = false }
        do {
            preferences = try await app.client.updateNotificationPreferences(updated)
        } catch {
            self.error = error.userMessage
            await load()
        }
    }

    private func openSettings() {
        if let url = URL(string: UIApplication.openSettingsURLString) {
            openURL(url)
        }
    }
}

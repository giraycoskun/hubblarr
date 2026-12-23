import Foundation
import Observation
import SwiftUI
import UIKit

@MainActor
@Observable
final class AppState {
    enum SessionState: Equatable {
        case loading
        case onboarding
        case signedOut
        case signedIn
    }

    struct ToastMessage: Identifiable, Equatable, Sendable {
        enum Tone: Sendable {
            case success
            case error
            case info
        }

        let id = UUID()
        let text: String
        let tone: Tone
    }

    static let shared = AppState()

    // Session
    private(set) var sessionState: SessionState = .loading
    private(set) var user: PublicUser?
    private(set) var serverURL: URL?
    private(set) var deployment: DeploymentEnvironment = .production
    private(set) var isOffline = false
    private(set) var unreadCount = 0
    private(set) var latestDashboard: DashboardData?
    private(set) var serviceHealth: [String: ServiceHealth] = [:]
    private(set) var launchError: String?
    private(set) var servicesRevision = 0
    private(set) var libraryRevision = 0
    private(set) var isSceneActive = true

    // Navigation
    var selectedTab: AppTab = .home
    var homePath = NavigationPath()
    var libraryPath = NavigationPath()
    var calendarPath = NavigationPath()
    var downloadsPath = NavigationPath()
    var morePath = NavigationPath()
    var libraryServiceFilter: String?

    // Preferences
    var biometricEnabled: Bool {
        didSet { defaults.set(biometricEnabled, forKey: Keys.biometric) }
    }
    var localAlertsEnabled: Bool {
        didSet { defaults.set(localAlertsEnabled, forKey: Keys.localAlerts) }
    }
    private(set) var isLocked = false
    var toast: ToastMessage?

    @ObservationIgnored let client: APIClient
    @ObservationIgnored private let defaults = UserDefaults.standard
    @ObservationIgnored private var started = false
    @ObservationIgnored private var backgroundedAt: Date?
    @ObservationIgnored private var pendingNotificationReads: [String] = []
    @ObservationIgnored private var isFlushingNotificationReads = false

    private enum Keys {
        static let server = "hubblarr.server"
        static let lastUser = "hubblarr.lastUser"
        static let lastDeployment = "hubblarr.deployment"
        static let biometric = "hubblarr.biometricLock"
        static let localAlerts = "hubblarr.localAlerts"
    }

    init(client: APIClient = APIClient()) {
        let defaults = UserDefaults.standard
        self.biometricEnabled = defaults.bool(forKey: Keys.biometric)
        self.localAlertsEnabled = defaults.object(forKey: Keys.localAlerts) as? Bool ?? false
        self.client = client
        client.onUnauthorized = { [weak self] in
            Task { @MainActor in self?.handleUnauthorized() }
        }
        client.onConnectivityChange = { [weak self] offline in
            Task { @MainActor in
                guard let self else { return }
                self.isOffline = offline
            }
        }
    }

    var isSignedIn: Bool { sessionState == .signedIn && user != nil }
    var canManageHousehold: Bool { user?.role == .owner }
    var appVersion: String {
        let version = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
        let build = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "0"
        return "\(version) (\(build))"
    }
    var serverDisplay: String { serverURL?.absoluteString ?? "Not connected" }

    // MARK: Lifecycle

    func start() async {
        guard !started else { return }
        started = true
        isSceneActive = UIApplication.shared.applicationState == .active
        deployment = defaults
            .string(forKey: Keys.lastDeployment)
            .flatMap(DeploymentEnvironment.init(rawValue:)) ?? .production

        guard
            let stored = defaults.string(forKey: Keys.server),
            let url = normalizeURL(stored)
        else {
            sessionState = .onboarding
            return
        }

        serverURL = url
        await client.configure(baseURL: url)

        let cachedUser = lastUserFromDefaults()
        user = cachedUser
        await client.setCacheScope(scope(for: cachedUser?.id))
        await client.restoreSessionCookie()
        guard SessionVault.loadToken() != nil else {
            sessionState = .signedOut
            await client.clearCachedResponses()
            await ImageLoader.shared.clear()
            return
        }

        do {
            let status = try await client.authStatus()
            deployment = status.deployment
            defaults.set(status.deployment.rawValue, forKey: Keys.lastDeployment)
            if let user = status.user {
                completeSignIn(user, lock: biometricEnabled)
                await refreshUnread(includeAlerts: isSceneActive)
            } else {
                sessionState = .signedOut
                await client.clearSession()
                await client.clearCachedResponses()
                await ImageLoader.shared.clear()
            }
        } catch {
            if let cachedUser, SessionVault.loadToken() != nil, error is APIError, apiError(error).isConnectivity {
                // The gateway is temporarily unreachable. Keep the cached
                // session usable in read-only mode instead of logging out.
                user = cachedUser
                sessionState = .signedIn
                isOffline = true
                isLocked = biometricEnabled
                showToast("Hubblarr is unreachable. Showing saved data.", tone: .info)
            } else {
                sessionState = .signedOut
                if !apiError(error).isConnectivity {
                    launchError = error.userMessage
                }
            }
        }
    }

#if DEBUG
    /// Development-only convenience used by the screen-gallery workflow and
    /// local simulator checks. Release builds do not contain this path.
    func applyDebugLaunchEnvironment() async {
        let environment = ProcessInfo.processInfo.environment
        if sessionState != .signedIn,
           let server = environment["HUBBLARR_DEMO_SERVER"],
           let username = environment["HUBBLARR_DEMO_USER"],
           let password = environment["HUBBLARR_DEMO_PASSWORD"] {
            do {
                try await signIn(server: server, username: username, password: password)
            } catch {
                showToast("Demo sign-in failed: \(error.userMessage)", tone: .error)
                return
            }
        }
        if let raw = environment["HUBBLARR_START_URL"], let url = URL(string: raw) {
            open(url: url)
        } else if let raw = environment["HUBBLARR_START_TAB"], let tab = AppTab(rawValue: raw) {
            selectedTab = tab
        }
    }
#endif

    func normalizeURL(_ raw: String) -> URL? {
        var value = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !value.isEmpty else { return nil }
        if !value.contains("://") { value = "https://\(value)" }
        guard var components = URLComponents(string: value),
              let scheme = components.scheme?.lowercased(),
              scheme == "https" || scheme == "http",
              let host = components.host,
              !host.isEmpty
        else { return nil }
        components.fragment = nil
        components.query = nil
        if components.path == "/" { components.path = "" }
        while components.path.hasSuffix("/") { components.path.removeLast() }
        return components.url
    }

    // MARK: Authentication

    func signIn(server: String, username: String, password: String) async throws {
        guard let url = normalizeURL(server) else { throw APIError.invalidServerURL }
        if serverURL?.absoluteString != url.absoluteString {
            await client.clearSession()
            await client.clearCachedResponses()
            await ImageLoader.shared.clear()
            latestDashboard = nil
            serviceHealth = [:]
        }
        serverURL = url
        await client.configure(baseURL: url)
        await client.restoreSessionCookie()
        let signedInUser = try await client.login(
            username: username.trimmingCharacters(in: .whitespacesAndNewlines),
            password: password
        )
        await client.persistCurrentSessionCookie()
        await client.setCacheScope(scope(for: signedInUser.id))
        defaults.set(url.absoluteString, forKey: Keys.server)
        completeSignIn(signedInUser, lock: false)
        await refreshUnread()
        BackgroundRefresh.schedule()
    }

    func register(server: String, username: String, displayName: String, password: String) async throws {
        guard let url = normalizeURL(server) else { throw APIError.invalidServerURL }
        if serverURL?.absoluteString != url.absoluteString {
            await client.clearSession()
            await client.clearCachedResponses()
            await ImageLoader.shared.clear()
            latestDashboard = nil
            serviceHealth = [:]
        }
        serverURL = url
        await client.configure(baseURL: url)
        await client.restoreSessionCookie()
        let created = try await client.register(
            username: username.trimmingCharacters(in: .whitespacesAndNewlines),
            displayName: displayName.trimmingCharacters(in: .whitespacesAndNewlines),
            password: password
        )
        await client.persistCurrentSessionCookie()
        await client.setCacheScope(scope(for: created.id))
        defaults.set(url.absoluteString, forKey: Keys.server)
        completeSignIn(created, lock: false)
        await refreshUnread()
        BackgroundRefresh.schedule()
    }

    func signOut(forgetServer: Bool = false) async {
        try? await client.logout()
        await client.clearSession()
        await client.clearCachedResponses()
        defaults.removeObject(forKey: Keys.lastUser)
        NotificationScheduler.shared.clearDelivered()
        NotificationScheduler.shared.applyBadge(0)
        await ImageLoader.shared.clear()
        servicesRevision = 0
        user = nil
        unreadCount = 0
        latestDashboard = nil
        serviceHealth = [:]
        isLocked = false
        sessionState = forgetServer ? .onboarding : .signedOut
        if forgetServer {
            defaults.removeObject(forKey: Keys.server)
            defaults.removeObject(forKey: Keys.lastDeployment)
            serverURL = nil
            await client.configure(baseURL: nil)
        }
        resetNavigation()
    }

    private func completeSignIn(_ user: PublicUser, lock: Bool) {
        self.user = user
        sessionState = .signedIn
        isLocked = lock
        if let data = try? JSONEncoder().encode(user) {
            defaults.set(data, forKey: Keys.lastUser)
        }
        if let serverURL {
            defaults.set(serverURL.absoluteString, forKey: Keys.server)
        }
        defaults.set(deployment.rawValue, forKey: Keys.lastDeployment)
        NotificationScheduler.shared.applyBadge(unreadCount)
    }

    private func lastUserFromDefaults() -> PublicUser? {
        guard let data = defaults.data(forKey: Keys.lastUser) else { return nil }
        return try? JSONDecoder().decode(PublicUser.self, from: data)
    }

    private func scope(for userId: String?) -> String {
        "\(serverURL?.absoluteString ?? "none")|\(userId ?? "anonymous")"
    }

    private func handleUnauthorized() {
        guard sessionState == .signedIn else { return }
        user = nil
        sessionState = .signedOut
        unreadCount = 0
        latestDashboard = nil
        serviceHealth = [:]
        isLocked = false
        NotificationScheduler.shared.applyBadge(0)
        showToast("Your session expired. Sign in again.", tone: .error)
        Task {
            await client.clearSession()
            await client.clearCachedResponses()
        }
    }

    // MARK: Refresh

    func refreshUnread(includeAlerts: Bool = true) async {
        guard isSignedIn else { return }
        do {
            let data = try await client.notifications(limit: 30)
            unreadCount = data.unread
            NotificationScheduler.shared.applyBadge(data.unread)
            if includeAlerts {
                NotificationScheduler.shared.deliverNew(
                    items: data.items,
                    scope: scope(for: user?.id),
                    enabled: localAlertsEnabled && !isSceneActive
                )
            }
            await flushPendingNotificationReads()
        } catch {
            handleAPIError(error, context: "notifications")
        }
    }

    func prepareForBackgroundRefresh() async -> Bool {
        await start()
        return await refreshInBackground()
    }

    func refreshInBackground() async -> Bool {
        guard isSignedIn else { return false }
        do {
            let data = try await client.notifications(limit: 30)
            unreadCount = data.unread
            NotificationScheduler.shared.applyBadge(data.unread)
            NotificationScheduler.shared.deliverNew(
                items: data.items,
                scope: scope(for: user?.id),
                enabled: localAlertsEnabled
            )
            await flushPendingNotificationReads()
            return true
        } catch {
            return false
        }
    }

    func updateDashboardSnapshot(_ data: DashboardData) {
        latestDashboard = data
    }

    func updateServiceHealth(_ result: ServiceTestResult, for serviceId: String) {
        serviceHealth[serviceId] = ServiceHealth(
            status: result.ok ? .ok : .error,
            appName: result.appName,
            version: result.version,
            latencyMs: result.latencyMs,
            message: result.message,
            checkedAt: Date().ISO8601Format()
        )
    }

    func updateUnreadCount(_ count: Int) {
        unreadCount = max(0, count)
        NotificationScheduler.shared.applyBadge(unreadCount)
    }

    func bumpServicesRevision() {
        servicesRevision += 1
    }

    func bumpLibraryRevision() {
        libraryRevision += 1
    }

    func health(for serviceId: String) -> ServiceHealth? {
        serviceHealth[serviceId] ?? latestDashboard?.services.first(where: { $0.id == serviceId })?.health
    }

    // MARK: Preferences

    func unlock() {
        guard biometricEnabled else {
            isLocked = false
            return
        }
        Task {
            let ok = await Biometrics.authenticate(reason: "Unlock Hubblarr")
            if ok { isLocked = false }
        }
    }

    func enableBiometricLock() async -> Bool {
        guard Biometrics.available() else {
            showToast("Face ID or Touch ID is not available on this device.", tone: .error)
            return false
        }
        let ok = await Biometrics.authenticate(reason: "Enable app lock for Hubblarr")
        if ok {
            biometricEnabled = true
            showToast("App lock enabled", tone: .success)
        }
        return ok
    }

    func disableBiometricLock() {
        biometricEnabled = false
        isLocked = false
    }

    func enableLocalAlerts() async -> Bool {
        let granted = await NotificationScheduler.shared.requestAuthorization()
        if granted {
            localAlertsEnabled = true
            await refreshUnread()
            showToast("Alerts enabled on this device", tone: .success)
        } else {
            showToast("Notifications are off. Enable them in iOS Settings.", tone: .error)
        }
        return granted
    }

    func disableLocalAlerts() {
        localAlertsEnabled = false
        NotificationScheduler.shared.applyBadge(0)
    }

    func sendLocalTestAlert() {
        NotificationScheduler.shared.sendTestAlert()
        showToast("Test alert scheduled", tone: .success)
    }

    // MARK: Scene and navigation

    func scenePhaseChanged(_ phase: ScenePhase) {
        isSceneActive = phase == .active
        switch phase {
        case .background:
            backgroundedAt = Date()
            BackgroundRefresh.schedule()
        case .active:
            if biometricEnabled, let backgroundedAt,
               Date().timeIntervalSince(backgroundedAt) > 30 {
                isLocked = true
            }
            self.backgroundedAt = nil
            if isSignedIn {
                Task { await refreshUnread() }
            }
        default:
            break
        }
    }

    func open(url: URL) {
        guard let link = DeepLinkParser.parse(url) else {
            showToast("That Hubblarr link is not supported by this version.", tone: .error)
            return
        }
        open(link)
    }

    func openNotification(notificationId id: String?, url: URL?) async {
        if let url { open(url: url) }
        guard let id, !id.isEmpty else { return }
        if !pendingNotificationReads.contains(id) {
            pendingNotificationReads.append(id)
        }
        await flushPendingNotificationReads()
    }

    private func flushPendingNotificationReads() async {
        guard isSignedIn, !isFlushingNotificationReads else { return }
        isFlushingNotificationReads = true
        defer { isFlushingNotificationReads = false }
        while !pendingNotificationReads.isEmpty {
            let id = pendingNotificationReads.removeFirst()
            do {
                let response = try await client.markNotificationRead(id: id)
                updateUnreadCount(response.unread)
            } catch {
                let api = apiError(error)
                if api.isConnectivity || api.isUnauthorized {
                    pendingNotificationReads.append(id)
                    return
                }
                // The notification may have expired or been removed from the inbox.
            }
        }
    }

    func open(_ link: AppLink) {
        switch link {
        case .home:
            selectedTab = .home
        case .library(let serviceId):
            selectedTab = .library
            libraryServiceFilter = serviceId
            libraryPath = NavigationPath()
        case .media(let serviceId, let itemId):
            selectedTab = .library
            libraryServiceFilter = serviceId
            libraryPath = NavigationPath()
            libraryPath.append(AppRoute.media(serviceId: serviceId, itemId: itemId))
        case .missing:
            selectedTab = .library
            libraryPath = NavigationPath()
            libraryPath.append(AppRoute.missing)
        case .calendar:
            selectedTab = .calendar
        case .downloads:
            selectedTab = .downloads
        case .inbox:
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.inbox)
        case .integration(let serviceId):
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.integration(serviceId: serviceId))
        case .settings:
            selectedTab = .more
            morePath = NavigationPath()
        case .serviceEditor(let id):
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.serviceEditor(id: id))
        case .members:
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.members)
        case .notificationSettings:
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.notificationSettings)
        case .account:
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.account)
        case .about:
            selectedTab = .more
            morePath = NavigationPath()
            morePath.append(AppRoute.about)
        }
    }

    func resetNavigation() {
        selectedTab = .home
        homePath = NavigationPath()
        libraryPath = NavigationPath()
        calendarPath = NavigationPath()
        downloadsPath = NavigationPath()
        morePath = NavigationPath()
        libraryServiceFilter = nil
    }

    // MARK: Feedback

    func showToast(_ text: String, tone: ToastMessage.Tone) {
        let message = ToastMessage(text: text, tone: tone)
        toast = message
        let feedback = UINotificationFeedbackGenerator()
        switch tone {
        case .success: feedback.notificationOccurred(.success)
        case .error: feedback.notificationOccurred(.error)
        case .info: break
        }
        Task {
            try? await Task.sleep(for: .seconds(3.6))
            if self.toast?.id == message.id { self.toast = nil }
        }
    }

    func handleAPIError(_ error: Error, context: String? = nil) {
        let api = apiError(error)
        if api.isUnauthorized { return }
        if api.isConnectivity {
            isOffline = true
            if let context {
                showToast("\(context.capitalized) could not refresh. Showing saved data.", tone: .info)
            }
            return
        }
        showToast(api.errorDescription ?? "Something went wrong", tone: .error)
    }

    private func apiError(_ error: Error) -> APIError {
        error as? APIError ?? .network(error.localizedDescription)
    }
}

import Foundation
import UserNotifications

@MainActor
final class NotificationScheduler {
    static let shared = NotificationScheduler()

    private let center = UNUserNotificationCenter.current()
    private let defaults = UserDefaults.standard

    private enum Keys {
        static let prefix = "hubblarr.notifications"
    }

    func requestAuthorization() async -> Bool {
        do {
            return try await center.requestAuthorization(options: [.alert, .badge, .sound])
        } catch {
            return false
        }
    }

    func authorizationStatus() async -> UNAuthorizationStatus {
        await center.notificationSettings().authorizationStatus
    }

    func sendTestAlert() {
        let content = UNMutableNotificationContent()
        content.title = "Hubblarr test alert"
        content.body = "Local alerts are working on this iPhone."
        content.sound = .default
        content.threadIdentifier = "hubblarr-test"
        content.userInfo = ["url": "/notifications", "id": "local-test"]
        center.add(UNNotificationRequest(identifier: "hubblarr-local-test-\(UUID().uuidString)", content: content, trigger: nil))
    }

    func applyBadge(_ count: Int) {
        Task {
            try? await center.setBadgeCount(max(0, count))
        }
    }

    /// Compares the gateway inbox with what was already delivered on this
    /// device. The first sync only primes the tracker so a fresh install does
    /// not replay the entire inbox as a burst of alerts. When alerts are off,
    /// the tracker still advances so turning them on later is not noisy.
    func deliverNew(items: [NotificationItem], scope: String, enabled: Bool) {
        let deliveredKey = "\(Keys.prefix).delivered.\(scope)"
        let primedKey = "\(Keys.prefix).primed.\(scope)"

        var delivered = Set(defaults.stringArray(forKey: deliveredKey) ?? [])
        let primed = defaults.bool(forKey: primedKey)

        if !primed {
            delivered.formUnion(items.map(\.id))
            save(delivered, key: deliveredKey)
            defaults.set(true, forKey: primedKey)
            return
        }

        let newItems = items.filter { $0.isUnread && !delivered.contains($0.id) }
        guard enabled, !newItems.isEmpty else {
            delivered.formUnion(items.map(\.id))
            save(delivered, key: deliveredKey)
            return
        }

        for item in newItems.prefix(8) {
            let content = UNMutableNotificationContent()
            content.title = item.title
            content.body = item.body
            content.sound = .default
            content.threadIdentifier = "hubblarr-\(item.category.rawValue)"
            content.userInfo = ["url": item.url, "id": item.id]
            let request = UNNotificationRequest(
                identifier: "hubblarr-\(item.id)",
                content: content,
                trigger: nil
            )
            center.add(request)
            delivered.insert(item.id)
        }

        delivered.formUnion(items.map(\.id))
        save(delivered, key: deliveredKey)
    }

    func clearDelivered() {
        let keys = defaults.dictionaryRepresentation().keys.filter { $0.hasPrefix(Keys.prefix) }
        for key in keys { defaults.removeObject(forKey: key) }
    }

    private func save(_ delivered: Set<String>, key: String) {
        // Bound the tracker so it cannot grow forever.
        let bounded = Array(delivered).suffix(300)
        defaults.set(Array(bounded), forKey: key)
    }
}

final class HubblarrNotificationDelegate: NSObject, UNUserNotificationCenterDelegate, @unchecked Sendable {
    static let shared = HubblarrNotificationDelegate()

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let userInfo = response.notification.request.content.userInfo
        guard
            let raw = userInfo["url"] as? String,
            let url = URL(string: raw)
        else { return }
        await MainActor.run {
            AppState.shared.open(url: url)
        }
    }
}

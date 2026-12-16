import Foundation
import Security

/// Minimal Keychain wrapper for the single Hubblarr session token.
enum Keychain {
    private static let service = "dev.giraycoskun.hubblarr"

    @discardableResult
    static func set(_ data: Data, for key: String) -> OSStatus {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
        SecItemDelete(query as CFDictionary)
        var attributes = query
        attributes[kSecValueData as String] = data
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status != errSecSuccess {
            AppLog.keychain.error("Keychain add failed with status \(status, privacy: .public)")
        }
        return status
    }

    static func data(for key: String) -> Data? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var item: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &item)
        guard status == errSecSuccess else { return nil }
        return item as? Data
    }

    static func remove(_ key: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key
        ]
        SecItemDelete(query as CFDictionary)
    }
}

struct StoredSession: Codable, Sendable {
    let token: String
    let savedAt: Date
}

enum SessionVault {
    private static let key = "session-token"

    static func save(token: String) {
        let stored = StoredSession(token: token, savedAt: Date())
        guard let data = try? JSONEncoder().encode(stored) else { return }
        Keychain.set(data, for: key)
    }

    static func loadToken() -> String? {
        guard
            let data = Keychain.data(for: key),
            let stored = try? JSONDecoder().decode(StoredSession.self, from: data),
            !stored.token.isEmpty
        else { return nil }
        return stored.token
    }

    static func clear() {
        Keychain.remove(key)
    }
}

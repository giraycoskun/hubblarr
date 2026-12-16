import OSLog

enum AppLog {
    static let api = Logger(subsystem: "dev.giraycoskun.hubblarr", category: "api")
    static let cache = Logger(subsystem: "dev.giraycoskun.hubblarr", category: "cache")
    static let keychain = Logger(subsystem: "dev.giraycoskun.hubblarr", category: "keychain")
    static let background = Logger(subsystem: "dev.giraycoskun.hubblarr", category: "background")
    static let ui = Logger(subsystem: "dev.giraycoskun.hubblarr", category: "ui")
}

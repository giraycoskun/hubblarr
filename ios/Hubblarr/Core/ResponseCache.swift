import CryptoKit
import Foundation
import OSLog

/// A small disk-backed snapshot cache for successful GET responses.
///
/// Hubblarr is self-hosted and may be unreachable from a cellar, train or
/// airplane. The gateway remains the source of truth; this cache only lets the
/// UI show the last successful read with an explicit offline banner. Writes are
/// never cached or replayed.
actor ResponseCache {
    static let shared = ResponseCache()

    private let directory: URL
    private let logger = Logger(subsystem: "dev.giraycoskun.hubblarr", category: "cache")
    private let fileManager = FileManager.default

    init(directory: URL? = nil) {
        let root = directory ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("HubblarrResponses", isDirectory: true)
        self.directory = root
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
    }

    func store(_ data: Data, for key: String) {
        let url = fileURL(for: key)
        do {
            try data.write(to: url, options: .atomic)
        } catch {
            logger.debug("Could not cache response: \(error.localizedDescription, privacy: .public)")
        }
    }

    func load(for key: String) -> (data: Data, date: Date)? {
        let url = fileURL(for: key)
        guard let data = try? Data(contentsOf: url) else { return nil }
        let attributes = try? fileManager.attributesOfItem(atPath: url.path)
        let date = attributes?[.modificationDate] as? Date ?? .distantPast
        return (data, date)
    }

    func clear() {
        guard let contents = try? fileManager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) else {
            return
        }
        for url in contents {
            try? fileManager.removeItem(at: url)
        }
    }

    private func fileURL(for key: String) -> URL {
        let digest = SHA256.hash(data: Data(key.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
        return directory.appendingPathComponent(digest)
    }
}

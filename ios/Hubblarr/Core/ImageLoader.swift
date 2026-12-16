import CryptoKit
import Foundation

/// Memory and disk cache for posters and artwork. Images go through the
/// authenticated gateway proxy when the API returns a relative path.
actor ImageLoader {
    static let shared = ImageLoader()

    private let memory = NSCache<NSString, NSData>()
    private let directory: URL
    private let fileManager = FileManager.default

    init(directory: URL? = nil) {
        let root = directory ?? FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("HubblarrImages", isDirectory: true)
        self.directory = root
        try? FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        memory.countLimit = 180
        memory.totalCostLimit = 80 * 1024 * 1024
    }

    func data(for path: String, client: APIClient) async throws -> Data {
        let key = path as NSString
        if let cached = memory.object(forKey: key) {
            return cached as Data
        }

        let file = fileURL(for: path)
        if let disk = try? Data(contentsOf: file) {
            memory.setObject(disk as NSData, forKey: key, cost: disk.count)
            return disk
        }

        let fetched = try await client.imageData(path)
        if !fetched.isEmpty {
            memory.setObject(fetched as NSData, forKey: key, cost: fetched.count)
            try? fetched.write(to: file, options: .atomic)
        }
        return fetched
    }

    func clear() {
        memory.removeAllObjects()
        guard let contents = try? fileManager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) else {
            return
        }
        for url in contents { try? fileManager.removeItem(at: url) }
    }

    private func fileURL(for path: String) -> URL {
        let digest = SHA256.hash(data: Data(path.utf8))
            .map { String(format: "%02x", $0) }
            .joined()
        return directory.appendingPathComponent(digest)
    }
}

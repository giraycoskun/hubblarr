import BackgroundTasks
import Foundation

enum BackgroundRefresh {
    static let identifier = "dev.giraycoskun.hubblarr.refresh"

    static func register() {
        BGTaskScheduler.shared.register(forTaskWithIdentifier: identifier, using: nil) { task in
            guard let refresh = task as? BGAppRefreshTask else {
                task.setTaskCompleted(success: false)
                return
            }
            handle(refresh)
        }
    }

    static func schedule() {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        do {
            try BGTaskScheduler.shared.submit(request)
        } catch {
            AppLog.background.debug("Could not schedule refresh: \(error.localizedDescription, privacy: .public)")
        }
    }

    private static func handle(_ task: BGAppRefreshTask) {
        // Schedule the next opportunity before starting work so a crash in the
        // handler does not stop future refreshes.
        schedule()
        let completion = Completion(task: task)
        let work = Task { @MainActor in
            let succeeded = await AppState.shared.prepareForBackgroundRefresh()
            completion.complete(succeeded)
        }
        task.expirationHandler = {
            work.cancel()
        }
    }

    /// BGTask is a non-Sendable Objective-C type. This wrapper is the only
    /// value that crosses into the main-actor task; the task is completed once.
    private final class Completion: @unchecked Sendable {
        private let task: BGAppRefreshTask

        init(task: BGAppRefreshTask) {
            self.task = task
        }

        func complete(_ success: Bool) {
            task.setTaskCompleted(success: success)
        }
    }
}

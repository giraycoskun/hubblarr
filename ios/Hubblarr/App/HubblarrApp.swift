import SwiftUI
import UserNotifications

@main
struct HubblarrApp: App {
    @State private var app = AppState.shared
    @Environment(\.scenePhase) private var scenePhase

    init() {
        BackgroundRefresh.register()
        UNUserNotificationCenter.current().delegate = HubblarrNotificationDelegate.shared
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .preferredColorScheme(.dark)
                .tint(AppTheme.accent)
                .task {
                    await app.start()
#if DEBUG
                    await app.applyDebugLaunchEnvironment()
#endif
                }
                .onChange(of: scenePhase) { _, phase in
                    app.scenePhaseChanged(phase)
                }
                .onOpenURL { url in
                    app.open(url: url)
                }
        }
    }
}

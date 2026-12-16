import SwiftUI

struct RootView: View {
    @Environment(AppState.self) private var app

    var body: some View {
        ZStack {
            AppBackground()

            switch app.sessionState {
            case .loading:
                SplashView()
            case .onboarding, .signedOut:
                AuthView()
            case .signedIn:
                MainTabView()
            }
        }
        .overlay(alignment: .bottom) {
            if let toast = app.toast {
                ToastView(message: toast)
                    .padding(.bottom, app.sessionState == .signedIn ? 76 : 24)
                    .transition(.move(edge: .bottom).combined(with: .opacity))
            }
        }
        .animation(.easeInOut(duration: 0.22), value: app.toast?.id)
        .overlay {
            if app.isSignedIn && !app.isSceneActive {
                ZStack {
                    AppBackground()
                    VStack(spacing: 12) {
                        LogoMark(size: 62)
                        Text("Hubblarr")
                            .font(.system(.title3, design: .rounded).weight(.bold))
                            .foregroundStyle(AppTheme.text)
                    }
                }
                .transition(.opacity)
                .accessibilityHidden(true)
            }
        }
        .fullScreenCover(
            isPresented: Binding(
                get: { app.isLocked && app.isSignedIn },
                set: { _ in }
            )
        ) {
            LockView()
                .environment(app)
        }
    }
}

struct SplashView: View {
    var body: some View {
        VStack(spacing: 18) {
            LogoMark(size: 74)
            Text("Hubblarr")
                .font(.system(.title2, design: .rounded).weight(.bold))
                .foregroundStyle(AppTheme.text)
            ProgressView()
                .tint(AppTheme.accent)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Loading Hubblarr")
    }
}

struct LockView: View {
    @Environment(AppState.self) private var app
    @State private var attempted = false

    var body: some View {
        ZStack {
            AppBackground()
            VStack(spacing: 20) {
                LogoMark(size: 72)
                VStack(spacing: 6) {
                    Text("Hubblarr is locked")
                        .font(.system(.title2, design: .rounded).weight(.bold))
                        .foregroundStyle(AppTheme.text)
                    Text("Unlock to check your stack.")
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.textMuted)
                }
                Button {
                    app.unlock()
                } label: {
                    Label("Unlock with \(Biometrics.kindLabel())", systemImage: "faceid")
                        .frame(maxWidth: 260)
                }
                .buttonStyle(PrimaryButtonStyle(fullWidth: true))
                .padding(.top, 6)

                Button("Sign out", role: .destructive) {
                    Task { await app.signOut() }
                }
                .font(.footnote.weight(.semibold))
                .foregroundStyle(AppTheme.textMuted)
            }
            .padding(28)
        }
        .interactiveDismissDisabled()
        .task {
            guard !attempted else { return }
            attempted = true
            app.unlock()
        }
    }
}

struct MainTabView: View {
    @Environment(AppState.self) private var app

    var body: some View {
        @Bindable var app = app

        TabView(selection: $app.selectedTab) {
            NavigationStack(path: $app.homePath) {
                DashboardView()
                    .navigationDestination(for: AppRoute.self) { RouteView(route: $0) }
            }
            .tabItem { Label(AppTab.home.label, systemImage: AppTab.home.symbol) }
            .tag(AppTab.home)

            NavigationStack(path: $app.libraryPath) {
                LibraryView()
                    .navigationDestination(for: AppRoute.self) { RouteView(route: $0) }
            }
            .tabItem { Label(AppTab.library.label, systemImage: AppTab.library.symbol) }
            .tag(AppTab.library)

            NavigationStack(path: $app.calendarPath) {
                CalendarView()
                    .navigationDestination(for: AppRoute.self) { RouteView(route: $0) }
            }
            .tabItem { Label(AppTab.calendar.label, systemImage: AppTab.calendar.symbol) }
            .tag(AppTab.calendar)

            NavigationStack(path: $app.downloadsPath) {
                DownloadsView()
                    .navigationDestination(for: AppRoute.self) { RouteView(route: $0) }
            }
            .tabItem { Label(AppTab.downloads.label, systemImage: AppTab.downloads.symbol) }
            .tag(AppTab.downloads)

            NavigationStack(path: $app.morePath) {
                MoreView()
                    .navigationDestination(for: AppRoute.self) { RouteView(route: $0) }
            }
            .tabItem { Label(AppTab.more.label, systemImage: AppTab.more.symbol) }
            .tag(AppTab.more)
            .badge(app.unreadCount)
        }
        .toolbarBackground(.visible, for: .tabBar)
        .toolbarBackground(AppTheme.backgroundLift, for: .tabBar)
    }
}

struct RouteView: View {
    let route: AppRoute

    var body: some View {
        switch route {
        case .media(let serviceId, let itemId):
            MediaDetailView(serviceId: serviceId, itemId: itemId)
        case .integration(let serviceId):
            IntegrationDetailView(serviceId: serviceId)
        case .missing:
            MissingView()
        case .inbox:
            InboxView()
        case .notificationSettings:
            NotificationSettingsView()
        case .serviceEditor(let id):
            ServiceEditorView(serviceId: id)
        case .members:
            MembersView()
        case .account:
            AccountView()
        case .about:
            AboutView()
        case .integrationRequest:
            IntegrationRequestView()
        }
    }
}

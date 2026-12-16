import SwiftUI
import UIKit

struct AuthView: View {
    private enum Mode {
        case signIn
        case register
    }

    private static let demoServerURL = "https://hubblarr.vps.giraycoskun.dev"

    @Environment(AppState.self) private var app

    @State private var mode: Mode = .signIn
    @State private var server = ""
    @State private var username = ""
    @State private var displayName = ""
    @State private var password = ""
    @State private var confirmPassword = ""
    @State private var busy = false
    @State private var error: String?
    @State private var editingServer = false
    @State private var didPrefill = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 22) {
                header
                connectionCard
                credentialsCard
                footer
            }
            .contentMaxWidth(560)
            .screenPadding()
            .padding(.vertical, 40)
        }
        .scrollDismissesKeyboard(.interactively)
        .task {
            guard !didPrefill else { return }
            didPrefill = true
            if let saved = app.serverURL?.absoluteString {
                server = saved
            } else {
                server = ProcessInfo.processInfo.environment["HUBBLARR_DEFAULT_SERVER"] ?? Self.demoServerURL
                editingServer = true
            }
            if let launchError = app.launchError {
                error = launchError
            }
        }
        .onChange(of: mode) { _, _ in
            error = nil
        }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(spacing: 12) {
                LogoMark(size: 42)
                Text("Hubblarr")
                    .font(.system(.title3, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.text)
                Spacer()
                if app.sessionState == .signedOut, app.serverURL != nil {
                    Badge(text: "Session expired", tone: .warning, symbol: "clock.badge.exclamationmark")
                }
            }
            VStack(alignment: .leading, spacing: 7) {
                Eyebrow(text: mode == .signIn ? "Welcome back" : "New account")
                Text(mode == .signIn ? "Connect to your stack." : "Join this household.")
                    .font(.system(.largeTitle, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.text)
                Text(
                    mode == .signIn
                        ? "Sign in to your self-hosted Hubblarr gateway. Credentials go directly to your server."
                        : "Create a member account on this gateway. The owner controls which services you can use."
                )
                .font(.subheadline)
                .foregroundStyle(AppTheme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var connectionCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack {
                Eyebrow(text: "Gateway")
                Spacer()
                if !editingServer, app.serverURL != nil {
                    Button("Change") {
                        editingServer = true
                        error = nil
                    }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.accent)
                }
            }

            if editingServer || app.serverURL == nil {
                AuthField(
                    symbol: "lock.shield.fill",
                    title: "Server URL",
                    text: $server,
                    placeholder: Self.demoServerURL,
                    keyboard: .URL,
                    contentType: .URL
                )
                Text("HTTPS is strongly recommended. HTTP is accepted only for a trusted LAN or local development.")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                HStack(spacing: 8) {
                    Text("Default demo: \(Self.demoServerURL)")
                        .font(.caption2.monospaced())
                        .foregroundStyle(AppTheme.textFaint)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Spacer(minLength: 4)
                    if server.trimmingCharacters(in: .whitespacesAndNewlines) != Self.demoServerURL {
                        Button("Use demo") {
                            server = Self.demoServerURL
                            error = nil
                        }
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(AppTheme.accent)
                    }
                }
            } else {
                HStack(spacing: 11) {
                    Image(systemName: "checkmark.shield.fill")
                        .foregroundStyle(AppTheme.success)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(app.serverURL?.host ?? "Gateway")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.text)
                        Text(app.serverURL?.absoluteString ?? "")
                            .font(.caption.monospaced())
                            .foregroundStyle(AppTheme.textMuted)
                            .lineLimit(1)
                    }
                    Spacer()
                }
                .padding(13)
                .background(AppTheme.surfaceSoft, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay {
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .strokeBorder(AppTheme.stroke, lineWidth: 1)
                }
            }
        }
        .card(padding: 16)
    }

    private var credentialsCard: some View {
        VStack(alignment: .leading, spacing: 14) {
            if mode == .register {
                AuthField(
                    symbol: "person.fill",
                    title: "Your name",
                    text: $displayName,
                    placeholder: "Giray",
                    contentType: .name
                )
            }
            AuthField(
                symbol: "at",
                title: "Username",
                text: $username,
                placeholder: "owner",
                contentType: .username,
                capitalization: .never
            )
            AuthField(
                symbol: "key.fill",
                title: "Password",
                text: $password,
                placeholder: mode == .signIn ? "Your password" : "At least 10 characters",
                secure: true,
                contentType: mode == .signIn ? .password : .newPassword
            )
            if mode == .register {
                AuthField(
                    symbol: "key.fill",
                    title: "Confirm password",
                    text: $confirmPassword,
                    placeholder: "Repeat the password",
                    secure: true,
                    contentType: .newPassword
                )
            }

            if let error {
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "exclamationmark.triangle.fill")
                        .foregroundStyle(AppTheme.warning)
                    Text(error)
                        .font(.footnote)
                        .foregroundStyle(AppTheme.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .padding(11)
                .background(AppTheme.warning.opacity(0.09), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
                .accessibilityElement(children: .combine)
            }

            Button {
                Task { await submit() }
            } label: {
                HStack(spacing: 8) {
                    if busy {
                        ProgressView().tint(Color(hex: 0x06201B))
                    }
                    Text(mode == .signIn ? "Sign in" : "Create account")
                    Image(systemName: "arrow.right")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButtonStyle(fullWidth: true))
            .disabled(busy || !canSubmit)
            .opacity(canSubmit ? 1 : 0.55)

            Button {
                mode = mode == .signIn ? .register : .signIn
                error = nil
                password = ""
                confirmPassword = ""
            } label: {
                Text(mode == .signIn ? "New here? Create an account" : "Already have an account? Sign in")
                    .font(.footnote.weight(.semibold))
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(GhostButtonStyle())
        }
        .card(padding: 16)
    }

    private var footer: some View {
        HStack(alignment: .top, spacing: 9) {
            Image(systemName: "key.horizontal.fill")
                .foregroundStyle(AppTheme.accent)
            Text("The gateway holds your service credentials. This app keeps only its own session in the iOS Keychain; Face ID can lock the app.")
                .font(.caption)
                .foregroundStyle(AppTheme.textFaint)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 4)
    }

    private var canSubmit: Bool {
        !server.trimmingCharacters(in: .whitespaces).isEmpty
            && !username.trimmingCharacters(in: .whitespaces).isEmpty
            && !password.isEmpty
            && (mode == .signIn || (password.count >= 10 && password == confirmPassword && !displayName.trimmingCharacters(in: .whitespaces).isEmpty))
    }

    private func submit() async {
        guard canSubmit, !busy else { return }
        error = nil
        busy = true
        defer { busy = false }
        do {
            switch mode {
            case .signIn:
                try await app.signIn(server: server, username: username, password: password)
            case .register:
                try await app.register(
                    server: server,
                    username: username,
                    displayName: displayName,
                    password: password
                )
            }
        } catch {
            self.error = error.userMessage
        }
    }
}

struct AuthField: View {
    let symbol: String
    let title: String
    @Binding var text: String
    var placeholder: String = ""
    var secure: Bool = false
    var keyboard: UIKeyboardType = .default
    var contentType: UITextContentType?
    var capitalization: TextInputAutocapitalization = .sentences

    var body: some View {
        HStack(alignment: .center, spacing: 11) {
            Image(systemName: symbol)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(AppTheme.textFaint)
                .frame(width: 22)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(AppTheme.textFaint)
                Group {
                    if secure {
                        SecureField(placeholder, text: $text)
                    } else {
                        TextField(placeholder, text: $text)
                    }
                }
                .font(.body)
                .foregroundStyle(AppTheme.text)
                .textInputAutocapitalization(capitalization)
                .autocorrectionDisabled()
                .keyboardType(keyboard)
                .textContentType(contentType)
                .submitLabel(.go)
                .accessibilityLabel(title)
            }
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 10)
        .background(AppTheme.backgroundLift, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(AppTheme.stroke, lineWidth: 1)
        }
    }
}

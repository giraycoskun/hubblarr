import SwiftUI

struct AccountView: View {
    @Environment(AppState.self) private var app

    @State private var passwordPresented = false
    @State private var signOutPresented = false
    @State private var forgetPresented = false
    @State private var biometricBusy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(eyebrow: "Account", title: "You", subtitle: "Session, security and server")

                if let user = app.user {
                    HStack(spacing: 13) {
                        Avatar(initials: user.initials, size: 54)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(user.displayName)
                                .font(.title3.weight(.semibold))
                                .foregroundStyle(AppTheme.text)
                            Text("@\(user.username)")
                                .font(.subheadline)
                                .foregroundStyle(AppTheme.textMuted)
                            Badge(text: user.role == .owner ? "Owner · full access" : "Member", tone: user.role == .owner ? .accent : .muted)
                        }
                        Spacer()
                    }
                    .card(padding: 16, raised: true)
                }

                SectionHeader("Security")
                VStack(spacing: 0) {
                    HStack(spacing: 11) {
                        settingIcon("faceid")
                        VStack(alignment: .leading, spacing: 1) {
                            Text("\(Biometrics.kindLabel()) app lock")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(AppTheme.text)
                            Text("Ask for \(Biometrics.kindLabel()) when returning to the app.")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.textFaint)
                        }
                        Spacer()
                        if biometricBusy {
                            ProgressView()
                        } else {
                            Toggle("", isOn: Binding(
                                get: { app.biometricEnabled },
                                set: { value in
                                    if value {
                                        biometricBusy = true
                                        Task {
                                            _ = await app.enableBiometricLock()
                                            biometricBusy = false
                                        }
                                    } else {
                                        app.disableBiometricLock()
                                    }
                                }
                            ))
                            .labelsHidden()
                            .tint(AppTheme.accent)
                            .accessibilityLabel("\(Biometrics.kindLabel()) app lock")
                        }
                    }
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    GlassDivider().padding(.leading, 54)
                    Button {
                        passwordPresented = true
                    } label: {
                        HStack(spacing: 11) {
                            settingIcon("key.fill")
                            VStack(alignment: .leading, spacing: 1) {
                                Text("Change password")
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(AppTheme.text)
                                Text("Other devices stay signed in.")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.textFaint)
                            }
                            Spacer()
                            Image(systemName: "chevron.right")
                                .font(.system(size: 11, weight: .bold))
                                .foregroundStyle(AppTheme.textFaint)
                        }
                        .padding(14)
                    }
                    .buttonStyle(.plain)
                }
                .card(padding: 0)

                SectionHeader("Server")
                VStack(spacing: 0) {
                    InfoRow(label: "Gateway", value: app.serverURL?.absoluteString ?? "Not connected")
                        .padding(14)
                    GlassDivider()
                    InfoRow(label: "Environment", value: app.deployment == .development ? "Development" : "Production")
                        .padding(14)
                    GlassDivider()
                    InfoRow(label: "Session storage", value: "iOS Keychain", monospaced: true)
                        .padding(14)
                }
                .card(padding: 0)

                Text("Hubblarr keeps only this app's gateway session on the device. Upstream service credentials never reach the phone.")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .padding(.horizontal, 4)

                VStack(spacing: 10) {
                    Button {
                        signOutPresented = true
                    } label: {
                        Label("Sign out", systemImage: "rectangle.portrait.and.arrow.right")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(SecondaryButtonStyle(fullWidth: true))
                    Button(role: .destructive) {
                        forgetPresented = true
                    } label: {
                        Text("Sign out and forget this server")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(GhostButtonStyle(destructive: true))
                }
            }
            .contentMaxWidth(700)
            .screenPadding()
            .padding(.bottom, 28)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("Account")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $passwordPresented) {
            ChangePasswordSheet()
                .environment(app)
        }
        .confirmationDialog("Sign out of Hubblarr?", isPresented: $signOutPresented, titleVisibility: .visible) {
            Button("Sign out", role: .destructive) {
                Task { await app.signOut() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("The app revokes the session on the gateway and clears its cached data.")
        }
        .confirmationDialog("Forget this server?", isPresented: $forgetPresented, titleVisibility: .visible) {
            Button("Sign out and forget", role: .destructive) {
                Task { await app.signOut(forgetServer: true) }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("The server URL is removed from this app. You will need to enter it again to reconnect.")
        }
    }

    private func settingIcon(_ symbol: String) -> some View {
        Image(systemName: symbol)
            .font(.system(size: 15, weight: .semibold))
            .foregroundStyle(AppTheme.accent)
            .frame(width: 34, height: 34)
            .background(AppTheme.accent.opacity(0.08), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
    }
}

private struct ChangePasswordSheet: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var current = ""
    @State private var new = ""
    @State private var confirm = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    FormField(title: "Current password", text: $current, placeholder: "Your password", secure: true)
                    FormField(title: "New password", text: $new, placeholder: "At least 10 characters", secure: true)
                    FormField(title: "Confirm new password", text: $confirm, placeholder: "Repeat the new password", secure: true)
                    if let error { ErrorBanner(message: error) }
                    Button {
                        Task { await change() }
                    } label: {
                        HStack {
                            if busy { ProgressView().tint(Color(hex: 0x06201B)) }
                            Text("Save password")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButtonStyle(fullWidth: true))
                    .disabled(busy || !canSave)
                    .opacity(canSave ? 1 : 0.55)
                }
                .screenPadding()
                .padding(.vertical, 14)
            }
            .background(AppBackground())
            .navigationTitle("Change password")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(AppTheme.textMuted)
                }
            }
        }
        .presentationDetents([.medium])
    }

    private var canSave: Bool {
        !current.isEmpty && new.count >= 10 && new == confirm
    }

    private func change() async {
        guard canSave else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await app.client.changePassword(current: current, new: new)
            app.showToast("Password updated", tone: .success)
            dismiss()
        } catch {
            self.error = error.userMessage
        }
    }
}

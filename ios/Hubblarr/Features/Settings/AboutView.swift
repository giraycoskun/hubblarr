import SwiftUI

struct AboutView: View {
    @Environment(AppState.self) private var app
    @Environment(\.openURL) private var openURL

    @State private var gateway: GatewayHealth?
    @State private var gatewayError: String?

    private let sourceURL = URL(string: "https://github.com/giraycoskun/hubblarr")!
    private let altStoreURL = URL(string: "https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json")!

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(eyebrow: "About", title: "Hubblarr", subtitle: "Your stack. Your server. Your rules.")

                HStack(spacing: 14) {
                    LogoMark(size: 64)
                    VStack(alignment: .leading, spacing: 3) {
                        Text("Hubblarr for iOS")
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(AppTheme.text)
                        Text("Version \(app.appVersion)")
                            .font(.caption)
                            .foregroundStyle(AppTheme.textMuted)
                        Text("Native SwiftUI client · self-signed SideStore build")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                    }
                    Spacer()
                }
                .card(padding: 16, raised: true)

                SectionHeader("Gateway")
                VStack(spacing: 0) {
                    InfoRow(label: "URL", value: app.serverURL?.absoluteString ?? "Not connected")
                        .padding(14)
                    GlassDivider()
                    InfoRow(label: "Environment", value: app.deployment == .development ? "Development" : "Production")
                        .padding(14)
                    GlassDivider()
                    InfoRow(label: "Gateway version", value: gateway?.version ?? (gatewayError == nil ? "Loading…" : "Unavailable"))
                        .padding(14)
                }
                .card(padding: 0)
                if let gatewayError {
                    Text(gatewayError)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .padding(.horizontal, 4)
                }

                SectionHeader("Open")
                VStack(spacing: 0) {
                    linkRow(symbol: "chevron.left.forwardslash.chevron.right", title: "Source code", subtitle: "github.com/giraycoskun/hubblarr", url: sourceURL)
                    GlassDivider().padding(.leading, 54)
                    linkRow(symbol: "book.closed.fill", title: "Documentation", subtitle: "Deployment, security and user stories", url: documentationURL)
                    GlassDivider().padding(.leading, 54)
                    linkRow(symbol: "shippingbox.fill", title: "SideStore source (AltStore-format)", subtitle: "Add this URL in SideStore or LiveContainer", url: altStoreURL)
                }
                .card(padding: 0)

                SectionHeader("Privacy")
                VStack(alignment: .leading, spacing: 9) {
                    privacyRow("No telemetry, analytics or third-party SDKs.", symbol: "eye.slash.fill")
                    privacyRow("Upstream service API keys and passwords stay encrypted on your gateway.", symbol: "lock.shield.fill")
                    privacyRow("This app stores its session in the iOS Keychain and caches read-only snapshots locally.", symbol: "internaldrive.fill")
                    privacyRow("Deleting the app removes its Keychain session and local cache.", symbol: "trash.fill")
                }
                .card(padding: 16)

                SectionHeader("License")
                VStack(alignment: .leading, spacing: 7) {
                    Text("Hubblarr is licensed under the GNU Affero General Public License v3.0 only. There is no warranty.")
                        .font(.caption)
                        .foregroundStyle(AppTheme.textMuted)
                        .fixedSize(horizontal: false, vertical: true)
                    Button("Read the license") {
                        if let url = URL(string: "https://www.gnu.org/licenses/agpl-3.0.html") { openURL(url) }
                    }
                    .buttonStyle(GhostButtonStyle())
                }
                .card(padding: 16)

                Button {
                    app.morePath.append(AppRoute.integrationRequest)
                } label: {
                    Label("Request an integration", systemImage: "wand.and.stars")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(SecondaryButtonStyle(fullWidth: true))
            }
            .contentMaxWidth(700)
            .screenPadding()
            .padding(.bottom, 28)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("About")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            do {
                gateway = try await app.client.gatewayHealth()
            } catch {
                gatewayError = error.userMessage
            }
        }
    }

    private var documentationURL: URL {
        app.serverURL?.appendingPathComponent("docs") ?? sourceURL
    }

    private func linkRow(symbol: String, title: String, subtitle: String, url: URL) -> some View {
        Button {
            openURL(url)
        } label: {
            HStack(spacing: 11) {
                Image(systemName: symbol)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(AppTheme.accent)
                    .frame(width: 34, height: 34)
                    .background(AppTheme.accent.opacity(0.08), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                VStack(alignment: .leading, spacing: 1) {
                    Text(title)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                    Text(subtitle)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .lineLimit(1)
                }
                Spacer()
                Image(systemName: "arrow.up.right")
                    .font(.system(size: 11, weight: .bold))
                    .foregroundStyle(AppTheme.textFaint)
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 11)
        }
        .buttonStyle(.plain)
    }

    private func privacyRow(_ text: String, symbol: String) -> some View {
        HStack(alignment: .top, spacing: 9) {
            Image(systemName: symbol)
                .font(.system(size: 11, weight: .semibold))
                .foregroundStyle(AppTheme.accent)
                .frame(width: 20)
            Text(text)
                .font(.caption)
                .foregroundStyle(AppTheme.textMuted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

struct IntegrationRequestView: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    @State private var message = ""
    @State private var contact = ""
    @State private var busy = false
    @State private var error: String?
    @State private var submitted = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(
                    eyebrow: "Feedback",
                    title: "Request an integration",
                    subtitle: "Tell the operator which service you want Hubblarr to support. This is public to the gateway, not a support ticket."
                )

                if submitted {
                    VStack(alignment: .leading, spacing: 10) {
                        HStack(spacing: 10) {
                            Image(systemName: "checkmark.seal.fill")
                                .font(.title2)
                                .foregroundStyle(AppTheme.success)
                            Text("Request received")
                                .font(.headline)
                                .foregroundStyle(AppTheme.text)
                        }
                        Text("The operator can review it in the admin console. If you left an email address, they may follow up.")
                            .font(.subheadline)
                            .foregroundStyle(AppTheme.textMuted)
                    }
                    .card(padding: 16, raised: true)
                    Button("Send another") {
                        submitted = false
                        message = ""
                        contact = ""
                    }
                    .buttonStyle(SecondaryButtonStyle(fullWidth: true))
                } else {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("What should Hubblarr support?")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(AppTheme.text)
                        TextEditor(text: $message)
                            .font(.body)
                            .scrollContentBackground(.hidden)
                            .frame(minHeight: 130)
                            .padding(8)
                            .background(AppTheme.backgroundLift, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .overlay {
                                RoundedRectangle(cornerRadius: 12, style: .continuous)
                                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
                            }
                        Text("\(message.count) / 1000")
                            .font(.caption2)
                            .foregroundStyle(AppTheme.textFaint)
                        FormField(title: "Email (optional)", text: $contact, placeholder: "you@example.com", keyboard: .emailAddress, capitalization: .never)
                    }
                    .card(padding: 16)

                    if let error { ErrorBanner(message: error) }

                    Button {
                        Task { await submit() }
                    } label: {
                        HStack {
                            if busy { ProgressView().tint(Color(hex: 0x06201B)) }
                            Text("Send request")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButtonStyle(fullWidth: true))
                    .disabled(busy || message.trimmingCharacters(in: .whitespacesAndNewlines).count < 3)
                    .opacity(message.trimmingCharacters(in: .whitespacesAndNewlines).count >= 3 ? 1 : 0.55)
                }
            }
            .contentMaxWidth(700)
            .screenPadding()
            .padding(.bottom, 26)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("Request an integration")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func submit() async {
        busy = true
        error = nil
        defer { busy = false }
        do {
            _ = try await app.client.submitIntegrationRequest(
                message: message.trimmingCharacters(in: .whitespacesAndNewlines),
                contact: contact.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : contact.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            submitted = true
        } catch {
            self.error = error.userMessage
        }
    }
}

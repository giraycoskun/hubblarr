import SwiftUI
import UIKit

struct ServiceEditorView: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    let serviceId: String?

    @State private var choosingType: Bool
    @State private var advancedExpanded = false
    @State private var type: ServiceType = .sonarr
    @State private var name = "Sonarr"
    @State private var baseUrl = ""
    @State private var apiKey = ""
    @State private var username = ""
    @State private var password = ""
    @State private var mfaCode = ""
    @State private var mfaChallenge: ServiceMfaChallenge?
    @State private var enabled = true
    @State private var headersText = ""
    @State private var loading = true
    @State private var saving = false
    @State private var testing = false
    @State private var error: String?
    @State private var testResult: ServiceTestResult?
    @State private var deletePresented = false
    @State private var webhookTesting = false
    @State private var loaded = false
    @State private var createdServiceId: String?

    private var activeServiceId: String? { serviceId ?? createdServiceId }
    private var editing: Bool { activeServiceId != nil }

    init(serviceId: String?) {
        self.serviceId = serviceId
        _choosingType = State(initialValue: serviceId == nil)
    }

    private var urlPlaceholder: String { type.urlPlaceholder }
    private var apiKeyPlaceholder: String { type.apiKeyHelp }
    private var hasSavedLogin: Bool {
        editing && !(loadedService?.username ?? "").trimmingCharacters(in: .whitespaces).isEmpty
    }
    private var legacyBeszelConnection: Bool {
        editing && type == .beszel && !hasSavedLogin
    }

    var body: some View {
        ScrollViewReader { proxy in
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                PageHeader(
                    eyebrow: editing ? "Connection" : "New connection",
                    title: editing ? (loaded && !name.isEmpty ? name : "Edit service") : "Add a service",
                    subtitle: "Hubblarr talks to your service from the gateway. Credentials are encrypted at rest."
                )
                .id("editorTop")

                if editing && !loaded {
                    if loading {
                        LoadingCard(height: 220)
                    } else {
                        unavailableState
                    }
                } else if !editing && choosingType {
                    Text("Choose the service you want Hubblarr to connect to.")
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.textMuted)
                    typeGrid
                } else {
                    if !editing { selectedTypeRow }
                    form
                    advanced
                    if let error { ErrorBanner(message: error) }
                    if let testResult { testBanner(testResult) }
                    if editing && (type == .sonarr || type == .radarr) { webhookCard }
                    buttons
                }
            }
            .contentMaxWidth(700)
            .screenPadding()
            .padding(.bottom, 30)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle(editing ? "Edit service" : "New service")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.hidden, for: .tabBar)
        .task { await load() }
        .confirmationDialog("Delete \(name)?", isPresented: $deletePresented, titleVisibility: .visible) {
            Button("Delete service", role: .destructive) {
                Task { await deleteService() }
            }
            Button("Cancel", role: .cancel) {}
        } message: {
            Text("The gateway stops managing this service. Upstream data is not touched. This cannot be undone.")
        }
        .onChange(of: choosingType) { _, _ in
            withAnimation(.easeOut(duration: 0.18)) {
                proxy.scrollTo("editorTop", anchor: .top)
            }
        }
        .onChange(of: mfaCode) { _, value in
            let digits = String(value.filter { $0.isNumber }.prefix(6))
            if digits != value { mfaCode = digits }
        }
        }
    }

    private var unavailableState: some View {
        VStack(spacing: 14) {
            EmptyStateView(
                symbol: "exclamationmark.triangle",
                title: "Service unavailable",
                message: error ?? "This service was removed or you no longer have access to it.",
                actionTitle: "Try again",
                action: { Task { await load() } }
            )
        }
        .card()
    }

    private var selectedTypeRow: some View {
        HStack(spacing: 10) {
            ServiceIcon(type: type, size: 28)
            VStack(alignment: .leading, spacing: 1) {
                Text(type.meta.label)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                Text(type.meta.hint)
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
            }
            Spacer()
            Button("Change") {
                choosingType = true
            }
            .font(.caption.weight(.semibold))
            .foregroundStyle(AppTheme.accent)
            .padding(.horizontal, 12)
            .frame(minHeight: 40)
            .background(AppTheme.surfaceRaised, in: Capsule())
            .overlay { Capsule().strokeBorder(AppTheme.stroke, lineWidth: 1) }
        }
        .card(padding: 13)
    }

    private var typeGrid: some View {
        VStack(alignment: .leading, spacing: 16) {
            ForEach(ServiceGroup.allCases, id: \.rawValue) { group in
                let options = ServiceType.selectable.filter { $0.meta.group == group }
                if !options.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 7) {
                            ServiceGroupIcon(group: group, size: 22)
                            Text(group.title)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(AppTheme.textMuted)
                        }
                        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 9) {
                            ForEach(options, id: \.self) { option in
                                Button {
                                    let previousDefault = type.meta.label
                                    type = option
                                    apiKey = ""
                                    username = ""
                                    password = ""
                                    mfaCode = ""
                                    mfaChallenge = nil
                                    testResult = nil
                                    choosingType = false
                                    if name.trimmingCharacters(in: .whitespaces).isEmpty || name == previousDefault {
                                        name = option.meta.label
                                    }
                                } label: {
                                    VStack(spacing: 7) {
                                        ServiceIcon(type: option, size: 34)
                                        Text(option.meta.label)
                                            .font(.caption2.weight(.semibold))
                                            .foregroundStyle(AppTheme.text)
                                            .lineLimit(1)
                                            .minimumScaleFactor(0.7)
                                        Text(option.meta.hint)
                                            .font(.system(size: 8))
                                            .foregroundStyle(AppTheme.textFaint)
                                            .lineLimit(2)
                                            .multilineTextAlignment(.center)
                                            .frame(height: 20)
                                    }
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 10)
                                    .background(AppTheme.surface, in: RoundedRectangle(cornerRadius: 15, style: .continuous))
                                    .overlay {
                                        RoundedRectangle(cornerRadius: 15, style: .continuous)
                                            .strokeBorder(AppTheme.stroke, lineWidth: 1)
                                    }
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
        }
    }

    private var form: some View {
        VStack(spacing: 14) {
            if editing {
                HStack(spacing: 9) {
                    ServiceIcon(type: type, size: 30)
                    Text(type.meta.label)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                    Spacer()
                    Badge(text: enabled ? "Enabled" : "Disabled", tone: enabled ? .success : .muted)
                }
            }
            FormField(title: "Display name", text: $name, placeholder: "Living room Sonarr")
            FormField(
                title: "Server URL",
                text: $baseUrl,
                placeholder: urlPlaceholder,
                keyboard: .URL,
                capitalization: .never
            )
            Text(type.meta.credential == .none
                ? "Use the published status page URL, or the hub root URL for the default status page."
                : "Include the base path if your reverse proxy uses one.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .frame(maxWidth: .infinity, alignment: .leading)

            if type.meta.credential == .apiKey {
                FormField(
                    title: "API key",
                    text: $apiKey,
                    placeholder: editing ? "Leave blank to keep the current key" : "Paste the API key",
                    secure: true,
                    capitalization: .never
                )
                Text("Where to find it: \(apiKeyPlaceholder)")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else if type.meta.credential == .login {
                FormField(
                    title: type.loginLabel,
                    text: $username,
                    placeholder: type.loginPlaceholder,
                    keyboard: type == .beszel ? .emailAddress : .default,
                    capitalization: .never
                )
                FormField(
                    title: "Password",
                    text: $password,
                    placeholder: hasSavedLogin ? "Leave blank to keep" : "Your password",
                    secure: true
                )
                if let loginHint = type.loginHint {
                    Text(loginHint)
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if legacyBeszelConnection {
                    Text("This connection was saved with an API key. Enter your Beszel email and password to switch to password sign-in; the old key is removed when you save.")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .frame(maxWidth: .infinity, alignment: .leading)
                } else if editing {
                    Text("Leave the password blank to keep the current one.")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
                if type == .beszel {
                    FormField(
                        title: "MFA code (optional)",
                        text: $mfaCode,
                        placeholder: "6-digit code from email",
                        keyboard: .numberPad,
                        capitalization: .never
                    )
                    Text(mfaChallenge == nil
                        ? "If MFA is enabled, leave this blank and test or save to send a code to your Beszel email, then enter the 6-digit code here."
                        : "Code sent to your Beszel email. Enter the latest 6-digit code before it expires.")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                Text("No credentials required. Hubblarr reads the public status page; append /status/<slug> when it is not the default one.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }

            Toggle(isOn: $enabled) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Enabled")
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(AppTheme.text)
                    Text("Disabled services stay configured but are hidden from dashboards.")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                }
            }
            .tint(AppTheme.accent)
            Text("Saving an enabled service tests the connection automatically.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .card(padding: 16)
    }

    private var advanced: some View {
        DisclosureGroup(isExpanded: $advancedExpanded) {
            VStack(alignment: .leading, spacing: 8) {
                Text("Optional JSON object for proxy authentication such as Cloudflare Access or Pangolin. Stored encrypted.")
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textFaint)
                TextEditor(text: $headersText)
                    .font(.caption.monospaced())
                    .scrollContentBackground(.hidden)
                    .frame(minHeight: 92)
                    .padding(8)
                    .background(AppTheme.backgroundLift, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay {
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .strokeBorder(AppTheme.stroke, lineWidth: 1)
                    }
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
            }
            .padding(.top, 8)
        } label: {
            HStack {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Custom headers (optional)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(AppTheme.text)
                    Text("Proxy authentication, stored encrypted")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                }
                Spacer()
            }
        }
        .tint(AppTheme.accent)
        .card(padding: 16)
    }

    private var buttons: some View {
        VStack(spacing: 10) {
            Button {
                Task { await save() }
            } label: {
                HStack {
                    if saving { ProgressView().tint(Color(hex: 0x06201B)) }
                    Text(editing ? "Save changes" : "Add service")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButtonStyle(fullWidth: true))
            .disabled(saving || !canSubmit)
            .opacity(canSubmit ? 1 : 0.55)

            if editing {
                HStack(spacing: 10) {
                    Button {
                        Task { await testConnection() }
                    } label: {
                        HStack(spacing: 6) {
                            if testing { ProgressView() } else { Image(systemName: "bolt.horizontal") }
                            Text("Test connection")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(SecondaryButtonStyle(fullWidth: true))
                    .disabled(testing || saving)

                    Button {
                        deletePresented = true
                    } label: {
                        Label("Delete", systemImage: "trash")
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(AnyButtonStyle(DestructiveActionButtonStyle()))
                }
            }
        }
    }

    private var webhookCard: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack {
                Eyebrow(text: "Service webhook")
                Spacer()
                if let url = webhookURL {
                    ShareLink(item: url) {
                        Image(systemName: "square.and.arrow.up")
                            .foregroundStyle(AppTheme.textMuted)
                    }
                    .accessibilityLabel("Share webhook URL")
                }
            }
            Text(webhookURL?.absoluteString ?? "No webhook URL was returned. Save the service again to generate one.")
                .font(.caption2.monospaced())
                .foregroundStyle(AppTheme.textMuted)
                .textSelection(.enabled)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 9) {
                Button("Copy URL") {
                    if let url = webhookURL {
                        UIPasteboard.general.string = url.absoluteString
                        app.showToast("Webhook URL copied", tone: .success)
                    }
                }
                .buttonStyle(GhostButtonStyle())
                Button {
                    Task { await testWebhook() }
                } label: {
                    if webhookTesting {
                        ProgressView()
                    } else {
                        Text("Send test event")
                    }
                }
                .buttonStyle(GhostButtonStyle())
                .disabled(webhookTesting)
            }
            Text("Hubblarr checks this server and its library in the background for access problems, additions, deletions and upgrades. To also receive grabs, imports, renames and health events, paste this URL into Sonarr or Radarr under Settings → Connect → Add → Webhook.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
        }
        .card(padding: 16)
    }

    private var webhookURL: URL? {
        guard let value = loadedService?.webhookUrl, !value.isEmpty else { return nil }
        return URL(string: value)
    }

    @State private var loadedService: ServiceSummary?

    private var canSubmit: Bool {
        guard !name.trimmingCharacters(in: .whitespaces).isEmpty,
              !baseUrl.trimmingCharacters(in: .whitespaces).isEmpty
        else { return false }
        if type.meta.credential == .none {
            return true
        }
        if type.meta.credential == .apiKey {
            return editing || !apiKey.trimmingCharacters(in: .whitespaces).isEmpty
        }
        let usernameEntered = !username.trimmingCharacters(in: .whitespaces).isEmpty
        return usernameEntered && (hasSavedLogin || !password.isEmpty)
    }

    private func load() async {
        guard let serviceId, !loaded else {
            if serviceId == nil { loaded = true; loading = false }
            return
        }
        loading = true
        error = nil
        do {
            let service = try await app.client.service(id: serviceId)
            loadedService = service
            type = service.type
            name = service.name
            baseUrl = service.baseUrl
            username = service.username ?? ""
            enabled = service.enabled
            loaded = true
        } catch {
            self.error = error.userMessage
        }
        loading = false
    }

    private func parseHeaders() throws -> [String: String]? {
        let trimmed = headersText.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty { return nil }
        guard let data = trimmed.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data),
              let dictionary = object as? [String: Any]
        else {
            throw HeaderError.invalid
        }
        var result: [String: String] = [:]
        for (key, value) in dictionary {
            guard let value = value as? String else { throw HeaderError.nonString }
            result[key] = value
        }
        return result
    }

    private func draftPatch() throws -> ServicePatch {
        let headers = try parseHeaders()
        let code = mfaCode.trimmingCharacters(in: .whitespaces)
        return ServicePatch(
            name: name.trimmingCharacters(in: .whitespaces),
            type: nil,
            baseUrl: baseUrl.trimmingCharacters(in: .whitespaces),
            apiKey: apiKey.trimmingCharacters(in: .whitespaces).isEmpty ? nil : apiKey.trimmingCharacters(in: .whitespaces),
            username: username.trimmingCharacters(in: .whitespaces).isEmpty ? nil : username.trimmingCharacters(in: .whitespaces),
            password: password.isEmpty ? nil : password,
            headers: headers,
            enabled: enabled,
            mfaCode: type == .beszel && !code.isEmpty ? code : nil,
            otpId: type == .beszel && !code.isEmpty ? mfaChallenge?.otpId : nil
        )
    }

    private func applyTestResult(_ result: ServiceTestResult) {
        testResult = result
        if result.mfaRequired == true, let challenge = result.mfaChallenge {
            mfaChallenge = challenge
            mfaCode = ""
        } else if result.ok {
            mfaChallenge = nil
            mfaCode = ""
        }
    }

    private func save() async {
        guard canSubmit, !saving else { return }
        saving = true
        error = nil
        testResult = nil
        defer { saving = false }
        do {
            let wasEditing = activeServiceId != nil
            let headers = try parseHeaders()
            let trimmedName = name.trimmingCharacters(in: .whitespaces)
            let trimmedUrl = baseUrl.trimmingCharacters(in: .whitespaces)
            let trimmedKey = apiKey.trimmingCharacters(in: .whitespaces)
            let trimmedUsername = username.trimmingCharacters(in: .whitespaces)
            let savedId: String
            if let existingId = activeServiceId {
                let patch = ServicePatch(
                    name: trimmedName,
                    type: nil,
                    baseUrl: trimmedUrl,
                    apiKey: trimmedKey.isEmpty ? nil : trimmedKey,
                    username: trimmedUsername.isEmpty ? nil : trimmedUsername,
                    password: password.isEmpty ? nil : password,
                    headers: headers,
                    enabled: enabled
                )
                let updated = try await app.client.updateService(id: existingId, patch: patch)
                loadedService = updated
                savedId = existingId
            } else {
                let input = ServiceInput(
                    name: trimmedName,
                    type: type,
                    baseUrl: trimmedUrl,
                    apiKey: trimmedKey.isEmpty ? nil : trimmedKey,
                    username: trimmedUsername.isEmpty ? nil : trimmedUsername,
                    password: password.isEmpty ? nil : password,
                    headers: headers,
                    enabled: enabled
                )
                let created = try await app.client.createService(input)
                createdServiceId = created.id
                loadedService = created
                loaded = true
                savedId = created.id
            }
            app.bumpServicesRevision()
            await app.client.clearCachedResponses()
            let serviceName = loadedService?.name ?? trimmedName
            if !enabled {
                app.showToast(wasEditing ? "Service updated" : "\(serviceName) added", tone: .success)
                dismiss()
                return
            }
            let result = try await app.client.testService(id: savedId, draft: try draftPatch())
            app.updateServiceHealth(result, for: savedId)
            applyTestResult(result)
            if result.ok {
                let connected = [result.appName ?? serviceName, result.version]
                    .compactMap { $0 }
                    .joined(separator: " ")
                app.showToast("Connected to \(connected)", tone: .success)
                dismiss()
            } else {
                app.showToast(result.message ?? "Connection failed", tone: .error)
            }
        } catch let error as HeaderError {
            self.error = error.message
        } catch {
            self.error = error.userMessage
        }
    }

    private func testConnection() async {
        guard let serviceId = activeServiceId else { return }
        testing = true
        error = nil
        testResult = nil
        defer { testing = false }
        do {
            let patch = try draftPatch()
            let result = try await app.client.testService(id: serviceId, draft: patch)
            applyTestResult(result)
        } catch let error as HeaderError {
            self.error = error.message
        } catch {
            self.error = error.userMessage
        }
    }

    private func testWebhook() async {
        guard let serviceId = activeServiceId else { return }
        webhookTesting = true
        defer { webhookTesting = false }
        do {
            let result = try await app.client.testWebhook(id: serviceId)
            app.showToast(
                result.created > 0
                    ? "Test event created \(result.created) notification\(result.created == 1 ? "" : "s")"
                    : "Test sent, but that category is turned off in notification preferences",
                tone: result.created > 0 ? .success : .info
            )
            await app.refreshUnread()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func deleteService() async {
        guard let serviceId = activeServiceId else { return }
        do {
            try await app.client.deleteService(id: serviceId)
            app.showToast("Service removed", tone: .success)
            app.bumpServicesRevision()
            await app.client.clearCachedResponses()
            dismiss()
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func testBanner(_ result: ServiceTestResult) -> some View {
        let mfaRequired = result.mfaRequired == true
        let tone = result.ok ? AppTheme.success : mfaRequired ? AppTheme.warning : AppTheme.danger
        return HStack(alignment: .top, spacing: 9) {
            Image(systemName: result.ok ? "checkmark.seal.fill" : mfaRequired ? "key.fill" : "xmark.octagon.fill")
                .foregroundStyle(tone)
            VStack(alignment: .leading, spacing: 2) {
                Text(result.ok
                    ? "Connected to \(result.appName ?? "service")"
                    : mfaRequired ? "MFA code required" : "Connection failed")
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                Text(result.ok
                    ? [result.version, "\(result.latencyMs) ms"].compactMap { $0 }.joined(separator: " · ")
                    : (result.message ?? "No response"))
                    .font(.caption2)
                    .foregroundStyle(AppTheme.textMuted)
            }
            Spacer()
        }
        .padding(13)
        .background(tone.opacity(0.08), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(tone.opacity(0.18), lineWidth: 1)
        }
    }
}

private enum HeaderError: Error {
    case invalid
    case nonString

    var message: String {
        switch self {
        case .invalid: "Custom headers must be a valid JSON object."
        case .nonString: "Every custom header value must be a string."
        }
    }
}

struct FormField: View {
    let title: String
    @Binding var text: String
    var placeholder: String = ""
    var secure: Bool = false
    var keyboard: UIKeyboardType = .default
    var capitalization: TextInputAutocapitalization = .sentences

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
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
            .keyboardType(keyboard)
            .textInputAutocapitalization(capitalization)
            .autocorrectionDisabled()
            .accessibilityLabel(title)
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .background(AppTheme.backgroundLift, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: 12, style: .continuous)
                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
            }
        }
    }
}

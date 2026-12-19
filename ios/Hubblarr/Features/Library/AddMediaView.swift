import SwiftUI

struct AddMediaView: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss

    let services: [ServiceSummary]
    let preselectedServiceId: String?

    private enum Step {
        case search
        case configure
    }

    @State private var step: Step = .search
    @State private var serviceId = ""
    @State private var search = ""
    @State private var debounced = ""
    @State private var results: [LookupResult] = []
    @State private var candidate: LookupResult?
    @State private var options: AddOptions?
    @State private var qualityProfileId: Int?
    @State private var rootFolderPath = ""
    @State private var monitored = true
    @State private var monitor: SeriesMonitor = .all
    @State private var searchOnAdd = true
    @State private var loading = false
    @State private var adding = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if services.isEmpty {
                        EmptyStateView(
                            symbol: "plus.app",
                            title: "Connect a library first",
                            message: "Add Sonarr or Radarr in Settings, then come back to add media."
                        )
                    } else if step == .search {
                        searchStep
                    } else {
                        configureStep
                    }
                }
                .contentMaxWidth(620)
                .screenPadding()
                .padding(.vertical, 12)
            }
            .background(AppBackground())
            .navigationTitle(step == .search ? "Add media" : (candidate?.title ?? "Add media"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(step == .search ? "Cancel" : "Back") {
                        if step == .configure {
                            step = .search
                            error = nil
                        } else {
                            dismiss()
                        }
                    }
                    .foregroundStyle(AppTheme.textMuted)
                }
                if step == .configure {
                    ToolbarItem(placement: .confirmationAction) {
                        Button {
                            Task { await add() }
                        } label: {
                            if adding { ProgressView() } else { Text("Add").fontWeight(.semibold) }
                        }
                        .disabled(!canAdd || adding)
                        .accessibilityIdentifier("add-media-confirm")
                    }
                }
            }
            .task {
                serviceId = preselectedServiceId.flatMap { id in
                    services.contains(where: { $0.id == id }) ? id : nil
                } ?? services.first?.id ?? ""
            }
            .task(id: search) {
                try? await Task.sleep(for: .milliseconds(320))
                guard !Task.isCancelled else { return }
                debounced = search
            }
            .task(id: "\(serviceId)|\(debounced)") {
                await runLookup()
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
    }

    private var searchStep: some View {
        VStack(alignment: .leading, spacing: 14) {
            if services.count > 1 {
                ScrollView(.horizontal) {
                    HStack(spacing: 8) {
                        ForEach(services) { service in
                            FilterChip(title: service.name, selected: service.id == serviceId) {
                                serviceId = service.id
                                results = []
                                candidate = nil
                                error = nil
                            }
                        }
                    }
                }
                .scrollIndicators(.hidden)
            }

            SearchField(text: $search, placeholder: "Search \(services.first(where: { $0.id == serviceId })?.name ?? "to add")")

            if loading {
                HStack {
                    Spacer()
                    ProgressView().tint(AppTheme.accent)
                    Spacer()
                }
                .padding(.vertical, 24)
            }
            if let error {
                ErrorBanner(message: error)
            }
            if !loading, debounced.count >= 2, results.isEmpty, error == nil {
                Text("No matches. Try another title.")
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.textMuted)
                    .padding(.vertical, 12)
            }

            LazyVStack(spacing: 0) {
                ForEach(Array(results.enumerated()), id: \.element.id) { index, result in
                    Button {
                        choose(result)
                    } label: {
                        LookupRow(result: result)
                    }
                    .buttonStyle(.plain)
                    .disabled(result.alreadyAdded)
                    .accessibilityIdentifier("lookup-\(result.title)")
                    if index < results.count - 1 {
                        GlassDivider().padding(.leading, 66)
                    }
                }
            }
            .card(padding: 0)

            Text("Search uses the metadata source configured in the selected service. Nothing is added until you confirm.")
                .font(.caption2)
                .foregroundStyle(AppTheme.textFaint)
                .padding(.horizontal, 4)
        }
    }

    private var configureStep: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let candidate {
                HStack(alignment: .top, spacing: 14) {
                    RemoteImage(path: candidate.poster, title: candidate.title)
                        .frame(width: 92, height: 138)
                        .clipShape(RoundedRectangle(cornerRadius: 13, style: .continuous))
                    VStack(alignment: .leading, spacing: 6) {
                        Text(candidate.title)
                            .font(.title3.weight(.semibold))
                            .foregroundStyle(AppTheme.text)
                        Text([candidate.year.map(String.init), candidate.kind == .series ? "TV series" : "Movie"].compactMap { $0 }.joined(separator: " · "))
                            .font(.caption)
                            .foregroundStyle(AppTheme.textMuted)
                        if let overview = candidate.overview {
                            Text(overview)
                                .font(.footnote)
                                .foregroundStyle(AppTheme.textMuted)
                                .lineLimit(5)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                }
                .card(padding: 15)
            }

            if let options {
                VStack(spacing: 14) {
                    menuRow(
                        title: "Quality profile",
                        value: options.qualityProfiles.first(where: { $0.id == qualityProfileId })?.name ?? "Choose"
                    ) {
                        ForEach(options.qualityProfiles) { profile in
                            Button(profile.name) { qualityProfileId = profile.id }
                        }
                    }
                    GlassDivider()
                    menuRow(
                        title: "Root folder",
                        value: options.rootFolders.first(where: { $0.path == rootFolderPath }).map {
                            "\($0.path)\($0.freeSpace.map { " · \(Format.bytes($0)) free" } ?? "")"
                        } ?? "Choose"
                    ) {
                        ForEach(options.rootFolders) { folder in
                            Button(folder.path) { rootFolderPath = folder.path }
                        }
                    }
                }
                .card(padding: 16)

                VStack(spacing: 14) {
                    if isSonarr {
                        VStack(alignment: .leading, spacing: 7) {
                            menuRow(
                                title: "Monitor episodes",
                                value: monitor.label
                            ) {
                                ForEach(SeriesMonitor.allCases, id: \.self) { option in
                                    Button {
                                        monitor = option
                                    } label: {
                                        if monitor == option {
                                            Label(option.label, systemImage: "checkmark")
                                        } else {
                                            Text(option.label)
                                        }
                                    }
                                }
                            }
                            .accessibilityIdentifier("add-monitor")
                            Text(monitor.detail)
                                .font(.caption2)
                                .foregroundStyle(AppTheme.textFaint)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    } else {
                        Toggle(isOn: $monitored) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Monitor this title")
                                    .font(.subheadline.weight(.medium))
                                    .foregroundStyle(AppTheme.text)
                                Text("Future releases are tracked automatically.")
                                    .font(.caption2)
                                    .foregroundStyle(AppTheme.textFaint)
                            }
                        }
                        .tint(AppTheme.accent)
                    }
                    GlassDivider()
                    Toggle(isOn: $searchOnAdd) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Search now")
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(AppTheme.text)
                            Text("Ask the service to look for releases immediately.")
                                .font(.caption2)
                                .foregroundStyle(AppTheme.textFaint)
                        }
                    }
                    .tint(AppTheme.accent)
                }
                .card(padding: 16)
            } else {
                LoadingCard(height: 150)
            }

            if let error {
                ErrorBanner(message: error)
            }

            Button {
                Task { await add() }
            } label: {
                HStack {
                    if adding { ProgressView().tint(Color(hex: 0x06201B)) }
                    Text("Add to library")
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(PrimaryButtonStyle(fullWidth: true))
            .disabled(!canAdd || adding)
            .opacity(canAdd ? 1 : 0.55)
        }
    }

    private func menuRow<Content: View>(
        title: String,
        value: String,
        @ViewBuilder content: () -> Content
    ) -> some View {
        HStack {
            Text(title)
                .font(.subheadline)
                .foregroundStyle(AppTheme.textMuted)
            Spacer()
            Menu {
                content()
            } label: {
                HStack(spacing: 5) {
                    Text(value)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(AppTheme.text)
                        .lineLimit(1)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 9, weight: .bold))
                        .foregroundStyle(AppTheme.textFaint)
                }
            }
        }
    }

    private var canAdd: Bool {
        candidate != nil && qualityProfileId != nil && !rootFolderPath.isEmpty && options != nil
    }

    private var isSonarr: Bool {
        services.contains(where: { $0.id == serviceId && $0.type == .sonarr })
    }

    private func choose(_ result: LookupResult) {
        candidate = result
        qualityProfileId = nil
        rootFolderPath = ""
        monitor = .all
        options = nil
        error = nil
        step = .configure
        Task { await loadOptions() }
    }

    private func runLookup() async {
        guard services.contains(where: { $0.id == serviceId }), debounced.trimmingCharacters(in: .whitespaces).count >= 2 else {
            results = []
            return
        }
        loading = true
        error = nil
        do {
            results = try await app.client.lookup(serviceId: serviceId, term: debounced.trimmingCharacters(in: .whitespaces))
        } catch {
            if !isCancelled(error) { self.error = error.userMessage }
        }
        loading = false
    }

    private func loadOptions() async {
        guard !serviceId.isEmpty else { return }
        do {
            let fetched = try await app.client.addOptions(serviceId: serviceId)
            options = fetched
            qualityProfileId = fetched.qualityProfiles.first?.id
            rootFolderPath = fetched.rootFolders.first?.path ?? ""
        } catch {
            self.error = error.userMessage
        }
    }

    private func add() async {
        guard let candidate, let qualityProfileId, !rootFolderPath.isEmpty, !adding else { return }
        adding = true
        error = nil
        defer { adding = false }
        do {
            let outcome = try await app.client.addMedia(
                serviceId: serviceId,
                body: AddMediaBody(
                    lookupId: candidate.lookupId,
                    qualityProfileId: qualityProfileId,
                    rootFolderPath: rootFolderPath,
                    monitored: isSonarr ? monitor != .none : monitored,
                    search: searchOnAdd,
                    seasonNumbers: nil,
                    monitor: isSonarr ? monitor : nil
                )
            )
            app.showToast(outcome.message, tone: .success)
            app.bumpLibraryRevision()
            dismiss()
        } catch {
            self.error = error.userMessage
        }
    }
}

private struct LookupRow: View {
    let result: LookupResult

    var body: some View {
        HStack(spacing: 11) {
            RemoteImage(path: result.poster, title: result.title)
                .frame(width: 46, height: 68)
                .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            VStack(alignment: .leading, spacing: 3) {
                Text(result.title)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(2)
                Text([result.year.map(String.init), result.network, result.kind == .series ? "TV" : "Movie"].compactMap { $0 }.joined(separator: " · "))
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
                    .lineLimit(1)
            }
            Spacer()
            if result.alreadyAdded {
                Badge(text: "Added", tone: .muted, symbol: "checkmark")
            } else {
                Badge(text: "Add", tone: .accent)
            }
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 9)
        .contentShape(Rectangle())
        .opacity(result.alreadyAdded ? 0.55 : 1)
    }
}

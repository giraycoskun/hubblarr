import SwiftUI

struct MembersView: View {
    @Environment(AppState.self) private var app

    @State private var members: [UserWithGrants] = []
    @State private var services: [ServiceSummary] = []
    @State private var loading = true
    @State private var error: String?
    @State private var addPresented = false
    @State private var resetTarget: UserWithGrants?
    @State private var deleteTarget: UserWithGrants?
    @State private var deleting = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                PageHeader(
                    eyebrow: "Household",
                    title: "Members",
                    subtitle: "Give people their own login and only the services they need."
                ) {
                    if app.canManageHousehold {
                        Button {
                            addPresented = true
                        } label: {
                            Label("Invite", systemImage: "plus")
                        }
                        .buttonStyle(PrimaryButtonStyle())
                    }
                }

                if let error { ErrorBanner(message: error) { Task { await load() } } }
                if loading && members.isEmpty {
                    LoadingCard(height: 150)
                } else if members.isEmpty {
                    EmptyStateView(
                        symbol: "person.2",
                        title: "No members",
                        message: "Create a member account to share selected services without sharing the owner's upstream credentials."
                    )
                    .card()
                } else {
                    ForEach(members) { member in
                        MemberCard(
                            member: member,
                            services: services,
                            onSave: { ids in Task { await setGrants(member, ids: ids) } },
                            onReset: { resetTarget = member },
                            onDelete: { deleteTarget = member }
                        )
                    }
                }
            }
            .contentMaxWidth(700)
            .screenPadding()
            .padding(.bottom, 26)
        }
        .background(AppBackground())
        .scrollIndicators(.hidden)
        .navigationTitle("Members")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await load() }
        .task { await load() }
        .sheet(isPresented: $addPresented) {
            AddMemberSheet { await load() }
                .environment(app)
        }
        .sheet(item: $resetTarget) { target in
            ResetPasswordSheet(member: target)
                .environment(app)
        }
        .confirmationDialog(
            "Remove \(deleteTarget?.user.displayName ?? "member")?",
            isPresented: Binding(
                get: { deleteTarget != nil },
                set: { if !$0 { deleteTarget = nil } }
            ),
            titleVisibility: .visible
        ) {
            Button("Remove member", role: .destructive) {
                if let target = deleteTarget { Task { await delete(target) } }
            }
            Button("Cancel", role: .cancel) { deleteTarget = nil }
        } message: {
            Text("Their sessions are revoked. This removes the account from this gateway, not any upstream service.")
        }
    }

    private func load() async {
        guard app.canManageHousehold else {
            loading = false
            return
        }
        loading = true
        error = nil
        do {
            async let users = app.client.users()
            async let services = app.client.services()
            members = try await users
            self.services = try await services
        } catch {
            if !isCancelled(error) { self.error = error.userMessage }
        }
        loading = false
    }

    private func setGrants(_ member: UserWithGrants, ids: [String]) async {
        do {
            let updated = try await app.client.setGrants(userId: member.user.id, serviceIds: ids)
            if let index = members.firstIndex(where: { $0.id == updated.id }) {
                members[index] = updated
            }
            app.showToast("Access updated for \(member.user.displayName)", tone: .success)
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
    }

    private func delete(_ member: UserWithGrants) async {
        deleting = true
        defer { deleting = false }
        do {
            try await app.client.deleteUser(userId: member.user.id)
            members.removeAll { $0.id == member.id }
            app.showToast("Member removed", tone: .success)
        } catch {
            app.showToast(error.userMessage, tone: .error)
        }
        deleteTarget = nil
    }
}

private struct MemberCard: View {
    @Environment(AppState.self) private var app
    let member: UserWithGrants
    let services: [ServiceSummary]
    let onSave: ([String]) -> Void
    let onReset: () -> Void
    let onDelete: () -> Void

    @State private var selected: [String]
    @State private var saving = false

    init(
        member: UserWithGrants,
        services: [ServiceSummary],
        onSave: @escaping ([String]) -> Void,
        onReset: @escaping () -> Void,
        onDelete: @escaping () -> Void
    ) {
        self.member = member
        self.services = services
        self.onSave = onSave
        self.onReset = onReset
        self.onDelete = onDelete
        _selected = State(initialValue: member.serviceIds)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 11) {
                Avatar(initials: member.user.initials, size: 42)
                VStack(alignment: .leading, spacing: 2) {
                    Text(member.user.displayName)
                        .font(.headline)
                        .foregroundStyle(AppTheme.text)
                    Text("@\(member.user.username) · \(member.user.role.rawValue)")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                }
                Spacer()
                Menu {
                    Button {
                        onReset()
                    } label: {
                        Label("Reset password", systemImage: "key")
                    }
                    if member.user.role != .owner {
                        Button(role: .destructive) {
                            onDelete()
                        } label: {
                            Label("Remove member", systemImage: "person.badge.minus")
                        }
                    }
                } label: {
                    Image(systemName: "ellipsis")
                        .font(.system(size: 15, weight: .bold))
                        .foregroundStyle(AppTheme.textMuted)
                        .frame(width: 34, height: 30)
                        .background(AppTheme.backgroundLift, in: Capsule())
                }
                .accessibilityLabel("\(member.user.displayName) actions")
            }

            if member.user.role == .owner {
                Text("The owner can manage every service and setting.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
            } else if services.isEmpty {
                Text("Add a service before granting access.")
                    .font(.caption)
                    .foregroundStyle(AppTheme.textMuted)
            } else {
                VStack(alignment: .leading, spacing: 11) {
                    ForEach(ServiceGroup.allCases, id: \.rawValue) { group in
                        let groupServices = services.filter { $0.type.meta.group == group }
                        if !groupServices.isEmpty {
                            VStack(alignment: .leading, spacing: 3) {
                                HStack(spacing: 6) {
                                    ServiceGroupIcon(group: group, size: 20)
                                    Text(group.title)
                                        .font(.caption2.weight(.bold))
                                        .foregroundStyle(AppTheme.textMuted)
                                }
                                .padding(.top, 2)
                                VStack(spacing: 0) {
                                    ForEach(Array(groupServices.enumerated()), id: \.element.id) { index, service in
                                        HStack(spacing: 9) {
                                            ServiceIcon(type: service.type, size: 26)
                                            Text(service.name)
                                                .font(.subheadline)
                                                .foregroundStyle(AppTheme.text)
                                            Spacer()
                                            Toggle("", isOn: Binding(
                                                get: { selected.contains(service.id) },
                                                set: { value in
                                                    if value {
                                                        selected.append(service.id)
                                                    } else {
                                                        selected.removeAll { $0 == service.id }
                                                    }
                                                }
                                            ))
                                            .labelsHidden()
                                            .tint(AppTheme.accent)
                                            .accessibilityLabel("Access to \(service.name)")
                                        }
                                        .padding(.vertical, 6)
                                        if index < groupServices.count - 1 {
                                            GlassDivider().padding(.leading, 35)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                if changed {
                    Button {
                        saving = true
                        onSave(selected)
                        Task { try? await Task.sleep(for: .milliseconds(400)); saving = false }
                    } label: {
                        HStack {
                            if saving { ProgressView() }
                            Text("Save access")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButtonStyle(fullWidth: true))
                    .disabled(saving)
                } else {
                    Text("Access updated")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                }
            }
        }
        .card(padding: 15)
    }

    private var changed: Bool {
        Set(selected).sorted() != Set(member.serviceIds).sorted()
    }
}

private struct AddMemberSheet: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss
    let onCreated: () async -> Void

    @State private var displayName = ""
    @State private var username = ""
    @State private var password = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    FormField(title: "Name", text: $displayName, placeholder: "Alex")
                    FormField(title: "Username", text: $username, placeholder: "alex", capitalization: .never)
                    FormField(title: "Password", text: $password, placeholder: "At least 10 characters", secure: true)
                    Text("The member can sign in immediately. You choose their service access after creating the account.")
                        .font(.caption2)
                        .foregroundStyle(AppTheme.textFaint)
                    if let error { ErrorBanner(message: error) }
                    Button {
                        Task { await create() }
                    } label: {
                        HStack {
                            if busy { ProgressView().tint(Color(hex: 0x06201B)) }
                            Text("Create member")
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(PrimaryButtonStyle(fullWidth: true))
                    .disabled(busy || !canCreate)
                    .opacity(canCreate ? 1 : 0.55)
                }
                .screenPadding()
                .padding(.vertical, 14)
            }
            .background(AppBackground())
            .navigationTitle("Add member")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                        .foregroundStyle(AppTheme.textMuted)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }

    private var canCreate: Bool {
        !displayName.trimmingCharacters(in: .whitespaces).isEmpty
            && username.trimmingCharacters(in: .whitespaces).count >= 3
            && password.count >= 10
    }

    private func create() async {
        guard canCreate else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            let created = try await app.client.createUser(
                username: username.trimmingCharacters(in: .whitespaces),
                displayName: displayName.trimmingCharacters(in: .whitespaces),
                password: password
            )
            app.showToast("\(created.user.displayName) can now sign in", tone: .success)
            dismiss()
            await onCreated()
        } catch {
            self.error = error.userMessage
        }
    }
}

private struct ResetPasswordSheet: View {
    @Environment(AppState.self) private var app
    @Environment(\.dismiss) private var dismiss
    let member: UserWithGrants

    @State private var password = ""
    @State private var busy = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 14) {
                Text("Set a new password for \(member.user.displayName). Other sessions are revoked.")
                    .font(.subheadline)
                    .foregroundStyle(AppTheme.textMuted)
                FormField(title: "New password", text: $password, placeholder: "At least 10 characters", secure: true)
                if let error { ErrorBanner(message: error) }
                Spacer()
                Button {
                    Task { await reset() }
                } label: {
                    HStack {
                        if busy { ProgressView().tint(Color(hex: 0x06201B)) }
                        Text("Reset password")
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(PrimaryButtonStyle(fullWidth: true))
                .disabled(busy || password.count < 10)
                .opacity(password.count >= 10 ? 1 : 0.55)
            }
            .padding(18)
            .background(AppBackground())
            .navigationTitle("Reset password")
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

    private func reset() async {
        guard password.count >= 10 else { return }
        busy = true
        error = nil
        defer { busy = false }
        do {
            try await app.client.resetUserPassword(userId: member.user.id, newPassword: password)
            app.showToast("Password reset for \(member.user.displayName)", tone: .success)
            dismiss()
        } catch {
            self.error = error.userMessage
        }
    }
}

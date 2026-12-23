import SwiftUI
import UIKit

extension Color {
    init(hex: UInt32, alpha: Double = 1) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: alpha
        )
    }
}

extension HexColor {
    var color: Color { Color(hex: hex) }
}

enum AppTheme {
    static let background = Color(hex: 0x07090C)
    static let backgroundLift = Color(hex: 0x0A0E13)
    static let surface = Color(hex: 0x11161D)
    static let surfaceRaised = Color(hex: 0x171E27)
    static let surfaceSoft = Color(hex: 0x0D1218)
    static let stroke = Color.white.opacity(0.075)
    static let strokeStrong = Color.white.opacity(0.13)
    static let text = Color(hex: 0xF2F6F7)
    static let textMuted = Color(hex: 0x93A3B0)
    static let textFaint = Color(hex: 0x64717E)
    static let accent = Color(hex: 0x3DD6C0)
    static let accentBright = Color(hex: 0x7EF2D4)
    static let indigo = Color(hex: 0x7C8CF8)
    static let success = Color(hex: 0x5CE1A0)
    static let warning = Color(hex: 0xF4B860)
    static let danger = Color(hex: 0xFF7184)
    static let accentGradient = LinearGradient(
        colors: [Color(hex: 0x7EF2D4), Color(hex: 0x3DD6C0), Color(hex: 0x7C8CF8)],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
    static let cardGradient = LinearGradient(
        colors: [Color(hex: 0x151C24), Color(hex: 0x0E1319)],
        startPoint: .topLeading,
        endPoint: .bottomTrailing
    )
}

struct AppBackground: View {
    var body: some View {
        ZStack {
            AppTheme.background
            RadialGradient(
                colors: [AppTheme.accent.opacity(0.13), .clear],
                center: .topTrailing,
                startRadius: 20,
                endRadius: 600
            )
            RadialGradient(
                colors: [AppTheme.indigo.opacity(0.09), .clear],
                center: .bottomLeading,
                startRadius: 10,
                endRadius: 500
            )
        }
        .ignoresSafeArea()
    }
}

struct CardBackground: ViewModifier {
    var padding: CGFloat = 18
    var radius: CGFloat = 22
    var raised: Bool = false

    func body(content: Content) -> some View {
        content
            .padding(padding)
            .background {
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .fill(raised ? AppTheme.cardGradient : LinearGradient(
                        colors: [AppTheme.surface, AppTheme.surfaceSoft],
                        startPoint: .top,
                        endPoint: .bottom
                    ))
                    .overlay {
                        RoundedRectangle(cornerRadius: radius, style: .continuous)
                            .strokeBorder(AppTheme.stroke, lineWidth: 1)
                    }
            }
    }
}

extension View {
    func card(padding: CGFloat = 18, radius: CGFloat = 22, raised: Bool = false) -> some View {
        modifier(CardBackground(padding: padding, radius: radius, raised: raised))
    }

    func screenPadding() -> some View {
        padding(.horizontal, 18)
    }

    func contentMaxWidth(_ width: CGFloat = 900) -> some View {
        frame(maxWidth: width)
            .frame(maxWidth: .infinity)
    }
}

// MARK: - Buttons

struct PrimaryButtonStyle: ButtonStyle {
    var fullWidth: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(Color(hex: 0x06201B))
            .padding(.horizontal, 18)
            .frame(minHeight: 46)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .background(AppTheme.accentGradient, in: Capsule())
            .shadow(color: AppTheme.accent.opacity(0.22), radius: 12, y: 4)
            .opacity(configuration.isPressed ? 0.82 : 1)
            .scaleEffect(configuration.isPressed ? 0.985 : 1)
            .animation(.easeOut(duration: 0.14), value: configuration.isPressed)
    }
}

struct SecondaryButtonStyle: ButtonStyle {
    var fullWidth: Bool = false

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(AppTheme.text)
            .padding(.horizontal, 16)
            .frame(minHeight: 44)
            .frame(maxWidth: fullWidth ? .infinity : nil)
            .background(AppTheme.surfaceRaised, in: Capsule())
            .overlay { Capsule().strokeBorder(AppTheme.stroke, lineWidth: 1) }
            .opacity(configuration.isPressed ? 0.72 : 1)
            .scaleEffect(configuration.isPressed ? 0.985 : 1)
            .animation(.easeOut(duration: 0.14), value: configuration.isPressed)
    }
}

struct GhostButtonStyle: ButtonStyle {
    var destructive: Bool = false
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.subheadline.weight(.semibold))
            .foregroundStyle(destructive ? AppTheme.danger : AppTheme.accent)
            .padding(.horizontal, 12)
            .frame(minHeight: 40)
            .opacity(isEnabled ? (configuration.isPressed ? 0.6 : 1) : 0.4)
    }
}

struct IconButtonStyle: ButtonStyle {
    var tint: Color = AppTheme.text
    var size: CGFloat = 38

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.system(size: 16, weight: .semibold))
            .foregroundStyle(tint)
            .frame(width: size, height: size)
            .background(AppTheme.surfaceRaised, in: Circle())
            .overlay { Circle().strokeBorder(AppTheme.stroke, lineWidth: 1) }
            .opacity(configuration.isPressed ? 0.65 : 1)
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

// MARK: - Typography

struct PageHeader<Trailing: View>: View {
    let eyebrow: String
    let title: String
    var subtitle: String?
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 5) {
                Text(eyebrow.uppercased())
                    .font(.caption2.weight(.bold))
                    .tracking(1.6)
                    .foregroundStyle(AppTheme.accent)
                Text(title)
                    .font(.system(.largeTitle, design: .rounded).weight(.bold))
                    .foregroundStyle(AppTheme.text)
                    .lineLimit(2)
                    .minimumScaleFactor(0.8)
                if let subtitle {
                    Text(subtitle)
                        .font(.subheadline)
                        .foregroundStyle(AppTheme.textMuted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            Spacer(minLength: 8)
            trailing()
        }
        .padding(.top, 10)
        .padding(.bottom, 4)
    }
}

extension PageHeader where Trailing == EmptyView {
    init(eyebrow: String, title: String, subtitle: String? = nil) {
        self.init(eyebrow: eyebrow, title: title, subtitle: subtitle) { EmptyView() }
    }
}

struct SectionHeader<Trailing: View>: View {
    let title: String
    @ViewBuilder var trailing: () -> Trailing

    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.title3.weight(.semibold))
                .foregroundStyle(AppTheme.text)
            Spacer()
            trailing()
        }
        .padding(.top, 8)
    }
}

extension SectionHeader where Trailing == EmptyView {
    init(_ title: String) {
        self.init(title: title) { EmptyView() }
    }
}

extension SectionHeader {
    init(_ title: String, @ViewBuilder trailing: @escaping () -> Trailing) {
        self.init(title: title, trailing: trailing)
    }
}

struct Eyebrow: View {
    let text: String

    var body: some View {
        Text(text.uppercased())
            .font(.caption2.weight(.bold))
            .tracking(1.3)
            .foregroundStyle(AppTheme.textFaint)
    }
}

// MARK: - Badges and status

enum BadgeTone {
    case accent
    case success
    case warning
    case danger
    case muted
    case service

    var foreground: Color {
        switch self {
        case .accent: AppTheme.accent
        case .success: AppTheme.success
        case .warning: AppTheme.warning
        case .danger: AppTheme.danger
        case .muted: AppTheme.textMuted
        case .service: AppTheme.indigo
        }
    }
}

struct Badge: View {
    let text: String
    var tone: BadgeTone = .muted
    var symbol: String?

    var body: some View {
        HStack(spacing: 4) {
            if let symbol {
                Image(systemName: symbol).font(.system(size: 10, weight: .bold))
            }
            Text(text)
                .font(.caption2.weight(.semibold))
                .lineLimit(1)
        }
        .foregroundStyle(tone.foreground)
        .padding(.horizontal, 9)
        .padding(.vertical, 5)
        .background(tone.foreground.opacity(0.11), in: Capsule())
        .overlay { Capsule().strokeBorder(tone.foreground.opacity(0.18), lineWidth: 1) }
    }
}

struct StatusDot: View {
    let status: ServiceStatus
    var label: String?

    private var color: Color {
        switch status {
        case .ok: AppTheme.success
        case .error: AppTheme.danger
        case .unknown: AppTheme.textFaint
        }
    }

    var body: some View {
        HStack(spacing: 6) {
            ZStack {
                Circle().fill(color.opacity(0.22)).frame(width: 12, height: 12)
                Circle().fill(color).frame(width: 6, height: 6)
            }
            if let label {
                Text(label)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(AppTheme.textMuted)
                    .lineLimit(1)
            }
        }
        .accessibilityLabel(label ?? (status == .ok ? "Online" : status == .error ? "Error" : "Unknown status"))
    }
}

struct QueueBadge: View {
    let status: QueueStatus

    private var tone: BadgeTone {
        switch status {
        case .downloading, .checking: .accent
        case .seeding, .completed: .success
        case .paused, .queued: .warning
        case .error: .danger
        case .unknown: .muted
        }
    }

    var body: some View {
        Badge(text: status.label, tone: tone)
    }
}

struct ServiceIcon: View {
    let type: ServiceType
    var size: CGFloat = 36

    var body: some View {
        Image(systemName: type.meta.symbol)
            .font(.system(size: size * 0.44, weight: .semibold))
            .foregroundStyle(type.meta.tint.color)
            .frame(width: size, height: size)
            .background(type.meta.tint.color.opacity(0.13), in: RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: size * 0.3, style: .continuous)
                    .strokeBorder(type.meta.tint.color.opacity(0.18), lineWidth: 1)
            }
            .accessibilityHidden(true)
    }
}

struct ServiceGroupIcon: View {
    let group: ServiceGroup
    var size: CGFloat = 26

    var body: some View {
        Image(systemName: group.symbol)
            .font(.system(size: size * 0.44, weight: .semibold))
            .foregroundStyle(group.tint.color)
            .frame(width: size, height: size)
            .background(group.tint.color.opacity(0.13), in: RoundedRectangle(cornerRadius: size * 0.3, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: size * 0.3, style: .continuous)
                    .strokeBorder(group.tint.color.opacity(0.18), lineWidth: 1)
            }
            .accessibilityHidden(true)
    }
}

// MARK: - Progress

struct ProgressBar: View {
    let value: Double
    var tone: Color = AppTheme.accent
    var height: CGFloat = 7

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                Capsule().fill(Color.white.opacity(0.07))
                Capsule()
                    .fill(LinearGradient(colors: [tone.opacity(0.8), tone], startPoint: .leading, endPoint: .trailing))
                    .frame(width: max(0, min(1, value)) * geo.size.width)
            }
        }
        .frame(height: height)
        .accessibilityElement()
        .accessibilityLabel("Progress")
        .accessibilityValue(Format.percent(value))
    }
}

// MARK: - States

struct EmptyStateView: View {
    let symbol: String
    let title: String
    let message: String
    var actionTitle: String?
    var action: (() -> Void)?

    var body: some View {
        VStack(spacing: 12) {
            Image(systemName: symbol)
                .font(.system(size: 28, weight: .semibold))
                .foregroundStyle(AppTheme.accent)
                .frame(width: 62, height: 62)
                .background(AppTheme.accent.opacity(0.1), in: Circle())
            Text(title)
                .font(.headline)
                .foregroundStyle(AppTheme.text)
                .multilineTextAlignment(.center)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(AppTheme.textMuted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let actionTitle, let action {
                Button(actionTitle, action: action)
                    .buttonStyle(PrimaryButtonStyle())
                    .padding(.top, 4)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 30)
        .padding(.horizontal, 20)
    }
}

struct ErrorBanner: View {
    let message: String
    var retry: (() -> Void)?

    var body: some View {
        HStack(spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(AppTheme.warning)
            Text(message)
                .font(.footnote)
                .foregroundStyle(AppTheme.text)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 4)
            if let retry {
                Button("Retry", action: retry)
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(AppTheme.accent)
            }
        }
        .padding(12)
        .background(AppTheme.warning.opacity(0.09), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .strokeBorder(AppTheme.warning.opacity(0.2), lineWidth: 1)
        }
        .accessibilityElement(children: .combine)
    }
}

struct OfflineBanner: View {
    var body: some View {
        HStack(spacing: 9) {
            Image(systemName: "wifi.slash")
                .foregroundStyle(AppTheme.warning)
            Text("Offline · showing saved data")
                .font(.caption.weight(.medium))
                .foregroundStyle(AppTheme.text)
            Spacer()
        }
        .padding(.horizontal, 13)
        .padding(.vertical, 10)
        .background(AppTheme.warning.opacity(0.09), in: RoundedRectangle(cornerRadius: 13, style: .continuous))
        .overlay {
            RoundedRectangle(cornerRadius: 13, style: .continuous)
                .strokeBorder(AppTheme.warning.opacity(0.18), lineWidth: 1)
        }
    }
}

struct LoadingCard: View {
    var height: CGFloat = 120

    var body: some View {
        RoundedRectangle(cornerRadius: 22, style: .continuous)
            .fill(AppTheme.surface)
            .overlay {
                RoundedRectangle(cornerRadius: 22, style: .continuous)
                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
            }
            .frame(height: height)
            .overlay {
                ProgressView()
                    .tint(AppTheme.accent)
            }
    }
}

struct ToastView: View {
    let message: AppState.ToastMessage

    var body: some View {
        HStack(spacing: 9) {
            Image(systemName: symbol)
                .foregroundStyle(tint)
            Text(message.text)
                .font(.footnote.weight(.medium))
                .foregroundStyle(AppTheme.text)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 15)
        .padding(.vertical, 12)
        .background(.ultraThinMaterial, in: Capsule())
        .overlay { Capsule().strokeBorder(AppTheme.strokeStrong, lineWidth: 1) }
        .shadow(color: .black.opacity(0.4), radius: 20, y: 8)
        .padding(.horizontal, 24)
        .accessibilityAddTraits(.isStaticText)
    }

    private var tint: Color {
        switch message.tone {
        case .success: AppTheme.success
        case .error: AppTheme.danger
        case .info: AppTheme.accent
        }
    }

    private var symbol: String {
        switch message.tone {
        case .success: "checkmark.circle.fill"
        case .error: "exclamationmark.circle.fill"
        case .info: "info.circle.fill"
        }
    }
}

// MARK: - Images and identity

struct LogoMark: View {
    var size: CGFloat = 32

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: size * 0.28, style: .continuous)
                .fill(AppTheme.accentGradient)
            GeometryReader { geo in
                let w = geo.size.width
                let h = geo.size.height
                Capsule().fill(Color(hex: 0x071311).opacity(0.92))
                    .frame(width: w * 0.56, height: h * 0.115)
                    .position(x: w * 0.5, y: h * 0.3)
                Capsule().fill(Color(hex: 0x071311).opacity(0.8))
                    .frame(width: w * 0.41, height: h * 0.115)
                    .position(x: w * 0.425, y: h * 0.48)
                Capsule().fill(Color(hex: 0x071311).opacity(0.68))
                    .frame(width: w * 0.25, height: h * 0.115)
                    .position(x: w * 0.345, y: h * 0.66)
                Circle().fill(Color(hex: 0x071311).opacity(0.9))
                    .frame(width: w * 0.14, height: h * 0.14)
                    .position(x: w * 0.77, y: h * 0.71)
            }
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

struct Avatar: View {
    let initials: String
    var size: CGFloat = 42

    var body: some View {
        Text(initials.isEmpty ? "?" : initials)
            .font(.system(size: size * 0.34, weight: .bold, design: .rounded))
            .foregroundStyle(Color(hex: 0x06201B))
            .frame(width: size, height: size)
            .background(AppTheme.accentGradient, in: Circle())
    }
}

struct RemoteImage: View {
    @Environment(AppState.self) private var app
    let path: String?
    var title: String = ""
    var symbol: String = "photo"

    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        ZStack {
            PosterPlaceholder(title: title, symbol: symbol)
            if let image {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
                    .transition(.opacity)
            }
        }
        .clipped()
        .task(id: path) {
            await load()
        }
        .accessibilityHidden(true)
    }

    private func load() async {
        image = nil
        failed = false
        guard let path, !path.isEmpty else { return }
        do {
            let data = try await ImageLoader.shared.data(for: path, client: app.client)
            guard !Task.isCancelled else { return }
            if let decoded = UIImage(data: data) {
                image = decoded
            } else {
                failed = true
            }
        } catch {
            failed = true
        }
    }
}

struct PosterImage: View {
    let path: String?
    let title: String
    var radius: CGFloat = 15

    var body: some View {
        Color.clear
            .aspectRatio(2 / 3, contentMode: .fit)
            .overlay {
                RemoteImage(path: path, title: title)
            }
            .clipShape(RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay {
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .strokeBorder(AppTheme.stroke, lineWidth: 1)
            }
    }
}

struct PosterPlaceholder: View {
    let title: String
    var symbol: String = "photo"

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(hex: 0x1A2730), Color(hex: 0x0D141A)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            if title.isEmpty {
                Image(systemName: symbol)
                    .font(.title3)
                    .foregroundStyle(AppTheme.textFaint)
            } else {
                Text(title.prefix(1).uppercased())
                    .font(.system(size: 40, weight: .bold, design: .rounded))
                    .foregroundStyle(AppTheme.accent.opacity(0.55))
            }
        }
    }
}

// MARK: - Rows

struct InfoRow: View {
    let label: String
    let value: String
    var monospaced: Bool = false

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(label)
                .font(.subheadline)
                .foregroundStyle(AppTheme.textMuted)
            Spacer(minLength: 8)
            Text(value)
                .font(monospaced ? .footnote.monospaced() : .subheadline.weight(.medium))
                .foregroundStyle(AppTheme.text)
                .multilineTextAlignment(.trailing)
                .textSelection(.enabled)
        }
    }
}

struct GlassDivider: View {
    var body: some View {
        Rectangle()
            .fill(AppTheme.stroke)
            .frame(height: 1)
    }
}

# Native iOS app

Hubblarr ships two clients for the same self-hosted gateway: the installable
PWA and a native SwiftUI app for iPhone and iPad. The native app does not
introduce a second backend or a vendor account. It signs in to the gateway,
keeps only its own session in the iOS Keychain and uses the same `/api/*` resource
routes as the web client.

The native source lives in [`ios/`](https://github.com/giraycoskun/hubblarr/tree/main/ios).
It is distributed as an unsigned IPA through AltStore or SideStore and signed
by the user's own Apple ID, so no paid Apple Developer account is required.

![Native dashboard](screenshots/ios-dashboard.png)

## Goals and boundaries

**Goal:** match the gateway's day-to-day PWA workflows in a native client and
add the platform capabilities a PWA cannot provide: a real app process,
Keychain-backed session storage, Face ID lock, native navigation, haptics,
Share sheets, an authenticated image cache and local notifications after a
background inbox refresh.

**Not in this release:** WidgetKit widgets, Siri/App Intents and APNs.

Those capabilities need an app extension, an App Group and/or a push
entitlement. Free self-signing does not provide a durable App Group or the APNs
entitlement, and seven-day signing limits make an extension fragile. Shipping a
single app target keeps the AltStore install reliable. The in-app dashboard,
badge, deep links and local alerts still cover the glanceable/alerting needs.
Widgets and Siri can be revisited if the distribution moves to a paid developer
account or an App Store/TestFlight build.

## Architecture

```text
┌──────────────────────────────┐
│ Hubblarr iOS (SwiftUI)       │
│  TabView + NavigationStack   │
│  Screen models → APIClient   │
└──────────────┬───────────────┘
               │ HTTPS, one session cookie
┌──────────────▼───────────────┐
│ User's Hubblarr gateway      │
│  auth, grants, encrypted     │
│  upstream credentials,       │
│  webhooks, Web Push, SQLite  │
└──────────────┬───────────────┘
               │ LAN / VPN
   Sonarr · Radarr · qBittorrent · SABnzbd
   Seerr · Bazarr · Prowlarr · Jellyfin · Beszel
```

### Layers

| Layer | Decision |
| --- | --- |
| UI | SwiftUI, iOS 17+, universal iPhone/iPad, hand-built dark design system matching the Hubblarr brand. |
| Navigation | Five tabs (Home, Library, Calendar, Downloads, More), with per-tab `NavigationStack` paths. The inbox is one tap from Home and lives in More. |
| State | `@Observable` `AppState` on the main actor for session, preferences, navigation and feedback; screen-local state for loading/errors. |
| Networking | `APIClient` actor over `URLSession`; explicit cookie header from a Keychain-backed token; gateway error envelopes decoded into `APIError`; base paths preserved for reverse proxies. |
| Persistence | `UserDefaults` for non-secret preferences; Keychain for the session token; Caches for read-only API/image snapshots. No upstream secrets on the device. |
| Alerts | `UNUserNotificationCenter` local notifications scheduled by a `BGAppRefreshTask` after fetching the inbox. No APNs in self-signed builds. |
| Security | Face ID/Touch ID gate via LocalAuthentication; `AfterFirstUnlockThisDeviceOnly` Keychain item so background refresh can run while the screen is locked; app-switcher privacy shield; no TLS bypass; session header only on gateway-host requests; cross-host and HTTPS-downgrade redirects are cancelled; read cache cleared on sign-out. |

### Request and mutation semantics

- Reads are cached only after a successful GET. On a connectivity failure, the
  last successful body is returned and the UI shows an offline banner.
- Writes are never served from cache or replayed. The app shows the gateway's
  own error message and leaves destructive choices explicit.
- Delete-media and delete-download confirmations show the target and keep
  "also delete files" off by default.
- Service credentials are only sent when the owner edits/testing a service;
  `GET /api/services` returns summaries without secrets.
- Session expiry (HTTP 401) clears the local session, cache and notification
  badge, then asks the user to sign in again.

## Feature coverage

| Area | Native screens |
| --- | --- |
| Dashboard | Library completeness, movie/episode split, service health groups, aggregate download speed, upcoming media, development badge. |
| Library | Search, type/service/missing filters, paginated poster grid, detail, seasons with per-season monitoring, monitor, automatic search, release search and grab, add media with quality/root options, remove with optional files. |
| Calendar | Configurable range, TV/movie filters, day grouping, deep links to detail. |
| Downloads | qBittorrent/SABnzbd speed, free space, status counts, queue filters, pause/resume, recheck/reannounce, delete with optional files. |
| Integrations | Seerr approvals/declines plus read-only Bazarr, Prowlarr, Jellyfin and Beszel sections and metrics. |
| Inbox | Unread filter, mark read/all, category preferences, local alert toggle, Web Push preferences for the PWA, deep links. |
| Household | Owner service CRUD and connection tests, webhook URL copy/share/test, members, per-service grants, password reset, account password change, Face ID, sign-out and forget-server. |
| Support | About, gateway version, source/docs/AltStore links, public integration request form, operator console link. |

## Verification

The app was built and exercised against the repository's demo stack:

- `xcodebuild build` for the iOS simulator and iOS generic device.
- 35 unit tests covering real fixture decoding (dashboard, library, detail,
  calendar, downloads, integrations, notifications, users, health), API
  cookie/header handling, Keychain round-trip, cache fallback, 401 and error
  mapping, deep links and formatting.
- Simulator UI checks for dashboard, library, calendar, downloads, media detail,
  integration detail, inbox, notification settings, service editor, members,
  account and about.
- A temporary UI automation run added a series through the real Add media sheet
  and toggled a series' monitoring through the real API.
- An unsigned Release archive was packaged as an IPA and checked for bundle ID,
  version, executable and absence of `_CodeSignature`.

Not verified in this workspace: real-device Face ID, AltStore installation and
seven-day refresh, APNs (intentionally absent), and background-refresh timing
on a physical iPhone. These require a device and AltStore/AltServer.

## Release flow

Tags use the `ios-vX.Y.Z` namespace so gateway releases (`vX.Y.Z`) do not
trigger the app workflow.

1. Bump `ios/Version.xcconfig` and add the matching `ios/CHANGELOG.md` section.
2. Merge the release commit to `main`.
3. Push `ios-vX.Y.Z`.
4. `ios-release.yml` validates the tag is on `main`, regenerates the Xcode
   project, runs unit tests, archives without signing, verifies the IPA,
   updates `ios/altstore.json` on `main` with a `[skip ci]` commit, attaches
   `Hubblarr.ipa` and the updated AltStore source to a draft GitHub release,
   and publishes that draft last so immutable-release protection locks a
   complete release.

The AltStore source is also a release asset, and the stable source URL is
`https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json`.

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

## What is AltStore?

[AltStore](https://altstore.io/) is an independent, open-source alternative app
marketplace and sideloading tool for iPhone and iPad. Hubblarr is not in the
Apple App Store and is not distributed through the paid AltStore PAL
marketplace. It uses the free self-signing path instead:

1. Hubblarr publishes an unsigned `Hubblarr.ipa` on GitHub Releases and a
   machine-readable AltStore source at
   `https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json`.
2. AltStore (with AltServer on macOS or Windows) or
   [SideStore](https://sidestore.io/) reads the source, downloads the release
   IPA and shows the declared permissions to the user.
3. The user signs in with their own Apple ID. AltStore creates a free
   provisioning profile, signs the IPA and installs it on the iPhone or iPad.
   No paid Apple Developer Program membership is required.
4. Free provisioning profiles expire after seven days, and a free Apple ID can
   sign at most three sideloaded apps at a time. AltStore must refresh Hubblarr
   before expiry; keep Background App Refresh enabled and AltServer available,
   or configure SideStore for on-device refresh after its pairing setup.
5. Refreshing the signature keeps the app's Keychain session, so the user stays
   signed in. The gateway remains the authority for access and revocation.

Because free self-signing cannot provide a durable App Group or APNs
entitlement, the native build intentionally ships without widgets, Siri/App
Intents and APNs. The gateway still handles webhooks and Web Push for the PWA.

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
   Seerr · Bazarr · Prowlarr · Jellyfin · Audiobookshelf
   Grimmory · Beszel · Uptime Kuma
```

### Layers

| Layer | Decision |
| --- | --- |
| UI | SwiftUI, iOS 17+, universal iPhone/iPad, hand-built dark design system matching the Hubblarr brand. |
| Navigation | Five tabs (Home, Library, Calendar, Downloads, More), with per-tab `NavigationStack` paths. The inbox is one tap from Home and lives in More. |
| State | `@Observable` `AppState` on the main actor for session, preferences, navigation and feedback; screen-local state for loading/errors. |
| Networking | `APIClient` actor over `URLSession`; explicit cookie header from a Keychain-backed token; gateway error envelopes decoded into `APIError`; base paths preserved for reverse proxies. |
| Persistence | `UserDefaults` for non-secret preferences; Keychain for the session token; Caches for read-only API/image snapshots. No upstream secrets on the device. |
| Alerts | `UNUserNotificationCenter` local notifications scheduled by a `BGAppRefreshTask` after fetching the inbox, covering library additions/deletions and server access problems from the gateway monitor plus webhook events. No APNs in self-signed builds. |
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
  badge, then asks the user to sign in again. A failed sign-in on an auth
  endpoint returns the gateway's own error (for example, `Incorrect username or
  password`) without firing the expired-session path.

## Production release flow

The iOS app is released independently from the gateway. Pushing a gateway tag
such as `v0.2.0` does not build an IPA; a tag named `ios-vX.Y.Z` on `main`
triggers `.github/workflows/ios-release.yml`.

```mermaid
flowchart TD
    COMMIT["Release commit on main<br/>ios/Version.xcconfig + ios/CHANGELOG.md"] --> TAG["Push annotated tag<br/>ios-vX.Y.Z"]
    TAG --> VALIDATE{"Tag on main?<br/>Version + changelog match?"}
    VALIDATE -->|"no"| FAIL["Workflow fails before building"]
    VALIDATE -->|"yes"| TESTS["Run Swift unit tests"]
    TESTS --> ARCHIVE["Archive Release build<br/>code signing disabled"]
    ARCHIVE --> IPA["Package Hubblarr.ipa<br/>verify bundle, version, no _CodeSignature"]
    IPA --> SOURCE["Update ios/altstore.json on main<br/>with a [skip ci] commit"]
    SOURCE --> DRAFT["Create or resume a draft GitHub Release"]
    DRAFT --> ASSETS["Upload Hubblarr.ipa + altstore.json"]
    ASSETS --> PUBLISH["Publish GitHub Release last<br/>immutable-release protection locks it"]
    PUBLISH --> CONSUME["AltStore / SideStore reads the stable source<br/>and offers the new version"]
```

The workflow is draft-first because the repository uses GitHub immutable
releases: a published release and its assets cannot be changed. The IPA and
the updated AltStore source are attached while the release is still a draft,
then the release is published. If a published release is incomplete, bump the
version and publish a new tag instead of moving or deleting the old one. An
interrupted draft can be resumed from `main` with the workflow's manual `tag`
input.

## Install and refresh flow

```mermaid
flowchart TD
    ADD["User adds Hubblarr source<br/>in AltStore or SideStore"] --> FETCH["AltStore fetches altstore.json<br/>and downloads Hubblarr.ipa"]
    FETCH --> SIGN["User signs with own Apple ID<br/>free 7-day provisioning profile"]
    SIGN --> INSTALL["Hubblarr installed on iPhone / iPad"]
    INSTALL --> USE["Open app and sign in to gateway<br/>HTTPS API + Keychain session"]
    USE --> REFRESH{"Refresh before<br/>7-day expiry?"}
    REFRESH -->|"yes"| RESIGN["AltStore re-signs with the same Apple ID<br/>Keychain session stays valid"]
    RESIGN --> USE
    REFRESH -->|"missed"| EXPIRE["Profile expires<br/>app stops opening until reinstalled"]
```

To install the app, add the
[Hubblarr AltStore source](https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json)
in AltStore or SideStore, choose **Hubblarr** and sign in with your Apple ID.
Alternatively, download `Hubblarr.ipa` from
[GitHub Releases](https://github.com/giraycoskun/hubblarr/releases) and open it
with AltStore's **My Apps → +** flow. On first launch, the sign-in screen
defaults to the hosted demo at `https://hubblarr.vps.giraycoskun.dev`; change
the server URL to your own gateway if needed.

## Feature coverage

| Area | Native screens |
| --- | --- |
| Dashboard | Library completeness, movie/episode split, service health groups matching the landing page, aggregate download speed, upcoming media, development badge. |
| Library | Combined Sonarr, Radarr, Grimmory and Audiobookshelf library with TV, Movies, Books and Audiobooks views shown for connected services, author/format metadata, search, service/missing/on-disk/watched filters, sorting by name/release date/added date/runtime, unreleased badges based on Radarr minimum availability, paginated poster grid, read-only book/audiobook details, video detail with seasons and per-season monitoring, monitor, automatic search, release search and grab, add media with quality/root/monitoring options, remove with optional files. |
| Calendar | Configurable range, TV/movie filters, day grouping, deep links to detail. |
| Downloads | qBittorrent/SABnzbd speed, free space, status counts, queue filters, pause/resume, recheck/reannounce, delete with optional files. |
| Integrations | Seerr approvals/declines plus read-only Sonarr, Radarr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma sections and metrics. |
| Inbox | Unread filter, mark read/all, event-specific library/access icons, category preferences, local alert toggle, Web Push preferences for the PWA, and deep links to added media or affected services. |
| Household | Owner service CRUD and connection tests, grouped service lists, service add picker and member grants matching the landing page, webhook URL copy/share/test, members, password reset, account password change, Face ID, sign-out and forget-server. |
| Support | About, gateway version, source/docs/AltStore links, public integration request form, operator console link. |

## Verification

The app was built and exercised against the repository's demo stack:

- `xcodebuild build` for the iOS simulator and iOS generic device.
- 37 unit tests covering real fixture decoding (dashboard, library, detail,
  calendar, downloads, integrations, notifications, users, health), API
  cookie/header handling, Keychain round-trip, cache fallback, 401 and error
  mapping, authentication error messages, calendar release classification, deep
  links and formatting.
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

1. Bump `ios/Version.xcconfig` (including `CURRENT_PROJECT_VERSION`) and add
   the matching `ios/CHANGELOG.md` section.
2. Commit and push the release to `main`.
3. Create and push an annotated tag on that commit:

   ```bash
   git tag -a ios-vX.Y.Z -m "Hubblarr iOS vX.Y.Z"
   git push origin ios-vX.Y.Z
   ```

4. `ios-release.yml` validates the tag is on `main`, regenerates the Xcode
   project, runs unit tests, archives without signing, verifies the IPA,
   updates `ios/altstore.json` on `main` with a `[skip ci]` commit, stages a
   draft GitHub release with `Hubblarr.ipa` and the AltStore source attached,
   and publishes it last so immutable-release protection locks a complete
   release.

The AltStore source is also a release asset, and the stable source URL is
`https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json`.

## AltStore and SideStore resources

AltStore and SideStore are independent projects and are not affiliated with
Hubblarr. Review their documentation and Apple's terms before sideloading.

| Resource | Link | What it covers |
| --- | --- | --- |
| AltStore | [altstore.io](https://altstore.io/) | Official AltStore and AltServer download |
| AltStore FAQ | [faq.altstore.io](https://faq.altstore.io/) | Installation, refresh, troubleshooting and limitations |
| AltStore source format | [Make a source](https://faq.altstore.io/developers/make-a-source) | Source JSON fields, versions and `appPermissions` |
| AltStore source code | [altstoreio/AltStore](https://github.com/altstoreio/AltStore) | Open-source client, AltServer and verification behavior |
| SideStore | [sidestore.io](https://sidestore.io/) | On-device refresh alternative |
| SideStore docs | [docs.sidestore.io](https://docs.sidestore.io/) | Pairing, installation and refresh setup |
| SideStore source code | [SideStore/SideStore](https://github.com/SideStore/SideStore) | Open-source client |
| Hubblarr AltStore source | [ios/altstore.json](https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json) | Add this URL in AltStore or SideStore |
| Hubblarr iOS releases | [GitHub Releases](https://github.com/giraycoskun/hubblarr/releases) | Unsigned `Hubblarr.ipa`, release notes and AltStore source copy |
| Hubblarr iOS source | [ios/](https://github.com/giraycoskun/hubblarr/tree/main/ios) | SwiftUI app, tests, release workflow and changelog |

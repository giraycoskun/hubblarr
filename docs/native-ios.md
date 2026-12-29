# Native iOS app

Hubblarr ships two clients for the same self-hosted gateway: the installable
PWA and a native SwiftUI app for iPhone and iPad. The native app does not
introduce a second backend or a vendor account. It signs in to the gateway,
keeps only its own session in the iOS Keychain and uses the same `/api/*` resource
routes as the web client.

The native source lives in [`ios/`](https://github.com/giraycoskun/hubblarr/tree/main/ios).
It is distributed as an unsigned IPA through [SideStore](https://sidestore.io/)
and signed by the user's own Apple ID, so no paid Apple Developer account is
required. [LiveContainer](https://livecontainer.github.io/docs/installation) is
an optional way to run the app inside a container; it is not required for the
direct SideStore install.

![Native dashboard](screenshots/ios-dashboard.png)

## Install with SideStore

[SideStore](https://sidestore.io/) is an independent, community-driven fork of
AltStore for untethered sideloading on iPhone and iPad. It re-signs apps with
your personal development certificate and uses an on-device VPN to install and
refresh them on the device. No AltServer is required. Hubblarr is not in the
Apple App Store or the paid AltStore PAL marketplace.

Follow SideStore's official
[prerequisites](https://docs.sidestore.io/docs/installation/prerequisites) and
[install guide](https://docs.sidestore.io/docs/installation/install); those
pages are the source of truth if SideStore changes its download or setup flow.
As of December 2026, the official flow is:

1. Install LocalDevVPN as described in the SideStore prerequisites, then install
   [iloader](https://iloader.app/) on a computer. A computer is needed only for
   the initial SideStore install. Use Wi-Fi on the device and set a device
   passcode.
2. Connect the iPhone or iPad to the computer with a USB cable, trust the
   computer, open iloader, sign in with your Apple Account, select the device and
   choose **Install SideStore (Stable)**.
3. On the device, trust the developer app under **Settings → General → VPN &
   Device Management**, enable **Developer Mode** under **Privacy & Security**,
   and connect LocalDevVPN.
4. Open SideStore, sign in to the same Apple Account and open **My Apps**. Tap
   the **7 DAYS** counter next to SideStore to refresh SideStore itself and
   finish setup. If prompted to revoke or create a signing certificate, accept.

Then install Hubblarr:

1. In SideStore, open the **Sources** tab, tap **+**, and add the
   [Hubblarr AltStore-format source](https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json).
   SideStore is [fully compatible with AltStore Sources](https://docs.sidestore.io/docs/advanced/app-sources),
   and Hubblarr keeps the existing `ios/altstore.json` filename and schema so
   existing clients remain compatible. Alternatively, download `Hubblarr.ipa`
   from [GitHub Releases](https://github.com/giraycoskun/hubblarr/releases) and
   import it with **+** in **My Apps**.
2. Choose **Hubblarr** and sign in with your Apple ID. SideStore creates a free
   provisioning profile, signs the IPA and installs it on the iPhone or iPad.
   No paid Apple Developer Program membership is required.
3. Keep LocalDevVPN connected whenever you install, update or refresh apps in
   SideStore, and keep Background App Refresh enabled. Refresh Hubblarr before
   its 7-day profile expires; the **7 DAYS** counter and refresh controls are in
   **My Apps**.

A free Apple Account can sign at most three sideloaded apps at a time (including
SideStore itself) and 10 different App IDs per week. Profiles expire after seven
days unless refreshed. A paid Apple Developer account removes the three-app
limit and extends the profile to 365 days. Your pairing file may expire after an
iOS update or reset; SideStore's troubleshooting docs explain how to recreate it
with iloader.

Refreshing the signature keeps the app's Keychain session, so the user stays
signed in. The gateway remains the authority for access and revocation.

Because free self-signing cannot provide a durable App Group or APNs
entitlement, the native build intentionally ships without widgets, Siri/App
Intents and APNs. The gateway still handles webhooks and Web Push for the PWA.

### Alternative installers

Hubblarr keeps the same `Hubblarr.ipa` and AltStore-format source, so other
installers that accept AltStore sources or the unsigned IPA can use the same
files:

- **AltStore Classic with AltServer.** [AltStore](https://altstore.io/) can add
  the same AltStore-format source or import `Hubblarr.ipa`. It requires
  AltServer on a Mac or PC to install and refresh apps; SideStore replaces that
  dependency with on-device refresh.
- **iloader.** The desktop companion used in the SideStore setup above.
  [iloader](https://iloader.app/) can install SideStore or
  LiveContainer + SideStore and import any IPA. Use the latest iloader for the
  LiveContainer + SideStore build.
- **iLoader X.** [iLoader X](https://iamgasgass.github.io/iLoaderX/) is a
  third-party, open-source on-device installer for iOS 17.4+ (a fork of
  SideInstaller, not affiliated with SideStore, LiveContainer or AltStore). Its
  official site says it installs SideStore, LiveContainer + SideStore, AltStore
  or a custom IPA, and supports AltStore-style sources. On iOS 27 it pairs the
  device with itself; on iOS 17.4-26 you need a pairing file and a loopback VPN
  such as Clash Mi or WireGuard (or a direct connection with a lockdown pairing
  file). Its [install guide](https://iamgasgass.github.io/iLoaderX/install.html)
  covers the siboot X and IPA routes. Hubblarr has not been tested with iLoader X
  on a physical device.

## Optional LiveContainer path

[LiveContainer](https://livecontainer.github.io/docs/installation) is a separate,
optional open-source app launcher that runs iOS apps inside its own container.
It can avoid the free-account three-app limit and is not needed for the direct
SideStore setup. **Hubblarr has not been tested inside LiveContainer on a
physical device**, so treat this path as experimental and use the direct
SideStore install above if you need the documented native behavior.

LiveContainer's official installation page documents two variants:

- **LiveContainer + SideStore (one free slot).** Download the official
  `LiveContainer+SideStore.ipa` from
  [LiveContainer Releases](https://github.com/LiveContainer/LiveContainer/releases)
  and follow the
  [LiveContainer + SideStore guide](https://livecontainer.github.io/docs/installation/lc_sidestore).
  Install it with [iloader](https://iloader.app/) (choose
  **LiveContainer+SideStore** instead of SideStore; use the latest iloader
  because older versions cannot sign LiveContainer correctly),
  [Impactor](https://github.com/khcrysalis/Impactor), or an existing SideStore.
  Then open the built-in SideStore, sign in, connect LocalDevVPN, tap
  **Refresh All** in **My Apps**, quit SideStore, open LiveContainer and use
  **Settings → Import Certificate from SideStore**. Verify the result on
  **JIT-Less Mode Diagnose**.
- **Standalone LiveContainer.** Install the official `LiveContainer.ipa` through
  an existing SideStore (SideStore 0.6.2 or newer is required for JIT-Less
  signing), then follow the
  [standalone LiveContainer guide](https://livecontainer.github.io/docs/installation/standalone).
  In LiveContainer, use **Settings → Import Certificate from SideStore** and
  check **JIT-Less Mode Diagnose**. This uses one free slot for LiveContainer in
  addition to SideStore.

After LiveContainer is configured, download `Hubblarr.ipa` from
[GitHub Releases](https://github.com/giraycoskun/hubblarr/releases) and import
it with **+** in LiveContainer's **Apps** tab. LiveContainer's current docs also
describe a **Sources** tab that accepts AltStore-style sources; if your build
includes it, add the same Hubblarr source URL there. Hubblarr's source contains
the fields LiveContainer's source parser reads (`name`, `bundleIdentifier` and
version entries with `version` and `downloadURL`), but an actual guest-app
install and launch on a device has not been verified.

Use only official open-source LiveContainer builds from its GitHub releases.
LiveContainer warns that third-party closed-source builds can access all data
inside your containers, including credentials, and explicitly does not support
Sideloadly, i4/3u Tools, NB Tool or most online signers for installing
LiveContainer.

### Known LiveContainer limitations

LiveContainer's FAQ says guest apps generally cannot use widgets, plugins or app
extensions, and that behavior needing paid-account-only entitlements (push
notifications, Siri, iCloud) is not fixed by LiveContainer. Hubblarr already
ships without widgets, Siri/App Intents and APNs, so those limits match the
current build, but the following Hubblarr behaviors remain **unverified** inside
LiveContainer:

- Face ID/passcode app lock through LocalAuthentication.
- Local alerts and `BGAppRefreshTask` background refresh. In LiveContainer 3.8.0
  or newer, enable per-app **Fix Local Notifications** under long-press app →
  **Settings → Fixes** if notification permission is missing; newer builds also
  add **Fix Background Processing Tasks**, which Hubblarr has not been tested
  with.
- `hubblarr://` deep links and notification tap routing.
- Keychain session persistence across LiveContainer refreshes and re-signs.

Adding a guest app to the Home Screen also needs a Shortcut using
LiveContainer's **Launch App** action (iOS 16+, LiveContainer 3.6.65+), as
described in
[Add to Home Screen](https://livecontainer.github.io/docs/guides/add-to-home-screen).
Use the direct SideStore install for the setup described in this guide.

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
single app target keeps the SideStore install reliable. The in-app dashboard,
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
    PUBLISH --> CONSUME["SideStore / LiveContainer reads the stable source<br/>and offers the new version"]
```

The workflow is draft-first because the repository uses GitHub immutable
releases: a published release and its assets cannot be changed. The IPA and
the updated AltStore-format source are attached while the release is still a
draft, then the release is published. If a published release is incomplete,
bump the version and publish a new tag instead of moving or deleting the old
one. An interrupted draft can be resumed from `main` with the workflow's manual
`tag` input.

## Install and refresh flow

```mermaid
flowchart TD
    ADD["User adds Hubblarr source<br/>in SideStore"] --> FETCH["SideStore fetches altstore.json<br/>and downloads Hubblarr.ipa"]
    FETCH --> SIGN["User signs with own Apple ID<br/>free 7-day provisioning profile"]
    SIGN --> INSTALL["Hubblarr installed on iPhone / iPad"]
    INSTALL --> USE["Open app and sign in to gateway<br/>HTTPS API + Keychain session"]
    USE --> REFRESH{"Refresh before<br/>7-day expiry?"}
    REFRESH -->|"yes"| RESIGN["SideStore re-signs with the same Apple ID<br/>Keychain session stays valid"]
    RESIGN --> USE
    REFRESH -->|"missed"| EXPIRE["Profile expires<br/>app stops opening until reinstalled"]
```

To install directly with SideStore, follow the
[SideStore setup steps](#install-with-sidestore) above. In SideStore, open
**Sources**, tap **+** and add the
[Hubblarr AltStore-format source](https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json).
Choose **Hubblarr** and sign in with your Apple ID. Alternatively, download
`Hubblarr.ipa` from
[GitHub Releases](https://github.com/giraycoskun/hubblarr/releases) and import
it with **+** in **My Apps**. On first launch, the sign-in screen defaults to
the hosted demo at `https://hubblarr.vps.giraycoskun.dev`; change the server URL
to your own gateway if needed.

The optional [LiveContainer path](#optional-livecontainer-path) follows the same
source and IPA, with LiveContainer's certificate import and guest-app limits
described above.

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
| Support | About, gateway version, source/docs/SideStore source links, public integration request form, operator console link. |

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

Not verified in this workspace: real-device Face ID, SideStore installation and
seven-day refresh, LiveContainer installation or running Hubblarr inside
LiveContainer, APNs (intentionally absent), and background-refresh timing on a
physical iPhone. These require a device and SideStore with LocalDevVPN (and
LiveContainer for the optional path). The existing AltStore-format source was
checked as JSON against the fields SideStore documents and LiveContainer's
source parser reads; no physical-device install was performed for this change.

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
   draft GitHub release with `Hubblarr.ipa` and the AltStore-format source
   attached, and publishes it last so immutable-release protection locks a
   complete release.

`altstore.json` is also a release asset. Its filename, schema and stable URL
are preserved so SideStore, LiveContainer and existing AltStore clients remain
compatible; gateway and iOS release assets keep their existing names.

## SideStore, LiveContainer and AltStore resources

SideStore, LiveContainer and AltStore are independent projects and are not
affiliated with Hubblarr. Review their documentation and Apple's terms before
sideloading.

| Resource | Link | What it covers |
| --- | --- | --- |
| SideStore | [sidestore.io](https://sidestore.io/) | Official SideStore download and project |
| SideStore prerequisites | [Prerequisites](https://docs.sidestore.io/docs/installation/prerequisites) | Requirements, LocalDevVPN and iloader setup |
| SideStore install | [Install](https://docs.sidestore.io/docs/installation/install) | Initial SideStore install and on-device setup |
| SideStore app sources | [App Sources](https://docs.sidestore.io/docs/advanced/app-sources) | AltSource compatibility and source links |
| SideStore FAQ | [FAQ](https://docs.sidestore.io/docs/faq) | Free-account limits, refresh and known behavior |
| SideStore troubleshooting | [Troubleshooting](https://docs.sidestore.io/docs/troubleshooting) | Pairing, VPN, installation and login issues |
| SideStore source code | [SideStore/SideStore](https://github.com/SideStore/SideStore) | Open-source client |
| AltStore Classic | [altstore.io](https://altstore.io/) | AltStore with AltServer; reads the same AltStore-format source |
| iloader | [iloader.app](https://iloader.app/) | Desktop installer for the initial SideStore install |
| iLoader X | [iLoader X](https://iamgasgass.github.io/iLoaderX/) | Third-party on-device installer for SideStore, LiveContainer, AltStore or a custom IPA (iOS 17.4+) |
| iLoader X source code | [iamgasgass/iLoaderX](https://github.com/iamgasgass/iLoaderX) | Open-source fork of SideInstaller |
| LiveContainer installation | [Installation](https://livecontainer.github.io/docs/installation) | Standalone and LiveContainer + SideStore variants |
| LiveContainer + SideStore | [LiveContainer + SideStore](https://livecontainer.github.io/docs/installation/lc_sidestore) | Built-in SideStore install, certificate import and refresh |
| Standalone LiveContainer | [Standalone LiveContainer](https://livecontainer.github.io/docs/installation/standalone) | Installing LiveContainer through SideStore or AltStore |
| LiveContainer sources | [Sources](https://livecontainer.github.io/docs/guides/sources) | Adding AltStore-style sources in LiveContainer |
| LiveContainer guest apps | [Using Guest Apps](https://livecontainer.github.io/docs/faq/using-guest-apps) | Guest-app fixes, notifications and known issues |
| LiveContainer Home Screen | [Add to Home Screen](https://livecontainer.github.io/docs/guides/add-to-home-screen) | Launch App Shortcut requirements |
| LiveContainer source code | [LiveContainer/LiveContainer](https://github.com/LiveContainer/LiveContainer) | Open-source app launcher and releases |
| AltStore source format | [Make a source](https://faq.altstore.io/developers/make-a-source) | AltSource JSON fields used by `ios/altstore.json` |
| Hubblarr source | [ios/altstore.json](https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json) | AltStore-format source URL for SideStore, LiveContainer and AltStore |
| Hubblarr iOS releases | [GitHub Releases](https://github.com/giraycoskun/hubblarr/releases) | Unsigned `Hubblarr.ipa`, release notes and `altstore.json` asset |
| Hubblarr iOS source | [ios/](https://github.com/giraycoskun/hubblarr/tree/main/ios) | SwiftUI app, tests, release workflow and changelog |

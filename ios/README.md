# Hubblarr for iOS

The native SwiftUI client for a self-hosted Hubblarr gateway. It talks only to
your gateway, so the phone never receives Sonarr, Radarr or download-client API
keys. Released as an **unsigned IPA** for AltStore and SideStore, signed with
the user's own Apple ID.

![Dashboard](altstore/screenshots/dashboard.png)

## What is here

```
ios/
  Hubblarr/                 SwiftUI app target
    App/                    App entry, session state, navigation
    Core/                   API client, models, Keychain, cache, alerts
    Design/                 Theme and reusable SwiftUI components
    Features/               Dashboard, library, calendar, downloads, inbox,
                            integrations and settings screens
    Resources/              Assets and Info.plist
  HubblarrTests/            Unit tests plus real gateway fixtures
  altstore.json             AltStore/SideStore source
  altstore/                 Source icon and screenshots
  project.yml               XcodeGen project definition
  Version.xcconfig          Marketing version and build number
  CHANGELOG.md              Release notes extracted by the release workflow
```

The generated `Hubblarr.xcodeproj` is committed so the app opens without
XcodeGen. Use Xcode 16 or newer and an iOS 17+ SDK/simulator. Regenerate it after changing `project.yml` or adding files:

```bash
brew install xcodegen
cd ios
xcodegen generate
open Hubblarr.xcodeproj
```

## Architecture

- **SwiftUI, iOS 17+**, universal iPhone/iPad app, no third-party packages.
- **One API client** (`APIClient`, an actor) for the gateway's existing
  `/api/*` surface. It preserves reverse-proxy base paths, sends the session
  token explicitly, maps gateway errors to readable messages and falls back to
  the last successful GET when the gateway is unreachable.
- **Keychain session.** The gateway still owns the session; the app stores only
  its own `hubblarr_session` token in the Keychain, never upstream credentials.
- **Offline reads.** Successful GET responses are cached in Caches with a
  server/user-scoped key. Writes are never cached or replayed, and an offline
  banner shows when data is stale.
- **Face ID / Touch ID lock** through LocalAuthentication. The session remains
  in the Keychain behind the lock screen.
- **Local alerts.** A `BGAppRefreshTask` polls the inbox while iOS allows it and
  schedules local notifications for new events. APNs is intentionally absent:
  a self-signed build cannot use a push entitlement.
- **Deep links.** Gateway paths (`/library/...`, `/settings/services/...`) and
  `hubblarr://` URLs open the matching native screen, including notification
  taps.
- **Images** are fetched through the authenticated gateway image proxy, then
  cached in memory and on disk.

## Run against the demo

From the repository root:

```bash
npm ci
npm run demo
```

In Xcode, run the **Hubblarr** scheme on an iOS 17+ simulator. Enter
`http://localhost:8787` and sign in with `demo` / `hubblarr-demo`. The demo uses
in-process mock Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr,
Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma upstreams.

For simulator automation or screenshots, the Debug build understands these
environment variables (they are compiled out of Release):

| Variable | Purpose |
| --- | --- |
| `HUBBLARR_DEFAULT_SERVER` | Pre-fill the server URL on the sign-in screen. |
| `HUBBLARR_DEMO_SERVER`, `HUBBLARR_DEMO_USER`, `HUBBLARR_DEMO_PASSWORD` | Sign in automatically. |
| `HUBBLARR_START_TAB` | Start on `home`, `library`, `calendar`, `downloads` or `more`. |
| `HUBBLARR_START_URL` | Open a gateway or `hubblarr://` deep link after sign-in. |
| `HUBBLARR_LIBRARY_FILTER` | Start the Library tab on `all`, `series`, `movie`, `book` or `audiobook`. |
| `HUBBLARR_OPEN_ADD` | Open the Add media sheet on the Library tab. |

## Test

```bash
cd ios
xcodegen generate
xcodebuild test \
  -project Hubblarr.xcodeproj \
  -scheme Hubblarr \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

The unit tests decode fixtures captured from the real demo gateway and cover
session cookies, Keychain round-trip, cache fallback, error mapping, deep links
and formatting. `xcodebuild -showBuildSettings` confirms
`MARKETING_VERSION` comes from `Version.xcconfig`.

## Install with AltStore or SideStore

No paid Apple Developer account is required.

1. Install [AltStore](https://altstore.io/) (with AltServer on a Mac/PC) or
   [SideStore](https://sidestore.io/).
2. Add the source
   `https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json`
   or download `Hubblarr.ipa` from the latest GitHub release.
3. In AltStore, open **My Apps**, tap **+**, choose the IPA and sign in with your
   Apple ID.
4. Keep Background App Refresh enabled so AltStore can renew the seven-day
   free-account signature.

Free Apple IDs can sign at most three sideloaded apps. A build expires after
seven days unless AltStore refreshes it. Refresh before it expires to keep the
app and its Keychain session.

## Release a new version

The app versions independently from the gateway. It uses tags named
`ios-vX.Y.Z`, so gateway tags (`vX.Y.Z`) never trigger an iOS release.

1. Update `Version.xcconfig`:

   ```text
   MARKETING_VERSION = 0.2.0
   CURRENT_PROJECT_VERSION = 2
   ```

2. Add a matching `## [0.2.0] - YYYY-MM-DD` section to `CHANGELOG.md`.
3. Commit and merge to `main` through `dev`.
4. Tag the `main` commit and push:

   ```bash
   git tag ios-v0.2.0
   git push origin ios-v0.2.0
   ```

`.github/workflows/ios-release.yml` then validates the tag is on `main`, checks
the version and changelog, regenerates the project, runs the unit tests, builds
an unsigned archive, packages `Hubblarr.ipa`, verifies the bundle ID/version and
the absence of `_CodeSignature`, updates `altstore.json` on `main` with a
`[skip ci]` commit, attaches `Hubblarr.ipa` and `altstore.json` to a draft
GitHub release, and publishes it last so immutable-release protection locks a
complete release.

AltStore source updates need a token with write access to `main`. If branch
protection blocks `GITHUB_TOKEN`, allow the Actions bot to push that one file
or move the source update to a small dedicated workflow. To resume an
interrupted draft release without moving its tag, run the `iOS release`
workflow manually from `main` with the `ios-vX.Y.Z` tag as input. A published
release is immutable; if it is incomplete, bump the version and publish a new
tag.

## Limitations

- **No widgets, Siri or App Intents in this release.** Widgets need an App Group
  and an extension; free provisioning does not provide a durable App Group, so
  a sideloaded widget would not reliably share the session/data.
- **No APNs.** Local notifications depend on iOS granting background refresh;
  timing is not guaranteed. Open the app for an immediate sync.
- **No continuous background execution.** The gateway remains responsible for
  webhooks, integration polling and Web Push to the PWA.
- **Self-signed TLS is not bypassed.** Use a trusted HTTPS certificate for the
  gateway or a VPN. HTTP is accepted only for a local/trusted network.
- **The gateway must be reachable.** The app is a client, not a second copy of
  the media stack.

## Security notes

- The app never stores upstream API keys, passwords or proxy headers.
- Its gateway session lives in the Keychain with
  `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` and is sent only to the
  gateway host. Cross-host redirects and HTTPS downgrades are cancelled, and
  remote artwork never receives the gateway cookie.
- The UI offers Face ID/passcode locking and hides content in the app switcher,
  but the gateway remains the authority for access and revocation.
- Read caches live in iOS Caches and are cleared on sign-out; they are not
  backed up.
- There is no telemetry, analytics or third-party SDK.

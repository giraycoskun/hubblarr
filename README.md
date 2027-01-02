# Hubblarr

An iPhone-first web app and native iOS client for managing a self-hosted media stack. Hubblarr is a lightweight, self-hosted gateway plus an installable PWA and a SwiftUI app distributed through SideStore (with an optional LiveContainer path): no hosted control plane and no vendor account.

**Docs:** the [documentation source](docs/index.md) is built with Material for MkDocs, served by the gateway at `/docs`, and deployed to GitHub Pages from `main`.

**Release notes:** [gateway and PWA](CHANGELOG.md) · [native iOS](ios/CHANGELOG.md).

**Status:** Pre-release `0.5.5`. Expect breaking changes between builds; keep backups and avoid exposing the app publicly until you are comfortable with the risk. Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma use their documented HTTP APIs and are exercised end to end against a local mock stack; first-hand verification against your exact upstream versions is the next step. The remaining Helmarr integrations and native iOS limitations are tracked in [`docs/features-user-stories.md`](docs/features-user-stories.md). The native client lives in [`ios/`](ios/README.md) and shares the same gateway API.

![Dashboard](docs/screenshots/dashboard.png)

![Native iOS client](docs/screenshots/ios-dashboard.png)

## What works

- **Connections:** add, edit, test and remove multiple Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma instances, grouped like the landing page into Media, *arr, Downloads, Integrations and Monitoring. Credentials are encrypted at rest with AES-256-GCM.
- **Dashboard:** library completeness split into movies and TV episodes, with missing movie/episode counts; service health grouped like the landing page, live download speeds, queue counts and upcoming media.
- **Library:** combined library across Sonarr, Radarr, Grimmory and Audiobookshelf, with TV, Movies, Books and Audiobooks filters shown when the matching services are connected, author/format metadata, search, missing, on disk, watched (from Jellyfin) and service filters, sorting by name, release date, date added or runtime, pagination and item details, unreleased badges based on Radarr minimum availability, plus a missing-titles view for tracked media. Books and audiobooks have read-only details; Sonarr/Radarr actions remain unchanged.
- **Actions:** monitor series, seasons and movies; automatic searches; interactive release search and grab; remove with optional file deletion; add media with quality profile, root folder and Sonarr monitoring options.
- **Calendar:** recent and upcoming episodes and digital releases grouped by day, with Europe/Berlin-friendly date rendering.
- **Downloads:** qBittorrent and SABnzbd queue aggregation, progress, speeds, ETA, pause/resume and delete with optional files; qBittorrent shows counts for every torrent status.
- **Household:** owner and member accounts, server-enforced per-service grants, session revocation.
- **Operator console:** token-protected analytics, user administration and an integration-request queue with an optional contact email.
- **Integrations:** Seerr request pipeline with approve/decline actions, read-only Sonarr and Radarr health, download queue, missing titles, recently added items, root-folder storage and server version showcases, Bazarr missing subtitles/providers/health, Prowlarr indexer/search/health metrics, a read-only Jellyfin server/library/session showcase, read-only Audiobookshelf library, audio-track and recently-added stats, read-only Grimmory library counts plus in-progress and recently-added books, read-only Beszel system/container monitoring with live CPU, memory, disk, uptime, health warnings and per-container load, and read-only Uptime Kuma status-page monitoring with monitor status, 24-hour uptime, response times, active incidents and scheduled maintenance, each linked from the dashboard. Audiobookshelf authenticates with a user API token from **Config → Users → your account**; enter the server URL, for example `http://192.168.1.10:13378`. Grimmory uses a local username and password and signs in through its API; enter the server URL, for example `http://192.168.1.10:6060`. Beszel signs in with the email and password of a Beszel user account, and supports the emailed 6-digit MFA code when MFA is enabled; enter the hub root URL, for example `http://192.168.1.10:8090`. MFA sessions are stored encrypted at rest and renewed before expiry, so background checks keep working across gateway restarts until the session expires or is revoked or the connection's URL or credentials change. Existing API-key connections keep working and switch to password sign-in when edited with an email and password. Uptime Kuma uses a published status page with no credentials: enter the status page URL, for example `http://192.168.1.10:3001/status/default`, or the hub root URL for the `default` slug.
- **Notifications:** an in-app inbox with unread/read state, an app-icon badge and deep links, category-level in-app/push preferences, Web Push test delivery, background checks for Sonarr/Radarr media additions, deletions, upgrades and server access problems, and optional Sonarr/Radarr webhooks for grabs, imports, renames and health events. Service settings include a test-event button.
- **PWA:** standalone Home Screen install, manifest and icons, offline app shell, update prompt and safe-area layout.
- **Native iOS:** SwiftUI client for iPhone and iPad with Keychain session, Face ID lock, offline read cache, local alerts after background refresh, native navigation, authenticated image caching and the same core gateway features. Distributed as a self-signed SideStore IPA from an AltStore-format source, with an optional LiveContainer path; no paid Apple Developer account.

## Architecture

```
iPhone PWA / native iOS  ──HTTPS──>  Hubblarr gateway  ──HTTP(S)──>  Sonarr / Radarr
  (no upstream credentials)             │                        qBittorrent / SABnzbd
                                        ├── SQLite (encrypted secrets, sessions, grants)
                                        ├── Web Push (VAPID) + webhooks
                                        └── app shell / native API
```

The gateway is the only component that holds upstream credentials. This avoids browser CORS and mixed-content restrictions, lets alerts work while the app is closed, and keeps API keys out of localStorage, IndexedDB and browser bundles.

## How Hubblarr differs from Helmarr and Dasharr

Hubblarr is not an App Store client. **Helmarr** is a native iOS/iPadOS/macOS app and **Dasharr** is a native iOS/Android app; both connect the phone directly to the services you run. Hubblarr places a self-hosted gateway between its PWA or sideloaded native app and those services:

- **One private endpoint:** the phone only needs to reach Hubblarr, not every admin API.
- **Central credentials:** upstream keys are encrypted on the gateway, not stored in the browser.
- **Household access:** owner/member accounts and per-service grants are enforced server-side.
- **Server-side work:** webhooks, notification fan-out and integration health checks continue while the PWA is closed.
- **No vendor subscription or control plane:** you deploy and update the gateway yourself.
- **Native + PWA:** the same gateway serves both clients; the native app adds Keychain session storage, Face ID and local alerts.
- **Current native limits:** no widgets or Siri/App Intents in the self-signed release, because free provisioning cannot provide a durable App Group or APNs.

Native apps remain the better choice if you want zero server setup or deep Apple-platform integration. See [How Hubblarr differs](docs/why-hubblarr.md) for the full comparison and tradeoffs.

## Quick start with the demo stack

Try the hosted demo at [hubblarr.vps.giraycoskun.dev](https://hubblarr.vps.giraycoskun.dev), or run the mock stack locally.

Requirements: Node.js 24+ (Node 26 recommended; the gateway uses the built-in `node:sqlite`). The demo needs no external services.

```bash
npm install
npm run demo
```

Open `http://localhost:8787` and sign in with **`demo` / `hubblarr-demo`**. The demo starts mock Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma upstreams, seeds those connections, and resets its data on every run. It is for local evaluation only; do not expose it to the internet.

## Run your own instance

```bash
npm install
npm run build
HUBBLARR_DATA_DIR=./data \
HUBBLARR_ADMIN_TOKEN="$(openssl rand -hex 16)" \
npm start
```

Open the app and create an account. Signup is open: new accounts start as members and receive access to all services that exist at signup. The separate operator token opens `/admin` for analytics, integration requests and account administration, including creating owners and changing roles. The token is never printed; set it with `HUBBLARR_ADMIN_TOKEN`.

Put Hubblarr behind an HTTPS reverse proxy (Caddy, Traefik, Nginx) or a VPN before using it from an iPhone. The installed PWA and Web Push require a secure origin. For a step-by-step Docker Compose, HTTPS and backup walkthrough, see the [self-hosting guide](docs/self-hosting.md).

### Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `HUBBLARR_PORT` | `8787` (or `PORT`) | HTTP listen port. |
| `HUBBLARR_HOST` | `0.0.0.0` | Bind address. |
| `HUBBLARR_DATA_DIR` | `./data` | SQLite database and generated master key. |
| `HUBBLARR_MASTER_KEY` | generated in `HUBBLARR_DATA_DIR/master.key` | 32-byte base64 or 64-hex key used to encrypt service credentials. Back it up separately. |
| `HUBBLARR_ADMIN_TOKEN` | none | Operator token for `/admin`. When unset, the admin console is disabled. |
| `HUBBLARR_SETUP_TOKEN` | none | Legacy alias for `HUBBLARR_ADMIN_TOKEN`; used only when the new name is unset. |
| `HUBBLARR_DEPLOYMENT_ENV` | `production` | Set to `development` on the dev Stack to show the DEV badge in the app header. |
| `HUBBLARR_SECURE_COOKIES` | `true` in production | Set `false` only for local HTTP development. |
| `HUBBLARR_APP_ORIGIN` | request origin | Public origin, e.g. `https://hubblarr.example.com`, used for CSRF checks and webhook URLs. |
| `HUBBLARR_WEBHOOK_BASE_URL` | app origin | URL that upstream services use to reach Hubblarr webhooks, e.g. an internal LAN address when the public UI is behind SSO. |
| `HUBBLARR_VAPID_SUBJECT` | `mailto:admin@hubblarr.local` | VAPID contact for Web Push. Use a real `mailto:` or HTTPS URL. |
| `HUBBLARR_MONITOR_INTERVAL_SECONDS` | `60` | Whole seconds between gateway checks for server access problems and Sonarr/Radarr library additions, deletions and upgrades. Set `0` to disable background checks. |
| `HUBBLARR_STATIC_DIR` | `./dist/web` | Built PWA assets. |
| `HUBBLARR_DOCS_DIR` | `./dist/docs` | Built Material docs served at `/docs`. The Docker image fills this automatically. |

**Back up the database and the master key separately.** If the master key is lost, upstream credentials must be entered again; they cannot be recovered from the database or the browser.

### Docker

```bash
cp .env.example .env
# Set HUBBLARR_MASTER_KEY, HUBBLARR_ADMIN_TOKEN and HUBBLARR_SECURE_COOKIES
docker compose up --build
```

The compose file defaults to `HUBBLARR_SECURE_COOKIES=false` so a local HTTP trial works. Set it to `true` when you access Hubblarr through HTTPS. The `/data` volume holds SQLite and the master key. With `HUBBLARR_ADMIN_TOKEN` set, the admin console is available at `/admin`; without it, the console is disabled but signup and the app still work.

The image builds the Material docs in a separate stage and serves them from the same gateway at `/docs`.

For main-branch webhook setup, see [Deployment](docs/deployment.md).

## Using it on your phone

### Native iOS app

The native SwiftUI app is distributed as an unsigned IPA for SideStore. Follow SideStore's official [prerequisites](https://docs.sidestore.io/docs/installation/prerequisites) and [install guide](https://docs.sidestore.io/docs/installation/install) to set up LocalDevVPN and the initial iloader install on a computer; no AltServer is required. Add `https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json` (an AltStore-format source) in SideStore's **Sources** tab, or import `Hubblarr.ipa` from the latest `ios-v*` release, then sign it with your own Apple ID. Free accounts can sign three apps and must refresh every seven days. The optional [LiveContainer path](docs/native-ios.md#optional-livecontainer-path) covers running Hubblarr inside LiveContainer; it has not been tested there on a physical device. See [`ios/README.md`](ios/README.md) and [Native iOS](docs/native-ios.md) for build and release details.

### Installable PWA

1. Open the HTTPS URL.
2. Install it: on iPhone or iPad use Safari's **Share → Add to Home Screen**; on Android use Chrome's menu → **Install app** (or **Add to Home screen**).
3. Launch Hubblarr from the Home Screen.
4. In **Settings → Notifications**, enable notifications on the device and send a push test.
5. Background checks for server access problems and Sonarr/Radarr media additions/deletions run automatically once services are connected. Optionally, in **Settings → [Sonarr/Radarr] → Service webhook**, copy the webhook URL into Sonarr/Radarr under **Settings → Connect → Add → Webhook**, enable grabs, imports, health issues and test, then use **Send test event** in Hubblarr for more detailed events.
6. Use the bell in the app bar to open the inbox. Mark alerts read, follow their deep link, or turn whole categories of in-app and push alerts off under **Settings → Notifications**.

Web Push on iPhone requires an installed Home Screen web app and a user permission prompt; Android Chrome supports Web Push from the installed app. Delivery timing is controlled by iOS and Focus settings. The native iOS app uses local notifications after a background inbox refresh instead of APNs, because a self-signed build cannot use a push entitlement; it receives the same library-change and server-access notifications from the gateway inbox.

## Development

```bash
npm run dev        # Vite UI on :5173, gateway on :8787
npm test           # gateway, auth, adapters and API integration tests
npm run typecheck  # web and server TypeScript
npm run build      # PWA + server bundle in dist/
```

For the native app:

```bash
cd ios
brew install xcodegen
xcodegen generate
xcodebuild test -project Hubblarr.xcodeproj -scheme Hubblarr \
  -destination 'platform=iOS Simulator,name=iPhone 16'
```

The test suite drives the real HTTP adapters against an in-process mock upstream and verifies upstream state changes, encrypted-at-rest credentials, CSRF, grants, webhook ingestion, background service/library monitoring, notification read state, category preferences, Seerr request actions and the Seerr/Sonarr/Radarr/Bazarr/Prowlarr/Jellyfin/Audiobookshelf/Grimmory/Beszel/Uptime Kuma integration showcases.

GitHub Actions checks pushes and pull requests targeting `main` and `dev`. Komodo builds and deploys the gateway on signed pushes to `main`. `ios-vX.Y.Z` tags run the native tests, publish an unsigned IPA and update the AltStore-format source (`ios/altstore.json`). See [Deployment](docs/deployment.md) and [Native iOS](docs/native-ios.md).

## Documentation

The GitHub Pages site lives in `docs/` and uses Material for MkDocs. The Docker image builds it and the gateway serves it at `/docs`. For a local `npm start`, build the docs into the served directory first:

```bash
uvx --from mkdocs-material mkdocs build --strict --site-dir dist/docs
uvx --from mkdocs-material mkdocs serve
```

`.github/workflows/pages.yml` deploys the same site to GitHub Pages on pushes to `main`. Enable **Settings → Pages → Build and deployment → GitHub Actions** in the repository once. The published URL follows the repository name: `https://<owner>.github.io/<repo>/`.

## Security notes

- Upstream credentials, proxy headers, webhook secrets and the VAPID private key are encrypted at rest; the master key is supplied outside the database.
- Signup is open; new members receive access to the services that exist at signup. The `/admin` analytics, integration requests and account console is protected by `HUBBLARR_ADMIN_TOKEN`.
- Owner-only service configuration, server-enforced member grants on API, dashboard, media, downloads and webhook delivery.
- Same-origin mutation checks and SameSite session cookies; no CORS proxy.
- Metadata endpoints are blocked for upstream URLs and redirects are restricted to the configured host. Custom headers and private LAN targets remain an explicit owner decision.
- Telemetry is off. The gateway stores configuration, sessions, push subscriptions and a bounded audit trail; it does not mirror media libraries.
- This MVP has not been through an independent security audit. Run it on a trusted network or behind an authenticated tunnel, keep it patched, and rotate credentials if a webhook URL leaks.

## License

Hubblarr is free software licensed under the [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). You may run, study, modify and share it. If you make a modified version available over a network, section 13 requires you to offer those users the corresponding source. There is no warranty.

The `v0.1.0` release remains available under the PolyForm Strict License 1.0.0; releases from `v0.2.0` onward are under the AGPL-3.0-only.

The production dependency audit found MIT, ISC, BlueOak, BSD, Apache-2.0 and one MPL-2.0 package (`web-push`) — no GPL, AGPL or LGPL dependencies. See [Licensing](docs/licensing.md) for the audit and [Third-party notices](THIRD_PARTY_NOTICES.md) for the inventory.

## Scope

Implemented: Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma. Planned but not implemented: Lidarr, Jackett, NZBHydra2, Plex, Emby, Tautulli, Jellystat, Tracearr, Tdarr, Unraid, SSH/SFTP/Wake-on-LAN and Wizarr. Seerr supports request approval/decline; Sonarr and Radarr service tiles open read-only integration pages while their library actions remain available in Library; Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma are currently read-only. Manual subtitle search/download, indexer editing, Jellyfin/Audiobookshelf/Grimmory actions, and Beszel and Uptime Kuma administration are not implemented.

Native client: the SwiftUI app in [`ios/`](ios/README.md) covers the same dashboard, library, calendar, downloads, inbox, integrations and household screens. Accepted native limits in the self-signed release: no Home Screen widgets, no Siri/App Intents and no APNs; the app uses local alerts after background refresh. See [Native iOS](docs/native-ios.md), the [technical plan](docs/technical-plan.md) and the [user stories](docs/features-user-stories.md).

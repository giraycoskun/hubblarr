# Hubblarr

**Your self-hosted media stack, managed from an iPhone Home Screen.**

Hubblarr is an iPhone-first web app and native SwiftUI client backed by a self-hosted gateway. It connects to Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin and Beszel without a hosted control plane or a vendor account.

**Pre-release:** this is version `0.2.0`. Expect breaking changes and incomplete flows; keep backups and do not expose it publicly until you are comfortable with the risk.

![Hubblarr dashboard](screenshots/dashboard.png)

![Native iOS client](screenshots/ios-dashboard.png)

## Why it exists

Most media-stack apps are native clients that connect directly from your phone to each service. Hubblarr takes a different route:

- The web and native clients only talk to **your** Hubblarr gateway.
- The gateway holds the upstream credentials, encrypted at rest.
- The gateway does the server-side work: queuing, webhooks, retries and Web Push.
- Install the PWA from Safari on iPhone/iPad or Chrome on Android with **Add to Home Screen**, or the native SwiftUI app through AltStore/SideStore. There is no App Store listing.

This gives you one stable private endpoint for the phone and a smaller credential surface on the device. The tradeoff is that you must run the gateway on your LAN or behind a VPN/reverse proxy.

[Read the full comparison with Helmarr and Dasharr](why-hubblarr.md).

## Current surface

| Area | What works |
| --- | --- |
| Library | Combined Sonarr/Radarr library, search and filters, item details, missing titles, calendar |
| Actions | Monitor series/seasons/movies, automatic search, release search and grab, add/remove media |
| Downloads | qBittorrent and SABnzbd queues, speeds, progress, ETA, pause/resume/delete, per-status torrent counts |
| Integrations | Seerr request approval/decline; read-only Bazarr, Prowlarr, Jellyfin and Beszel health showcases |
| Household | Open member signup, owner/member roles, per-service grants, session revocation |
| Operator console | Token-protected `/admin` with signup/activity analytics, integration requests and user administration |
| Notifications | In-app inbox, unread badge, deep links, category preferences, Web Push test delivery, Sonarr/Radarr webhooks |
| PWA | Standalone install, offline app shell, update prompt, safe-area layout |
| Native iOS | SwiftUI app for iPhone/iPad, Keychain session, Face ID lock, offline read cache, local alerts, self-signed AltStore release |

## Architecture

```text
iPhone PWA / native iOS  ──HTTPS──>  Hubblarr gateway  ──HTTP(S)──>  Sonarr / Radarr
  (no upstream credentials)             │                        qBittorrent / SABnzbd
                                        ├── SQLite (encrypted secrets, sessions, grants)
                                        ├── Web Push (VAPID) + webhooks
                                        └── app shell / native API
```

The gateway is the only component that holds upstream credentials. This avoids browser CORS and mixed-content restrictions, lets alerts work while the app is closed, and keeps API keys out of localStorage, IndexedDB and browser bundles.

## Status

The MVP and native iOS client are implemented and tested against a local mock stack. Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin and Beszel use their documented HTTP APIs. First-hand verification against every upstream version is still ongoing.

Remaining Helmarr integrations and the native/PWA parity exceptions are tracked in [Feature user stories](features-user-stories.md) and the [technical plan](technical-plan.md). The native client design, build and release flow are in [Native iOS](native-ios.md).

Deployment is described in [Deployment](deployment.md): GitHub Actions tests and notifies Komodo, development builds run in Komodo, and production images are published from version tags to GHCR.

## Install the docs locally

The Docker image builds the docs and serves them at `/docs` on the same origin. To run the source site locally:

```bash
uvx --from mkdocs-material mkdocs serve
```

The site is built from this `docs/` directory with Material for MkDocs and deployed to GitHub Pages by `.github/workflows/pages.yml` on `main`.

## License

Hubblarr is free software licensed under the [GNU Affero General Public License v3.0 only](licensing.md) (`AGPL-3.0-only`), an OSI-approved copyleft license. You can run, study, modify and share it; if you offer a modified version as a network service, you must offer users the corresponding source. There is no warranty.

The `v0.1.0` release remains under the PolyForm Strict License 1.0.0; releases from `v0.2.0` onward are under `AGPL-3.0-only`. See [Licensing](licensing.md) for the dependency audit and the exact terms.

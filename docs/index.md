# Hubblarr

**Your self-hosted media stack, managed from an iPhone Home Screen.**

Hubblarr is an iPhone-first web app and native SwiftUI client backed by a self-hosted gateway. It connects to Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma without a hosted control plane or a vendor account.

[Go to demo instance](https://hubblarr.vps.giraycoskun.dev/){ .md-button .md-button--primary target="_blank" rel="noopener" }
[Self-hosting guide](self-hosting.md){ .md-button }

**Pre-release:** this is version `0.5.4`. Expect breaking changes and incomplete flows; keep backups and do not expose it publicly until you are comfortable with the risk.

## Demo

!!! example "Demo instance"

    Open **[hubblarr.vps.giraycoskun.dev](https://hubblarr.vps.giraycoskun.dev/)** to try the installable Hubblarr PWA in your browser against a mock media stack.

    To run the mock stack locally instead, use `npm run demo` and open `http://localhost:8787` with `demo` / `hubblarr-demo`. Ready for your own server? Follow the [self-hosting guide](self-hosting.md).

![Hubblarr dashboard](screenshots/dashboard.png)

![Native iOS client](screenshots/ios-dashboard.png)

## Choose a client

Hubblarr gives you two clients for the same self-hosted gateway. Install the
PWA directly from your gateway URL, or install the native SwiftUI app through
SideStore using your own Apple ID. LiveContainer is an optional way to run the
app inside a container; it is not needed for the direct SideStore install and is
not yet device-tested with Hubblarr.

```mermaid
flowchart TB
    URL["Open Hubblarr gateway HTTPS URL<br/>in Safari or Chrome"]
    URL --> PWA["Installable PWA<br/>Add to Home Screen · Install app"]
    SRC["AltStore-format source JSON or unsigned IPA"] --> SS["SideStore<br/>optional LiveContainer path"]
    SS --> SIGN["Self-sign with your own Apple ID"]
    SIGN --> IOS["Native SwiftUI app<br/>Face ID · Keychain · offline reads"]
    PWA -->|"HTTPS session cookie + Web Push"| GW["Hubblarr gateway<br/>encrypted upstream credentials · webhooks"]
    IOS -->|"HTTPS session cookie"| GW
    GW --> SVC["Sonarr · Radarr · qBittorrent · SABnzbd · Seerr · ..."]
```

| Client | Install | Best for | Guide |
| --- | --- | --- | --- |
| **Installable PWA** | Open the HTTPS gateway URL → **Add to Home Screen** or **Install app** | Fastest setup, Android/desktop and iPhone/iPad, automatic updates through the service worker | [PWA setup](pwa.md) |
| **Native iOS via SideStore** | Follow [SideStore setup](https://docs.sidestore.io/docs/installation/install) with iloader and LocalDevVPN → add the [AltStore-format source](https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json) → self-sign with a free Apple ID. Optional [LiveContainer path](native-ios.md#optional-livecontainer-path) | Face ID lock, Keychain session, native navigation, offline read cache and local alerts; needs SideStore and a seven-day refresh. LiveContainer is optional and not yet device-tested with Hubblarr | [Native iOS](native-ios.md) |

## Why it exists

Most media-stack apps are native clients that connect directly from your phone to each service. Hubblarr takes a different route:

- The web and native clients only talk to **your** Hubblarr gateway.
- The gateway holds the upstream credentials, encrypted at rest.
- The gateway does the server-side work: queuing, webhooks, retries and Web Push.
- Install the PWA from Safari on iPhone/iPad or Chrome on Android with **Add to Home Screen**, or the native SwiftUI app through SideStore (optionally inside LiveContainer). There is no App Store listing.

This gives you one stable private endpoint for the phone and a smaller credential surface on the device. The tradeoff is that you must run the gateway on your LAN or behind a VPN/reverse proxy.

[Read the full comparison with Helmarr and Dasharr](why-hubblarr.md).

## Current surface

| Area | What works |
| --- | --- |
| Library | Combined Sonarr, Radarr, Grimmory and Audiobookshelf library with conditional TV, Movies, Books and Audiobooks views, author/format metadata, search and filters including missing, on disk and Jellyfin watched, unreleased badges, sorting, read-only book/audiobook details, missing titles and calendar |
| Actions | Monitor series/seasons/movies, automatic search, release search and grab, add/remove media |
| Downloads | qBittorrent and SABnzbd queues, speeds, progress, ETA, pause/resume/delete, per-status torrent counts |
| Integrations | Seerr request approval/decline; read-only Sonarr and Radarr health, queue, missing, recently added, storage and server showcases; read-only Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma health showcases |
| Household | Open member signup, owner/member roles, per-service grants, session revocation |
| Operator console | Token-protected `/admin` with signup/activity analytics, integration requests and user administration |
| Notifications | In-app inbox, unread badge, deep links, category preferences, Web Push test delivery, Sonarr/Radarr webhooks |
| PWA | Standalone install, offline app shell, update prompt, safe-area layout |
| Native iOS | SwiftUI app for iPhone/iPad, Keychain session, Face ID lock, offline read cache, local alerts, self-signed SideStore release (AltStore-format source) |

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

The MVP and native iOS client are implemented and tested against a local mock stack. Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma use their documented HTTP APIs. First-hand verification against every upstream version is still ongoing.

Remaining Helmarr integrations and the native/PWA parity exceptions are tracked in [Feature user stories](features-user-stories.md) and the [technical plan](technical-plan.md). The native client design, build and release flow are in [Native iOS](native-ios.md).

For your own server, start with [Self-hosting](self-hosting.md). See [Deployment](deployment.md) for the main-branch webhook.

## Install the docs locally

The Docker image builds the docs and serves them at `/docs` on the same origin. To run the source site locally:

```bash
uvx --from mkdocs-material mkdocs serve
```

The site is built from this `docs/` directory with Material for MkDocs and deployed to GitHub Pages by `.github/workflows/pages.yml` on `main`.

## License

Hubblarr is free software licensed under the [GNU Affero General Public License v3.0 only](licensing.md) (`AGPL-3.0-only`), an OSI-approved copyleft license. You can run, study, modify and share it; if you offer a modified version as a network service, you must offer users the corresponding source. There is no warranty.

The `v0.1.0` release remains under the PolyForm Strict License 1.0.0; releases from `v0.2.0` onward are under `AGPL-3.0-only`. See [Licensing](licensing.md) for the dependency audit and the exact terms.

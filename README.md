# Dasharr

An iPhone-first progressive web app for managing a self-hosted media stack. Dasharr is a lightweight, self-hosted gateway plus an installable PWA: no hosted control plane, no vendor account, and no native app required.

**Status:** MVP implemented in this repository. Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr and Jellyfin use their documented HTTP APIs and are exercised end to end against a local mock stack; first-hand verification against your exact upstream versions is the next step. The remaining Helmarr integrations and native iOS limitations are tracked in [`docs/features-user-stories.md`](docs/features-user-stories.md).

![Dashboard](docs/screenshots/dashboard.png)

## What works

- **Connections:** add, edit, test and remove multiple Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr and Jellyfin instances. Credentials are encrypted at rest with AES-256-GCM.
- **Dashboard:** library completeness split into movies and TV episodes, with missing movie/episode counts; service health, live download speeds, queue counts and upcoming media.
- **Library:** combined Sonarr/Radarr library, search, TV/movies filters, service filters, pagination and item details, plus a missing-titles view for tracked media.
- **Actions:** monitor series, seasons and movies; automatic searches; interactive release search and grab; remove with optional file deletion; add media with quality profile and root folder selection.
- **Calendar:** recent and upcoming episodes and digital releases grouped by day, with Europe/Berlin-friendly date rendering.
- **Downloads:** qBittorrent and SABnzbd queue aggregation, progress, speeds, ETA, pause/resume and delete with optional files; qBittorrent shows counts for every torrent status.
- **Household:** owner and member accounts, server-enforced per-service grants, session revocation.
- **Integrations:** Seerr request pipeline with approve/decline actions, Bazarr missing subtitles/providers/health, Prowlarr indexer/search/health metrics, and a read-only Jellyfin server/library/session showcase, each linked from the dashboard.
- **Notifications:** an in-app inbox with unread/read state, an app-icon badge and deep links, category-level in-app/push preferences, Web Push test delivery, and Sonarr/Radarr webhooks for grabs, imports and health events. Service settings include a test-event button.
- **PWA:** standalone Home Screen install, manifest and icons, offline app shell, update prompt and safe-area layout.

## Architecture

```
iPhone PWA  ──HTTPS──>  Dasharr gateway  ──HTTP(S)──>  Sonarr / Radarr
  (no upstream                 │                        qBittorrent / SABnzbd
   credentials)                ├── SQLite (encrypted secrets, sessions, grants)
                               ├── Web Push (VAPID)
                               └── service worker for the app shell
```

The gateway is the only component that holds upstream credentials. This avoids browser CORS and mixed-content restrictions, lets alerts work while the app is closed, and keeps API keys out of localStorage, IndexedDB and browser bundles.

## Quick start with the demo stack

Requirements: Node.js 24+ (Node 26 recommended; the gateway uses the built-in `node:sqlite`). The demo needs no external services.

```bash
npm install
npm run demo
```

Open `http://localhost:8787` and sign in with **`demo` / `dasharr-demo`**. The demo starts a mock Sonarr, Radarr, qBittorrent and SABnzbd, seeds four connections, and resets its data on every run. It is for local evaluation only; do not expose it to the internet.

## Run your own instance

```bash
npm install
npm run build
DASHARR_DATA_DIR=./data \
DASHARR_SETUP_TOKEN="$(openssl rand -hex 16)" \
npm start
```

Open the app, paste the setup token, and create the owner account. The token is printed once at startup when no owner exists.

Put Dasharr behind an HTTPS reverse proxy (Caddy, Traefik, Nginx) or a VPN before using it from an iPhone. The installed PWA and Web Push require a secure origin.

### Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `DASHARR_PORT` | `8787` (or `PORT`) | HTTP listen port. |
| `DASHARR_HOST` | `0.0.0.0` | Bind address. |
| `DASHARR_DATA_DIR` | `./data` | SQLite database and generated master key. |
| `DASHARR_MASTER_KEY` | generated in `DASHARR_DATA_DIR/master.key` | 32-byte base64 or 64-hex key used to encrypt service credentials. Back it up separately. |
| `DASHARR_SETUP_TOKEN` | generated | Fixed first-run setup token. Useful for deployment automation. |
| `DASHARR_SECURE_COOKIES` | `true` in production | Set `false` only for local HTTP development. |
| `DASHARR_APP_ORIGIN` | request origin | Public origin, e.g. `https://dasharr.example.com`, used for CSRF checks and webhook URLs. |
| `DASHARR_WEBHOOK_BASE_URL` | app origin | URL that upstream services use to reach Dasharr webhooks, e.g. an internal LAN address when the public UI is behind SSO. |
| `DASHARR_VAPID_SUBJECT` | `mailto:admin@dasharr.local` | VAPID contact for Web Push. Use a real `mailto:` or HTTPS URL. |
| `DASHARR_STATIC_DIR` | `./dist/web` | Built PWA assets. |

**Back up the database and the master key separately.** If the master key is lost, upstream credentials must be entered again; they cannot be recovered from the database or the browser.

### Docker

```bash
cp .env.example .env
# Set DASHARR_MASTER_KEY, DASHARR_SETUP_TOKEN and DASHARR_SECURE_COOKIES
docker compose up --build
```

The compose file defaults to `DASHARR_SECURE_COOKIES=false` so a local HTTP trial works. Set it to `true` when you access Dasharr through HTTPS. The `/data` volume holds SQLite and the master key.

## Using it on iPhone

1. Open the HTTPS URL in Safari.
2. Tap **Share → Add to Home Screen**.
3. Launch Dasharr from the Home Screen.
4. In **Settings → Notifications**, enable notifications on the device and send a push test.
5. In **Settings → [Sonarr/Radarr] → Service webhook**, copy the webhook URL into Sonarr/Radarr under **Settings → Connect → Add → Webhook**. Enable grabs, imports, health issues and test, then use **Send test event** in Dasharr.
6. Use the bell in the app bar to open the inbox. Mark alerts read, follow their deep link, or turn whole categories of in-app and push alerts off under **Settings → Notifications**.

Web Push on iPhone requires an installed Home Screen web app and a user permission prompt. Delivery timing is controlled by iOS and Focus settings. Native widget and Siri/App Intents integration are accepted exceptions for the PWA-only scope.

## Development

```bash
npm run dev        # Vite UI on :5173, gateway on :8787
npm test           # gateway, auth, adapters and API integration tests
npm run typecheck  # web and server TypeScript
npm run build      # PWA + server bundle in dist/
```

The test suite drives the real HTTP adapters against an in-process mock upstream and verifies upstream state changes, encrypted-at-rest credentials, CSRF, grants, webhook ingestion, notification read state, category preferences, Seerr request actions and the Seerr/Bazarr/Prowlarr/Jellyfin integration showcases.

GitHub Actions runs the same test, typecheck, build and production-dependency audit on pushes and pull requests targeting `main` and `dev`.

## Security notes

- Upstream credentials, proxy headers, webhook secrets and the VAPID private key are encrypted at rest; the master key is supplied outside the database.
- Owner-only service configuration, server-enforced member grants on API, dashboard, media, downloads and webhook delivery.
- Same-origin mutation checks and SameSite session cookies; no CORS proxy.
- Metadata endpoints are blocked for upstream URLs and redirects are restricted to the configured host. Custom headers and private LAN targets remain an explicit owner decision.
- Telemetry is off. The gateway stores configuration, sessions, push subscriptions and a bounded audit trail; it does not mirror media libraries.
- This MVP has not been through an independent security audit. Run it on a trusted network or behind an authenticated tunnel, keep it patched, and rotate credentials if a webhook URL leaks.

## Scope

Implemented: Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr and Jellyfin. Planned but not implemented: Lidarr, Jackett, NZBHydra2, Plex, Emby, Tautulli, Jellystat, Tracearr, Tdarr, Unraid, SSH/SFTP/Wake-on-LAN and Wizarr. Seerr supports request approval/decline; Bazarr, Prowlarr and Jellyfin are currently read-only. Manual subtitle search/download, indexer editing and Jellyfin actions are not implemented.

Accepted native limitations: no iOS Home Screen widgets, no native Siri/App Intents. In-app cards and Web Push remain available. See the [technical plan](docs/technical-plan.md) and the [user stories](docs/features-user-stories.md).

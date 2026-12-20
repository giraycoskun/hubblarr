# Getting started

## Requirements

- Node.js 24 or newer (Node 26 recommended; the gateway uses the built-in `node:sqlite` module).
- An HTTPS origin for the installed PWA and Web Push. A LAN HTTP trial works, but iOS will not treat it as a secure installable app.
- Docker is optional. The demo does not require it.

## Try the demo

A hosted demo is available at **[hubblarr.vps.giraycoskun.dev](https://hubblarr.vps.giraycoskun.dev)**.

The local demo starts mock upstreams for every supported integration and resets its data on each run.

```bash
npm install
npm run demo
```

Open `http://localhost:8787` and sign in with:

```text
username: demo
password: hubblarr-demo
```

The demo is for local evaluation only. Do not expose it to the internet.

## Run your own instance

For a complete Docker Compose, HTTPS reverse proxy and backup walkthrough, see the [self-hosting guide](self-hosting.md).

```bash
npm install
npm run build
HUBBLARR_DATA_DIR=./data \
HUBBLARR_ADMIN_TOKEN="$(openssl rand -hex 16)" \
npm start
```

Open the app and create an account. Signup is open: new accounts start as members and receive access to all services that exist at signup. The operator token opens `/admin` for analytics and account administration, including creating owners and changing roles. The token is never printed; set it with `HUBBLARR_ADMIN_TOKEN`.

Put Hubblarr behind an HTTPS reverse proxy (Caddy, Traefik, Nginx) or a VPN before using it from an iPhone.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `HUBBLARR_PORT` | `8787` (or `PORT`) | HTTP listen port. |
| `HUBBLARR_HOST` | `0.0.0.0` | Bind address. |
| `HUBBLARR_DATA_DIR` | `./data` | SQLite database and generated master key. |
| `HUBBLARR_MASTER_KEY` | generated in `HUBBLARR_DATA_DIR/master.key` | 32-byte base64 or 64-hex key used to encrypt service credentials. Back it up separately. |
| `HUBBLARR_ADMIN_TOKEN` | none | Operator token for `/admin`. When unset, the admin console is disabled. |
| `HUBBLARR_SETUP_TOKEN` | none | Legacy alias for `HUBBLARR_ADMIN_TOKEN`; used only when the new name is unset. |
| `HUBBLARR_DEPLOYMENT_ENV` | `production` | Set to `development` on the dev Stack to show the DEV badge in the app header. |
| `HUBBLARR_SECURE_COOKIES` | `true` in production | Set `false` only for a local HTTP trial. |
| `HUBBLARR_APP_ORIGIN` | request origin | Public origin used for CSRF checks and webhook URLs. |
| `HUBBLARR_WEBHOOK_BASE_URL` | app origin | URL reachable by Sonarr/Radarr for webhooks. |
| `HUBBLARR_VAPID_SUBJECT` | `mailto:admin@hubblarr.local` | VAPID contact for Web Push. |
| `HUBBLARR_MONITOR_INTERVAL_SECONDS` | `60` | Whole seconds between gateway checks for server access problems and Sonarr/Radarr library additions, deletions and upgrades. Set `0` to disable background checks. |
| `HUBBLARR_STATIC_DIR` | `./dist/web` | Built PWA assets. |
| `HUBBLARR_DOCS_DIR` | `./dist/docs` | Built Material docs served at `/docs`; the Docker image fills this automatically. |

**Back up the database and `master.key` separately.** If the master key is lost, upstream credentials cannot be recovered and must be entered again.

## Docker

```bash
cp .env.example .env
# Set HUBBLARR_MASTER_KEY, HUBBLARR_ADMIN_TOKEN and HUBBLARR_SECURE_COOKIES
docker compose up --build
```

The compose file defaults to `HUBBLARR_SECURE_COOKIES=false` for a local HTTP trial. Set it to `true` when serving Hubblarr over HTTPS. The `/data` volume holds SQLite and the master key. With `HUBBLARR_ADMIN_TOKEN` set, the admin console is available at `/admin`; without it, the console is disabled but signup and the app still work.

The Docker image builds the Material docs and serves them from the same gateway at `/docs`.

For the GitHub Actions and Komodo development/production pipeline, see [Deployment](deployment.md).

## Install the PWA on your phone

The web client is an installable Progressive Web App served by your gateway. No app store account is needed.

1. Open the HTTPS gateway URL.
2. Install it: on iPhone or iPad use Safari's **Share → Add to Home Screen**; on Android use Chrome's menu → **Install app** (or **Add to Home screen**).
3. Launch Hubblarr from the Home Screen.
4. In **Settings → Notifications**, enable notifications and send a push test.
5. Background checks for server access problems and Sonarr/Radarr media additions/deletions run automatically once services are connected. Optionally add a Sonarr/Radarr webhook under **Settings → Connect → Add → Webhook** from the service's webhook URL in Hubblarr for grabs, imports, renames and health events.
6. Use the bell in the app bar for the inbox, unread state and deep links.

Web Push on iPhone requires an installed Home Screen web app and a user permission prompt; Android Chrome supports Web Push from the installed app. Delivery timing is controlled by iOS and Focus settings. The native iOS app receives the same inbox notifications as local alerts after its background refresh.

See [PWA setup](pwa.md) for platform-specific install steps, updates, troubleshooting and the comparison with the native client. To use the native iOS app through AltStore instead, see [Native iOS](native-ios.md).

## Development

```bash
npm run dev        # Vite UI on :5173, gateway on :8787
npm test           # gateway, auth, adapters and API integration tests
npm run typecheck  # web and server TypeScript
npm run build      # PWA + server bundle in dist/
```

The test suite drives the real HTTP adapters against an in-process mock upstream. It covers upstream state changes, encrypted-at-rest credentials, CSRF, grants, webhook ingestion, notification state, Seerr request actions and the integration showcases.

## Documentation site

The Docker image builds the docs and the gateway serves them at `/docs`. For a local `npm start`, build them into the served directory first:

```bash
uvx --from mkdocs-material mkdocs build --strict --site-dir dist/docs
uvx --from mkdocs-material mkdocs serve
```

GitHub Actions also deploys the site from `main` using GitHub Pages. Enable **Settings → Pages → Build and deployment → GitHub Actions** once in the repository. The published URL follows the repository name: `https://<owner>.github.io/<repo>/`.

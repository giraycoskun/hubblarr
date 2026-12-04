# Getting started

## Requirements

- Node.js 24 or newer (Node 26 recommended; the gateway uses the built-in `node:sqlite` module).
- An HTTPS origin for the installed PWA and Web Push. A LAN HTTP trial works, but iOS will not treat it as a secure installable app.
- Docker is optional. The demo does not require it.

## Try the demo

The demo starts mock upstreams for every supported integration and resets its data on each run.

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

```bash
npm install
npm run build
HUBBLARR_DATA_DIR=./data \
HUBBLARR_SETUP_TOKEN="$(openssl rand -hex 16)" \
npm start
```

Open the app, paste the setup token and create the owner account. Set `HUBBLARR_SETUP_TOKEN` to choose the token yourself, or leave it unset to have the gateway generate one. The active token is printed at startup and stays valid across restarts; `npm run setup-token` prints it again. A generated token expires 24 hours after creation.

Put Hubblarr behind an HTTPS reverse proxy (Caddy, Traefik, Nginx) or a VPN before using it from an iPhone.

### Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `HUBBLARR_PORT` | `8787` (or `PORT`) | HTTP listen port. |
| `HUBBLARR_HOST` | `0.0.0.0` | Bind address. |
| `HUBBLARR_DATA_DIR` | `./data` | SQLite database and generated master key. |
| `HUBBLARR_MASTER_KEY` | generated in `HUBBLARR_DATA_DIR/master.key` | 32-byte base64 or 64-hex key used to encrypt service credentials. Back it up separately. |
| `HUBBLARR_SETUP_TOKEN` | generated | Fixed first-run setup token. When set, it is used instead of a generated token and is printed at startup while setup is pending. |
| `HUBBLARR_SECURE_COOKIES` | `true` in production | Set `false` only for a local HTTP trial. |
| `HUBBLARR_APP_ORIGIN` | request origin | Public origin used for CSRF checks and webhook URLs. |
| `HUBBLARR_WEBHOOK_BASE_URL` | app origin | URL reachable by Sonarr/Radarr for webhooks. |
| `HUBBLARR_VAPID_SUBJECT` | `mailto:admin@hubblarr.local` | VAPID contact for Web Push. |
| `HUBBLARR_STATIC_DIR` | `./dist/web` | Built PWA assets. |
| `HUBBLARR_DOCS_DIR` | `./dist/docs` | Built Material docs served at `/docs`; the Docker image fills this automatically. |

**Back up the database and `master.key` separately.** If the master key is lost, upstream credentials cannot be recovered and must be entered again.

## Docker

```bash
cp .env.example .env
# Set HUBBLARR_MASTER_KEY, HUBBLARR_SETUP_TOKEN and HUBBLARR_SECURE_COOKIES
docker compose up --build
```

The compose file defaults to `HUBBLARR_SECURE_COOKIES=false` for a local HTTP trial. Set it to `true` when serving Hubblarr over HTTPS. The `/data` volume holds SQLite and the master key. Read the active token with `docker compose logs hubblarr`, or print it again with `docker compose exec hubblarr npm run setup-token`.

The Docker image builds the Material docs and serves them from the same gateway at `/docs`.

For the GitHub Actions and Komodo development/production pipeline, see [Deployment](deployment.md).

## Install on your phone

1. Open the HTTPS URL.
2. Install it: on iPhone or iPad use Safari's **Share → Add to Home Screen**; on Android use Chrome's menu → **Install app** (or **Add to Home screen**).
3. Launch Hubblarr from the Home Screen.
4. In **Settings → Notifications**, enable notifications and send a push test.
5. In **Settings → [Sonarr/Radarr] → Service webhook**, copy the webhook URL into Sonarr/Radarr under **Settings → Connect → Add → Webhook**.
6. Use the bell in the app bar for the inbox, unread state and deep links.

Web Push on iPhone requires an installed Home Screen web app and a user permission prompt; Android Chrome supports Web Push from the installed app. Delivery timing is controlled by iOS and Focus settings.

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

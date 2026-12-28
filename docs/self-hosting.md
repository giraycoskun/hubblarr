# Self-hosting Hubblarr

Hubblarr is a single self-hosted gateway that serves the installable web app
(PWA), the native iOS API and this documentation. This guide covers a Docker
Compose deployment behind HTTPS, a plain Node.js install, backups and
connecting your services.

Want to look first? Open the [hosted demo instance](https://hubblarr.vps.giraycoskun.dev/)
before deploying anything.

## What you need

- A Linux host, VM, NAS or always-on computer that can reach Sonarr, Radarr,
  your download clients and the rest of your stack.
- Either Docker Engine with Compose v2 (recommended) or Node.js 24+ (Node 26
  recommended).
- A hostname served over HTTPS through a reverse proxy or private tunnel. The
  installed PWA and Web Push require a trusted secure origin. A LAN HTTP trial
  works in a browser, but it is not suitable for a phone install.
- A small amount of memory and disk for the gateway, SQLite database and logs;
  media stays in your existing library storage.

## Docker Compose

```bash
git clone https://github.com/giraycoskun/hubblarr.git
cd hubblarr
cp .env.example .env
```

Edit `.env` before starting:

| Variable | What to set |
| --- | --- |
| `HUBBLARR_MASTER_KEY` | Generate with `openssl rand -base64 32`. It encrypts upstream credentials and proxy headers. Keep a copy outside the server; it cannot be recovered if lost. |
| `HUBBLARR_ADMIN_TOKEN` | Generate with `openssl rand -hex 16`. It protects `/admin` and is never shown in the app. |
| `HUBBLARR_APP_ORIGIN` | Your public origin, for example `https://hubblarr.example.com`. |
| `HUBBLARR_SECURE_COOKIES` | Set to `true` when Hubblarr is served over HTTPS. Leave `false` only for a local HTTP trial. |
| `HUBBLARR_WEBHOOK_BASE_URL` | Optional. URL that Sonarr and Radarr use to reach Hubblarr webhooks, for example `http://192.168.1.10:8787`, when that differs from the public origin. |
| `HUBBLARR_VAPID_SUBJECT` | A contact for Web Push, such as `mailto:you@example.com`. |
| `HUBBLARR_MONITOR_INTERVAL_SECONDS` | Optional. Whole seconds between background checks for server access problems and Sonarr/Radarr library additions, deletions and upgrades. Defaults to `60`; set `0` to disable them. |

Start the stack:

```bash
docker compose up -d --build
docker compose logs -f hubblarr
```

The Compose file publishes port `8787` and stores SQLite, the generated
`master.key` and push keys in the `hubblarr-data` volume at `/data`. The Docker
image also builds this documentation and serves it at `/docs` on the same
gateway.

Open `http://<server>:8787` to verify the gateway responds.

### Create your owner account

Signup on the landing page is open and creates member accounts. To create the
household owner:

1. Open `/admin`.
2. Sign in with `HUBBLARR_ADMIN_TOKEN`.
3. Create a user with the **Owner** role. Alternatively, create an account from
   the sign-in screen and change its role to Owner in `/admin`.

New members receive access to the services that exist at signup; adjust grants
per member in `/admin`. Only owners can add, edit or remove services.

## Put it behind HTTPS

Terminate TLS at a reverse proxy or private tunnel and forward traffic to the
gateway. Do not expose the raw HTTP port to the internet.

With [Caddy](https://caddyserver.com/) and a DNS record pointing
`hubblarr.example.com` at your server:

```text
hubblarr.example.com {
    reverse_proxy 127.0.0.1:8787
}
```

If the proxy runs on the same host, change the Compose port mapping to
`"127.0.0.1:8787:8787"` so the gateway is reachable only through the proxy,
then recreate the stack with `docker compose up -d`. Set
`HUBBLARR_APP_ORIGIN=https://hubblarr.example.com` and
`HUBBLARR_SECURE_COOKIES=true`, restart the container and open the HTTPS URL.

Traefik and Nginx work the same way: forward the original host and scheme, and
configure WebSocket upgrades if your proxy requires them. If you reach the
gateway through a VPN or Tailscale instead, its HTTPS certificate still must be
trusted by the phone for Home Screen installation and push.

Review [Security](security.md) before sharing access. Keep the gateway and
upstream admin APIs off the public internet when possible, and restrict the
public origin with your proxy's authentication or a VPN.

## Run without Docker (Node.js)

Node.js 24 or newer is required. The gateway uses the built-in `node:sqlite`
module, so there is no native database build step.

```bash
git clone https://github.com/giraycoskun/hubblarr.git
cd hubblarr
npm ci
npm run build
HUBBLARR_DATA_DIR=/var/lib/hubblarr \
HUBBLARR_ADMIN_TOKEN="$(openssl rand -hex 16)" \
HUBBLARR_APP_ORIGIN="https://hubblarr.example.com" \
HUBBLARR_SECURE_COOKIES=true \
npm start
```

Run it under a process manager that restarts on failure. An example systemd
unit, with secrets in an `EnvironmentFile`:

```ini
[Unit]
Description=Hubblarr gateway
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=/opt/hubblarr
EnvironmentFile=/opt/hubblarr/.env
Environment=HUBBLARR_DATA_DIR=/var/lib/hubblarr
Environment=NODE_ENV=production
ExecStart=/usr/bin/node dist/server/index.js
Restart=on-failure
User=hubblarr
Group=hubblarr

[Install]
WantedBy=multi-user.target
```

Run `npm run build` after pulling updates so the PWA, server bundle and
documentation in `dist/` match the new source.

### Configuration reference

[Getting started](getting-started.md#configuration) lists every variable,
including `HUBBLARR_PORT`, `HUBBLARR_HOST`, `HUBBLARR_MASTER_KEY`,
`HUBBLARR_DATA_DIR`, `HUBBLARR_STATIC_DIR` and `HUBBLARR_DOCS_DIR`.

**Back up the database and `master.key` separately.** If the master key is
lost, encrypted service credentials cannot be recovered and must be entered
again.

## Backups and upgrades

The data directory holds `hubblarr.db`, a generated `master.key` when
`HUBBLARR_MASTER_KEY` is not set, and Web Push state. For a simple backup, keep
it on a bind mount instead of a named volume:

```yaml
volumes:
  - ./data:/data
```

Stop the stack, archive the directory, and store the archive encrypted off the
server. Keep the master key in a password manager or secret store as well, so
a lost server volume does not lose both halves of your credentials.

To upgrade a Docker deployment, fetch the latest source and rebuild:

```bash
git pull
docker compose up -d --build
```

Database migrations run automatically at startup. To roll back, check out the
previous release or image tag, restore the matching database backup if a
migration already ran, and confirm `/api/health` and `/` respond.

## Connect your stack

Sign in as the owner, open **Settings → Add service**, enter the service URL
and credentials, and use **Test connection** before saving. Supported services
are Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin,
Audiobookshelf, Grimmory, Beszel and Uptime Kuma.

- **Sonarr and Radarr:** create an API key under **Settings → General**.
  Hubblarr checks the server and its library automatically for access problems
  and media additions/deletions. Optionally copy the service webhook URL from
  Hubblarr into each app under **Settings → Connect → Add → Webhook** and
  enable grabs, imports and health to receive more detailed webhook events.
- **qBittorrent:** uses its web UI username and password.
- **Audiobookshelf:** create an API token under **Config → Users → your
  account** and enter the server URL, for example `http://192.168.1.10:13378`.
  Hubblarr shows library counts, audio-track stats, recent items and server
  health.
- **Grimmory:** uses a local Grimmory username and password and signs in
  through its API. Enter the server URL, for example
  `http://192.168.1.10:6060`. Hubblarr shows library counts, audiobook/ebook
  totals, books in progress, recently added titles and server health.
- **Beszel:** uses the email and password of a verified Beszel user account and
  signs in through the hub API. Enter the hub root URL, for example
  `http://192.168.1.10:8090`. Existing API-key connections keep working and
  switch to password sign-in when you edit them and enter an email and
  password; the stored API key is removed when the new credentials are saved.
  If MFA is enabled, leave the MFA code blank and save or test once to send a
  6-digit code to the account email, then enter it within three minutes and
  test again. Background checks reuse the signed-in session without sending
  codes. The gateway stores MFA sessions encrypted at rest and renews them
  before they expire, so checks continue after a gateway restart without a new
  code. Enter a fresh code from the Edit connection screen if the Beszel
  session expires or is revoked, or after changing the hub URL, email or
  password. Accounts with password sign-in disabled cannot use this flow.
- **Uptime Kuma:** uses a published status page and needs no credential. Enter
  the status page URL, for example `http://192.168.1.10:3001/status/default`,
  or the hub root URL to use the `default` status page. Hubblarr shows monitor
  status, 24-hour uptime, response times, active incidents and scheduled
  maintenance. If the service is not on the default slug, include
  `/status/<slug>` in the URL. Add custom headers in the service form when a
  reverse proxy protects the status page.

Give household members access to selected services in `/admin`. Then install a
client:

- [PWA setup](pwa.md) for the installable web app.
- [Native iOS](native-ios.md) for the SideStore build and optional LiveContainer path.

For a full variable reference see [Getting started](getting-started.md). The
maintainer's CI/CD pipeline is described in [Deployment](deployment.md); it is
not required to self-host Hubblarr.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Upstream service cannot be reached | The gateway needs a network path to the service. From a container, `localhost` points at the container itself; use the host's LAN address or a shared Docker network. Health alerts appear in the inbox for users with access to that service. |
| No access or library notifications | Leave `HUBBLARR_MONITOR_INTERVAL_SECONDS` above `0` (default `60`), check the library and server-access toggles under **Settings → Notifications**, and confirm the user has access to the service. |
| Login redirects or cookies do not stick | Set `HUBBLARR_APP_ORIGIN` to the exact HTTPS origin and `HUBBLARR_SECURE_COOKIES=true`, then restart the gateway. |
| PWA install or push is unavailable | Open the HTTPS URL in Safari or Chrome, and install to the Home Screen before enabling notifications. Plain HTTP and untrusted certificates are not sufficient on iPhone. |
| Uptime Kuma says the status page was not found | Check the URL and slug. Monitors must be assigned to a published status page; `http://host:3001` uses the `default` slug. |
| Audiobookshelf reports authentication failed | Generate a fresh API token under **Config → Users → your account** and paste it into the API token field. |
| Grimmory rejects the username or password | Use a local Grimmory account with library access. Accounts restricted to OIDC-only sign-in need an admin-created local account or an account that can use password login. |
| Beszel rejects the email or password | Use the email and password of a verified Beszel user. Accounts with password sign-in disabled cannot use this flow. Existing API-key connections keep working until edited with an email and password. |
| Beszel asks for an MFA code | Leave the MFA code blank and test or save once to send a 6-digit code to the Beszel account email, then enter it within three minutes. Codes are single-use; if expired, clear it and test again to request a new one. MFA sessions are stored encrypted and renewed automatically, so a gateway restart keeps the connection working until the session expires or is revoked or its URL or credentials change. |
| Admin console says not configured | Set `HUBBLARR_ADMIN_TOKEN` in `.env` and recreate the container. |

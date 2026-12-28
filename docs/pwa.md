# PWA setup

Hubblarr's web client is an installable Progressive Web App (PWA) served by
your own gateway. There is no app store listing or vendor account: the HTTPS
origin that serves the gateway also serves the web manifest, icons and service
worker.

## Delivery flow

```mermaid
flowchart TD
    URL["Open Hubblarr gateway HTTPS URL"] --> LOGIN["Sign in or create an account"]
    LOGIN --> INSTALL["Safari: Share → Add to Home Screen<br/>Chrome: Install app"]
    INSTALL --> APP["Installed PWA<br/>app shell + service worker"]
    APP -->|"HTTPS session cookie"| GW["Hubblarr gateway<br/>encrypted upstream credentials · webhooks"]
    GW -->|"Web Push via VAPID"| APP
    GW --> STACK["Sonarr · Radarr · qBittorrent · SABnzbd · Seerr · ..."]
```

## Before you install

- A Hubblarr gateway reachable from your phone over **HTTPS** with a trusted
  certificate. A LAN HTTP trial works in a browser, but iOS will not treat it as
  a secure installable app and Web Push will not work.
- Safari on iPhone/iPad or Chrome/Edge on Android/desktop. On iPhone and iPad,
  Add to Home Screen is a Safari action.
- Try the [hosted demo](https://hubblarr.vps.giraycoskun.dev) before deploying,
  or follow [Getting started](getting-started.md) and [Deployment](deployment.md)
  to run the gateway and production image.

## Install the PWA

1. Open `https://your-hubblarr-host` in your phone's browser. The origin must
   match the public URL configured for the gateway and its reverse proxy.
2. Sign in with an existing account, or create a member account from the sign-in
   screen.
3. Install the app:
    - **iPhone / iPad (Safari):** tap **Share → Add to Home Screen → Add**.
    - **Android (Chrome):** open the menu and choose **Install app** or
      **Add to Home screen**.
    - **Desktop (Chrome / Edge):** use the install icon in the address bar.
4. Launch Hubblarr from the Home Screen or app launcher. It opens standalone
   with safe-area layout and its own app icon.
5. Open **More → Notifications** (Settings on the web layout), enable
   notifications and send a push test. On iPhone and iPad, Web Push requires the
   installed Home Screen app plus the system notification permission prompt.
6. The gateway checks enabled servers and Sonarr/Radarr libraries in the
   background for access problems and media additions/deletions, so no webhook
   is required for those alerts. To also forward grabs, imports, renames and
   health events, open a Sonarr or Radarr service in Hubblarr, copy its
   **Service webhook** URL, then add it in Sonarr or Radarr under
   **Settings → Connect → Add → Webhook**. Use the gateway's test-event button
   to confirm the event lands in the inbox.
7. After a gateway update, reload or relaunch the PWA and accept the service
   worker update prompt when it appears.

## Updates, offline behaviour and sessions

- The service worker precaches the app shell, icons and static assets. An
  installed PWA opens even when the network is unavailable, but live library,
  download and inbox data still need the gateway.
- Writes are sent to the gateway only. They are not cached or replayed while the
  phone is offline.
- The gateway session uses an HttpOnly cookie scoped to the gateway origin.
  Upstream API keys and service passwords stay encrypted in the gateway
  database and never enter browser storage.
- Web Push is delivered by the gateway while it is running. The gateway keeps
  checking enabled servers and Sonarr/Radarr libraries even when the PWA is
  closed, and the phone's focus mode and browser permission determine when the
  notification is shown.

## PWA or native iOS?

Both clients use the same gateway API and show the same library, downloads,
inbox and integrations. Choose based on how you want to install and run the app:

| | Installable PWA | Native iOS via SideStore |
| --- | --- | --- |
| Setup | Open the HTTPS URL and add it to the Home Screen | Set up SideStore with iloader and LocalDevVPN, add the AltStore-format source and self-sign the IPA with your Apple ID; optionally run it inside LiveContainer |
| Updates | Automatic through the service worker on reload | Install a new release or refresh the signature through SideStore (or through LiveContainer's built-in SideStore) |
| Notifications | Web Push from the gateway | Local alerts after an iOS background refresh; no APNs in the free-signed build. Local alerts inside LiveContainer are unverified. |
| Device features | Browser sandbox, standalone layout, push alerts | Keychain session, Face ID lock, native navigation, haptics, offline read cache |
| Platforms | iPhone, iPad, Android and desktop browsers | iPhone and iPad, iOS 17+ |
| Extra requirements | HTTPS origin | SideStore with LocalDevVPN plus a free Apple ID; initial computer install with iloader; seven-day signature refresh and three-app free-account limit (LiveContainer + SideStore uses one slot; standalone LiveContainer adds a slot) |

The native client uses SideStore for the direct install and documents
LiveContainer as an optional path. See [Native iOS](native-ios.md) for the full
architecture, SideStore and LiveContainer explanation, production release flow
and resource links.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Add to Home Screen is missing | Open the gateway in Safari on iPhone/iPad over HTTPS. Chrome/Firefox on iOS cannot add a web app to the Home Screen. |
| No install prompt on Android/desktop | Use the browser menu's Install app or Add to Home screen action. |
| Notification toggle is missing or no push arrives | Install the PWA first, allow notifications in iOS/Android settings, confirm the gateway uses HTTPS and a stable public origin. Send a push test from the installed app. |
| Library changes or server access problems do not appear | Confirm `HUBBLARR_MONITOR_INTERVAL_SECONDS` is not `0`, the relevant library/server-access toggles are on under **Settings → Notifications**, and your account has access to the affected service. |
| Webhook events do not appear | Make sure `HUBBLARR_WEBHOOK_BASE_URL` (or the request origin) is reachable by Sonarr/Radarr, and paste the exact service webhook URL into each service. |
| An update is not appearing | Reload or relaunch the installed PWA, apply the service worker update prompt, and confirm the gateway is running the new image tag. |
| Gateway unreachable | Check DNS, TLS certificate, reverse proxy and VPN. The PWA is only a client; the gateway must be reachable for live data. |

## Related

- [Getting started](getting-started.md) — run the demo, configure the gateway and deploy with Docker.
- [Deployment](deployment.md) covers the Komodo webhook and iOS releases.
- [Native iOS](native-ios.md) — SideStore self-signing, optional LiveContainer path, architecture and release flow.
- [Security](security.md) — session, credentials and network boundaries.

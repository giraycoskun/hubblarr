# How Hubblarr differs from Helmarr and Dasharr

Hubblarr is a **self-hosted gateway with an installable PWA and a native iOS client**, not an app-store client. That single architectural choice explains most of the differences below.

This comparison uses the public product pages available on **1 December 2026**. Vendor apps change; verify current pricing, platform support and privacy terms in their stores and documentation.

## Short answer

- **Helmarr** is a native app for iPhone, iPad and Mac that connects to the services you run.
- **Dasharr** is a native iOS and Android app that connects directly to your services over your network, with a free tier and a Premium tier.
- **Hubblarr** offers a browser-installed PWA and a SwiftUI app sideloaded through SideStore (optionally inside LiveContainer). Both talk only to *your* Hubblarr gateway; the gateway talks to the media services and keeps the upstream credentials.

Hubblarr is therefore a different trust and deployment model, not a clone of either native app.

## Side by side

| Dimension | Hubblarr | Helmarr | Dasharr |
| --- | --- | --- | --- |
| Delivery | PWA from Safari plus a self-signed native iOS app, both against a self-hosted gateway | Native iOS, iPadOS and macOS app | Native iOS and Android app |
| Install source | [PWA setup](pwa.md) from your HTTPS URL → Add to Home Screen; [IPA via SideStore](native-ios.md) (optional LiveContainer path) | Apple App Store | App Store / Google Play |
| Connection path | Phone → your gateway → Sonarr/Radarr/etc. | Native app → services (per public description) | Native app → services over the local network |
| Upstream credentials | Encrypted in the gateway's SQLite database with AES-256-GCM | Managed by the native app on the Apple device; see vendor privacy policy | On-device secure storage (Keychain/Keystore) |
| Vendor account | None; local owner/member accounts | No vendor account described on the public site | Public FAQ says no account is needed |
| Household access | Gateway-enforced per-service grants and roles | Device-centric native app | Device-centric native app |
| Webhooks and alerts | Gateway receives upstream webhooks, sends Web Push to the PWA and schedules local alerts in the native app | Native app capabilities; check vendor docs | Native app capabilities; check vendor docs |
| Remote access | Gateway must be reachable over HTTPS/VPN | Use the vendor's supported network setup | Public FAQ recommends a VPN or reverse proxy |
| Native widgets / Siri | **Not available** in the self-signed native build or PWA; Face ID, Keychain and local alerts are native | Helmarr advertises native dashboard widgets | Native platform capabilities; check vendor docs |
| Offline behaviour | PWA caches the app shell; native app caches last successful reads. Writes need the gateway in both. | Native app caching rules | Native app caching rules |
| Updates | You deploy the gateway; the PWA updates through its service worker; the native app updates through SideStore (or LiveContainer) | App Store updates | App Store / Play updates |
| Source and licensing | Open source under the GNU AGPL-3.0-only; modified network deployments must offer their source | Public source is not linked from the vendor site; app-store terms apply | Public source is not linked from the vendor site; free tier plus Premium |
| Cost model | No vendor subscription; you pay for your own server | Check the current App Store listing | Free tier; Premium subscription/lifetime options |

## What the gateway changes

### Credentials never reach the browser

The iPhone receives an HttpOnly session cookie. API keys, passwords and proxy headers stay in the gateway database, encrypted with a master key stored outside the database. A stolen phone session can be revoked; it does not contain the upstream credentials.

The tradeoff is centralisation: the gateway becomes a high-value component. Protect it with HTTPS, a strong owner password, patched dependencies and a backed-up `master.key`.

### The phone does not need direct access to every service

The browser only needs to reach Hubblarr. The gateway can reach Sonarr, Radarr, qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma on the LAN. This avoids exposing each admin API to the phone's network and avoids browser CORS/mixed-content problems when a service is HTTP-only.

### Server-side work continues while the app is closed

Webhook ingestion, notification fan-out, integration health checks and Web Push run in the gateway. A service worker cannot run continuously on iOS, so anything that must happen while the PWA is closed belongs on the server.

### Multiple people can share one deployment

Hubblarr has owner and member accounts plus per-service grants. A household member can be given access to selected services without receiving the owner's upstream API keys. Native apps are generally configured per device.

## What native apps still do better

The self-signed Hubblarr iOS client adds a real app process, Keychain session storage, Face ID/passcode lock, native navigation, local notifications after a background refresh and an authenticated image cache. It still accepts these limits:

- No Home Screen or Lock Screen widgets and no Siri/App Intents in the free-signed build. Those need an extension, an App Group or an APNs entitlement that free provisioning does not provide reliably.
- No APNs channel; local alerts depend on iOS granting background refresh.
- No continuous background execution while the app is closed; the gateway handles webhooks and Web Push for the PWA.
- A gateway must be deployed, reachable and maintained.

If widgets, Siri or a zero-server setup matter more than self-hosting and central credential control, a vendor-native app is the better fit.

## Why choose Hubblarr

- You want a single private endpoint for the phone instead of exposing every admin API.
- You want the source on your own server and no vendor control plane.
- You want household accounts and service-level grants.
- You want webhook-driven notifications and server-side integration checks while the PWA is closed.
- You are comfortable running Docker or Node and an HTTPS reverse proxy/VPN.
- You want both a browser-installed PWA and a native iOS client without a hosted control plane.
- You accept the missing widget/Siri/APNs capabilities in the free-signed native build.

## Sources

- [Helmarr](https://helmarr.com/) — native iOS, iPadOS and macOS app; direct connections; native widgets.
- [Helmarr privacy policy](https://helmarr.com/privacy.html) — local app data and direct service connections.
- [Dasharr](https://dasharr.com/) — native iOS/Android app; free and Premium tiers; direct local-network connections; Keychain/Keystore storage.
- [Hubblarr technical plan](technical-plan.md) — architecture, trust boundaries and delivery plan.
- [Hubblarr native iOS client](native-ios.md) — SwiftUI architecture, SideStore distribution, optional LiveContainer path and limitations.

Hubblarr is an independent project. It is not affiliated with or endorsed by Helmarr, Dasharr, Sonarr, Radarr or any other integrated service.

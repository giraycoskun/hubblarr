# Hubblarr technical plan

Build Hubblarr as an iPhone-first PWA and native SwiftUI client backed by a self-hosted gateway. Target Helmarr's publicly documented management workflows across all 23 listed integrations, while explicitly recording native iOS features that the self-signed build cannot reproduce.

Status: MVP plus native iOS client implemented in this repository; this document remains the target architecture and delivery plan. Research baseline: 30 November 2026. Companion documents: [Feature user stories](features-user-stories.md) and [Native iOS](native-ios.md).

**Accepted scope decision:** Hubblarr ships both the PWA and a native SwiftUI client. The native app is a first-class client of the same gateway and is distributed as an unsigned SideStore IPA (with an optional LiveContainer path) and an AltStore-format source; no hosted control plane or App Store account is involved. Home/Lock Screen widgets and Siri/App Intents remain accepted exceptions for the self-signed build because free provisioning cannot provide a durable App Group or APNs entitlement. In-app cards, Web Push and supported badges remain in scope. Manual Shortcuts recipes are optional future work, not a release requirement.

**MVP implementation status (1 December 2026):** The repository now contains a working self-hosted gateway and iPhone-first PWA. It implements open member signup, owner roles, an operator token for `/admin` analytics and user administration, encrypted service credentials, member grants, Sonarr/Radarr libraries, details, monitoring, searches, releases, add/delete, qBittorrent/SABnzbd queues and controls, a combined dashboard/calendar, Web Push test delivery, a background gateway monitor for server access problems and Sonarr/Radarr library additions/deletions, Sonarr/Radarr webhook alerts with a durable per-user in-app inbox, unread badge and category-level in-app/push preferences, Seerr request approval plus read-only Bazarr/Prowlarr/Jellyfin/Audiobookshelf/Grimmory integration showcases, read-only Beszel system/container monitoring and read-only Uptime Kuma status-page monitoring, an offline app shell and an update prompt. `npm test` covers auth, encryption, all twelve adapters, API integration, background monitoring and notification inbox/preferences; the production bundle was smoke-tested. Not yet implemented: the remaining Helmarr integrations, Bazarr/Prowlarr/Jellyfin/Audiobookshelf/Grimmory write actions, SSH/SFTP/Wake-on-LAN, durable notification outbox/retry and deduplication, per-service/event preferences, quiet hours, automatic webhook configuration and the full device/security release gates in M5. See `README.md` for the exact current surface.

## The parity target is documented behavior, not a native-app clone

The MVP currently uses React, TypeScript, Vite, Fastify and the built-in `node:sqlite` module; the UI uses hand-written CSS tokens rather than Tailwind. This plan assumes a self-hosted, single-household deployment with multiple users and multiple instances of a service. Use Hubblarr branding and original UI/assets; do not copy Helmarr's proprietary implementation or artwork.

Research covered Helmarr's homepage, all 23 service pages, its integration guide, proxy guides, and its public App Store description/release notes. The App Store lookup returned version 2.5.1. These are advertised capabilities, not independently tested app behavior or an exhaustive inventory of every screen. The service pages and App Store listing differ in coverage; use their union and keep discrepancies visible.

**Completion means every documented story is implemented and tested, or explicitly accepted as a platform exception.** An MVP with Sonarr, Radarr and downloads is a useful first release, not full Helmarr parity. First-hand comparison against Helmarr and versioned upstream API checks remain discovery work.

### iPhone capabilities determine the architecture

| Capability | PWA outcome | Implementation or limitation |
| --- | --- | --- |
| Home Screen installation and standalone UI | Supported | HTTPS, web manifest, icons, service worker, installation guidance and safe-area layouts. |
| Libraries, calendars, requests, downloads, monitoring | Supported through gateway | Same-origin APIs; upstream credentials never returned to the browser. |
| Push alerts and app-icon badges | Supported with conditions | Web Push for installed Home Screen apps on iOS 16.4+, user permission requested from a tap, feature detection and real-device testing. Delivery timing remains OS/network controlled. |
| Background monitoring while app is closed | Gateway responsibility | Persistent server jobs and webhooks. Do not rely on an iPhone service worker running continuously or on periodic background sync. |
| HTTP-only LAN services, private certificates, custom headers | Gateway responsibility | Browser talks HTTPS to Hubblarr; gateway connects to explicitly configured upstreams. Prefer trusted TLS; explicitly configured LAN HTTP is a security tradeoff. No global TLS verification bypass. |
| SSH, SFTP and Wake-on-LAN | Gateway responsibility | WSS terminal backed by server-side SSH/SFTP; a reachable gateway on the target LAN sends UDP magic packets. A PWA does not open raw SSH/TCP or UDP sockets. |
| Device-dependent LAN/WAN auto-switching | Adapted, not identical | One stable Hubblarr hostname via split DNS, VPN or reverse proxy. Upstream primary/fallback selection reflects gateway reachability, not the iPhone's Wi-Fi/SSID. |
| Native Home/Lock Screen widgets | Accepted parity exception for the free-signed build | Offer in-app dashboard cards and badges in the PWA and native client. A WidgetKit extension is out of scope until distribution can provide an App Group reliably. |
| Siri and App Intents/Shortcuts integration | Accepted parity exception for the free-signed build | No Siri/App Intents in the native client for now. Manual Shortcuts recipes using deep links or scoped APIs are optional future work, not required for release. |
| iOS Keychain storage of service credentials | Gateway-owned secrets | Encrypt upstream credentials on the user's gateway. The native app keeps only its gateway session in the Keychain; the PWA keeps an HttpOnly session cookie. |
| Offline use | Read-only, opt-in | Cached app shell and selected snapshots with timestamps; no queued destructive commands. Storage can be evicted. |
| Native SwiftUI and iPad UI | Delivered | A universal SwiftUI client covers iPhone and iPad with adaptive grids and native navigation. No Mac Catalyst or macOS-native distribution in this release. |

WebKit explicitly documents iPhone Web Push support. Helmarr's promotional description of Safari push as unreliable is not evidence that Web Push is unavailable. Installation, permission, connectivity, Focus settings and device testing must be part of acceptance.

## Keep one gateway inside the user's trust boundary

### Recommended stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React, TypeScript and Vite | A client-heavy dashboard does not need public-page SSR; one language across UI and gateway. |
| UI | Hand-written CSS design tokens, native controls and safe-area/dynamic viewport support | Dependency-light, full control of iPhone layout and focus states; the MVP uses this instead of Tailwind. |
| Server state and routing | TanStack Query and React Router | Paginated caching, invalidation and resumable deep links without a custom client state framework. |
| PWA | Workbox `injectManifest` with a custom service worker | Explicit offline shell, navigation fallback, update prompt and push handlers. |
| Backend | Node.js 24+, TypeScript and Fastify, with built-in `node:sqlite` | Avoids native SQLite compilation and supports long-running HTTP/WebSocket handlers; pin versions at implementation time. |
| Durable state | SQLite with WAL and migrations | Appropriate for one small installation; no Redis/PostgreSQL requirement for the first release. |
| Jobs | Inline webhook dispatch in the MVP; durable SQLite job/outbox worker planned | Keeps the first release small; durable retries remain required before high-volume notification sources are added. |
| Terminal and files | xterm.js frontend; maintained server-side SSH/SFTP library | Browser terminal rendering with credentials and host verification handled by the gateway. |
| Tests | Vitest with an in-process mock upstream, plus Playwright/WebKit device checks | Covers adapters and API contracts against real HTTP; device checks cover rendering and touch. |
| Packaging | One app container, persistent data volume, Docker Compose example | Low operational burden; works behind an existing Caddy/Traefik/Nginx proxy or VPN. |

These are proposed choices for an empty repository, not dependency selections already validated in code. Use current compatible releases, lock them, and review license/security maintenance before adopting them. Do not add microservices, a hosted control plane, Redis, Kubernetes or a plugin marketplace for initial parity.

### Component responsibilities

1. **PWA:** renders dashboard and service screens, holds no upstream credentials, and calls the gateway over same-origin HTTPS. It refreshes on foreground/resume and displays stale or partial results honestly.
2. **Gateway:** authenticates users, authorizes each service/action, validates inputs, manages upstream connections, normalizes common fields and records command outcomes. It serves the frontend as well as `/api/v1`.
3. **Integration adapters:** encapsulate upstream authentication, API versions, pagination, capabilities, resource identifiers and protocol-specific errors. Keep service-specific features rather than flattening everything into a lowest-common-denominator API.
4. **Worker:** receives/normalizes webhooks, polls where required, persists events and delivers Web Push. User-triggered actions can become durable jobs when the upstream operation is long-running.
5. **SQLite and secret store:** hold configuration, users, sessions, layouts, permissions, events and jobs. Store encrypted secret fields separately from ordinary configuration, with the master key supplied outside the database.

Frontend and backend may be separate workspace packages but ship as one deployment. Share schemas and domain types; do not share secret-bearing upstream models with browser bundles.

### The gateway changes direct-connection semantics

Helmarr advertises direct device-to-service communication. Hubblarr's default is phone-to-user-owned-gateway-to-service. It adds an always-on component and centralizes credential risk, but avoids CORS, mixed-content and raw-socket limits and enables reliable server-side work while the PWA is closed.

Use one stable HTTPS hostname for the PWA, ideally resolving locally at home and remotely through a VPN or reverse proxy. Cookies, Web Push subscriptions and installation identity are origin-specific; switching between unrelated LAN and WAN origins is not transparent.

Each service may have ordered endpoint profiles with network-level headers and service-level overrides. Probe identity/version and health from the gateway. On a read timeout, try a compatible fallback; on an authorization failure, surface the error rather than silently bypassing a boundary. Never blindly repeat an ambiguous write against a second endpoint. Ensure endpoints refer to the same logical service and scope credentials to the configured origin; do not forward them across unapproved redirects.

A gateway does not make an unreachable LAN reachable. Place it where services are reachable, or explicitly configure VPN/tunnel routing. To wake the gateway's own powered-off host, another always-on LAN device is required. Container networking must be tested for broadcast support before advertising Wake-on-LAN.

## Treat service compatibility as an explicit contract

At connection time, detect service type, reported version, authentication status and available capabilities. Record exact tested versions and minimum supported versions in a compatibility manifest. Do not invent minimum versions from marketing pages; confirm them with upstream documentation and disposable instances during M0 and each integration phase.

Each adapter supplies a connection test, capability report, supported read operations, explicit typed mutation operations and normalized errors. Common resources include `MediaItem`, `DownloadItem`, `StreamSession`, `CalendarEvent` and `HealthIssue`. Their IDs are scoped by service instance and resource type; never assume upstream numeric IDs are globally unique.

| Integration group | Required adapter work and risk |
| --- | --- |
| Sonarr, Radarr, Lidarr | Versioned HTTP APIs; profiles/root folders, monitoring, search commands, queues, calendar and import semantics. Generate types from version-pinned specifications where available. |
| Bazarr | Subtitle wanted/search/download/history APIs; preserve language and provider match details. |
| Prowlarr | Indexer configuration/test, search/grab, health and usage statistics. Avoid exposing arbitrary upstream API forwarding. |
| Jackett, NZBHydra2 | Search feed formats and authenticated grab URLs; route selected results to an explicit compatible downloader. Validate returned URLs and XML safely. |
| Seerr, Jellyseerr, Overseerr | Detect product/version rather than assuming interchangeability. Preserve request ownership, approvals, routing and requester identity when using admin credentials. |
| qBittorrent | Web API authentication/session handling, categories/tags, priorities, per-torrent/global limits, recheck/reannounce and file upload. Test version-specific differences. |
| Transmission | RPC compatibility and session-ID challenge handling; counters, seeding and destructive remove-data distinction. |
| Deluge | Verify deployment's Web API/authentication and daemon selection; queue controls and limits. History/retry advertised by Helmarr needs an explicit feasibility check. |
| rTorrent | Verify XML-RPC/HTTP or SCGI transport exposed by the deployment. Do not mistake a ruTorrent page URL for an API endpoint. |
| SABnzbd, NZBGet | Different APIs/authentication; queue order, priorities, rate limits, history/retry and timer behavior. |
| Plex, Emby | Server authentication, sessions and metadata; Plex web sign-in, CPU/memory metrics and upstream license/version restrictions require an early spike. |
| Tautulli, Jellystat, Tracearr | Different playback/history/statistics schemas. Tautulli session termination, geolocation/globe and webhooks are distinct capabilities. |
| Tdarr | Queue, node and library progress monitoring. Do not assume editing transcode flows is part of Helmarr parity. |
| Unraid | GraphQL schema/authentication discovery, shares/disks/warnings/parity/UPS, containers and VMs. Test permissions and nullable metrics. |
| Wizarr | Invitation creation, lifecycle and secure sharing. |
| SSH/SFTP | Host keys, key/password authentication, bounded terminal sessions, file operations and host metrics; differences between server OSes. |

All 23 homepage integration labels are covered. Seerr additionally covers its advertised Jellyseerr and Overseerr variants; SFTP is part of SSH. Direct Jellyfin management is not established by that list: Jellystat and Seerr support are not proof of a separate Jellyfin integration.

### Gateway API and action semantics

Use authenticated resource routes such as `/api/v1/services/:id/health`, `/media`, `/queue` and `/calendar`, plus explicit action routes and service-specific resources. Add aggregate dashboard/calendar endpoints, an SSE events endpoint, an authenticated terminal WebSocket and narrow webhook endpoints. Publish a versioned OpenAPI description for Hubblarr itself.

Validate each action against user permissions and adapter capabilities. Return an operation ID for asynchronous commands and distinguish `accepted`, `running`, `succeeded`, `failed` and `unknown`. Upstream acceptance is not completed work. Client retry keys deduplicate submissions in Hubblarr; they cannot guarantee exactly-once delivery to an upstream without equivalent support.

On timeout after a mutation, reconcile with upstream state when possible; otherwise show an unknown outcome and require inspection before retry. Batch operations report per-item results. Deleting metadata, deleting downloaded files and blocklisting a release must be separate, clearly named choices.

### Persist configuration and evidence, not a second media library

| Data | Intended persistence |
| --- | --- |
| Users, sessions, grants | Owner/operator/viewer/requester roles, per-service restrictions, revocation and recovery. |
| Networks and service instances | Type, endpoints, base paths, version/capability report, secret references and header inheritance. |
| Preferences and layouts | Accent/theme, tabs, pages, card ordering, display options and timezone. |
| Events and notification settings | Deduplicated service event, recipients, read state, delivery attempts and per-device push subscriptions. |
| Jobs and operation records | Action, actor, target, retry key, lifecycle, reconciled outcome and bounded retry metadata. |
| Audit records | Actor, time, action, resource and result; exclude credentials, terminal content and file contents by default. |
| Service snapshots | Bounded cache with collection timestamp and schema version; upstream remains authoritative. |

Default event/audit retention to 30 days, configurable by the owner; disclose what is retained. Back up SQLite using a consistent backup mechanism, with encrypted secret material and a separately protected master key. Test restore and migrations before shipping. Losing the master key means re-entering upstream credentials, not recovering them from a browser cache.

## Design for iPhone suspension, small screens and imperfect networks

- Start with Home, Library, Discover, Activity and Services navigation; calendar and service-specific tabs remain directly reachable. Allow the customization advertised by Helmarr, including dashboard pages, card order, accent color and navigation order.
- Support portrait layouts from 320 CSS pixels upward, safe areas, large text, VoiceOver, reduced motion and at least 44-by-44 CSS-pixel primary touch targets. Drag interactions need accessible move controls; gestures must not be the only way to navigate.
- Use paginated/virtualized libraries and history. Separate loading, empty, partial outage, permission denied, unsupported-version and stale states. A failed service must not block healthy cards.
- Use server-side polling shared across clients and SSE to deliver changes. Proposed active refresh targets: downloads/streams 3–5 seconds, health 30–60 seconds, libraries on navigation or mutation. Tune against service limits; these are targets, not measured results.
- Stop unnecessary foreground subscriptions when hidden. Revalidate authentication, permissions and data after resume; do not imply a terminal or transfer stayed alive while iOS suspended the app.
- Store instants in UTC; use IANA timezones for rendering and quiet hours. Start this user's preferences at Europe/Berlin. Preserve date-only releases as date-only values and test daylight-saving transitions.
- Cache versioned static assets, not arbitrary authenticated API responses. Optional offline snapshots must be user-scoped, time-limited, visibly stale and clearable on logout/account change. They cannot be remotely erased from an offline lost device; describe that risk before opt-in.
- Disable offline mutations. A queue button must never appear to have paused a server while disconnected. Preserve a harmless draft, not a pending destructive command.
- Show an update-ready prompt rather than reloading during a command, upload or terminal session. Support rolling frontend/backend compatibility during service-worker updates.

## Push notifications are delivered by the backend

After explicit opt-in, register service webhooks for Sonarr, Radarr, Lidarr, Seerr-family services and Tautulli where the tested API supports it. Show configuration changes before applying them. Reconcile only Hubblarr-owned webhook entries; never replace another tool's connection configuration.

Webhook endpoints authenticate the source using signatures where supported, otherwise a per-service secret and appropriate network controls. Bound request sizes, redact secrets, deduplicate events and handle out-of-order delivery. Persist an inbox event and a notification-outbox record transactionally before dispatch.

The worker sends standards-based Web Push using VAPID. Maintain subscriptions per user/device, remove expired subscriptions, bound retries and expose delivery diagnostics without equating push-service acceptance with display on the phone. Default lock-screen text to privacy-preserving summaries; detailed titles are opt-in. Badge counts derive from the authenticated user's unread actionable events.

Webhooks need a service-to-gateway route, not necessarily a public inbound endpoint. The gateway needs outbound access to the relevant push service. A phone receiving a push still needs VPN/remote access to open a private Hubblarr page. Reverse-proxy login pages can interrupt API calls and WebSockets; test the actual access setup.

**Implemented MVP:** service webhooks and the background service monitor are fanned out to every user granted access to that service. The monitor pings enabled services for access failures and recoveries, and snapshots Sonarr/Radarr libraries for media additions, removals, upgrades and file changes. Each recipient gets a durable in-app row unless their category's in-app preference is off, and Web Push is attempted unless its push preference is off. The inbox supports unread/read/all-read with a 300-row per-user retention limit, category preferences are global per user, and device subscriptions are stored per endpoint. Webhook URLs and event selection remain a manual Sonarr/Radarr setup step. The MVP deduplicates overlapping library changes reported by both webhooks and the background monitor within a short window while keeping distinct same-source events, including push-only recipients. It does not yet deduplicate arbitrary webhook retries, persist a notification outbox before delivery, retry failed pushes, offer per-service/event preferences, hide media titles from lock-screen text, or configure upstream webhooks automatically.

## Treat administrative access as a high-risk feature

- Allow open member signup with a per-IP rate limit. Keep an operator token for `/admin` analytics and account administration; owner-only service configuration remains separate. Use secure session cookies, password hashing, session expiry/revocation and an owner recovery procedure; consider passkeys after the foundation is stable.
- Enforce authorization on every HTTP route, SSE subscription, WebSocket and job execution. Never rely on hidden UI buttons. Recheck grants when queued jobs run, and prevent requesters from inheriting the upstream administrator API key's permissions.
- Protect cookie-authenticated mutations with CSRF defenses and Origin checks; require appropriate reauthentication for credential changes, SSH access and high-impact server operations. Enforce WSS Origin/session validation and idle/session limits.
- Encrypt API keys, proxy headers, SSH keys and push credentials at rest with authenticated encryption. Supply the master key via a mounted secret; support rotation. Mask secrets in UI and logs; service credentials do not belong in localStorage, IndexedDB, URLs or client bundles.
- Avoid an open proxy: only owners can configure endpoints; restrict protocols and ports, validate DNS/IP destinations and redirects, and block cloud metadata/control-plane targets. Private LAN destinations are intentional, explicitly scoped exceptions, not blanket SSRF exemptions. Apply equivalent controls to artwork URLs, release URLs and SFTP downloads.
- Isolate cookies and authorization per upstream origin. Network headers inherit only within the configured network; service overrides win. Prevent overriding transport headers such as Host or Content-Length. Cloudflare/Pangolin credentials are not substitutes for service credentials.
- Pin or verify SSH host fingerprints; changed keys require explicit review. Use least-privileged accounts and fixed read-only metric commands. Interactive shell access is administrator-grade access, not a safe subset of commands. Terminal output can itself contain secrets; do not record it by default.
- Bound file sizes, stream SFTP transfers with backpressure, validate paths, disable XML external entities, cap archive/XML processing, and sanitize metadata shown in the UI. Confirm before overwriting/deleting files and distinguish symlinks from directories.
- Run the container unprivileged, do not mount the Docker socket, and do not require host networking except a documented, optional Wake-on-LAN solution. Prefer Unraid's supported API to privileged host access.
- Enforce CSP and TLS; keep dependency/security updates routine. Telemetry is off by default. Explain the gateway's access to credentials and browsing/activity data in a short privacy document.

## Deliver six gated milestones without dropping the long tail

Effort ranges below are rough engineering estimates, not measured throughput or commitments. They assume one experienced full-stack engineer, access to test deployments and a lean UI. The six ranges sum to **26–40 engineer-weeks**, excluding the delivered native iOS client, major upstream incompatibilities, external review delays and ongoing maintenance. Re-estimate after M0; calendar duration depends on staffing and device access.

| Milestone | Scope and dependencies | Exit gate | Estimate |
| --- | --- | --- | --- |
| M0: feasibility and parity baseline | First-hand Helmarr inventory; real iPhone install/push/suspension spike; gateway, Plex sign-in, SSH, Unraid and legacy-client protocol spikes; version matrix. | Widget/Siri exceptions already accepted; high-risk API paths demonstrated; remaining adaptations reviewed; backlog revised from evidence. | 2–3 weeks |
| M1: usable media MVP | Authentication/grants/secrets, connections, dashboard shell, Sonarr/Radarr libraries/calendar/search, qBittorrent/SABnzbd core queues, basic Web Push and offline shell. | Add/connect, browse, search/grab, track completion and receive an alert on an installed iPhone PWA; security checks pass. | 4–6 weeks |
| M2: media workflow parity | Complete Sonarr/Radarr/qBittorrent/SABnzbd advanced actions; Lidarr, Bazarr, Prowlarr, Seerr/Jellyseerr/Overseerr, Jackett, NZBHydra2; household request permissions. | M2 stories and these services' portions of cross-client stories pass against pinned versions, including ambiguous writes and per-item failures. | 6–9 weeks |
| M3: remaining downloads and observability | NZBGet, Transmission, Deluge, rTorrent; Plex, Emby, Tautulli, Jellystat, Tracearr and Tdarr. | Monitoring, downloader controls, stream history/control and applicable webhook stories pass; unavailable capabilities are explicit. | 6–9 weeks |
| M4: server administration and remaining experience | Unraid, SSH/SFTP/Wake-on-LAN, Wizarr; full dashboard customization/stats, service navigation and permission sharing. | Administrative actions work safely on real targets; all remaining supported stories pass; accepted native exceptions remain clearly labeled. | 5–8 weeks |
| M5: parity audit and release readiness | Full device/network/accessibility matrix, backup/restore, migrations, load tests, security review, deployment/recovery docs and beta usage. | Every story has evidence or an approved exception; no unreviewed high-risk auth/credential issue; upgrade and rollback rehearsed. | 3–5 weeks |

The story document assigns each item a target completion milestone. M1 may implement the useful subset of an M2/M4 story, but only its full acceptance criteria close that story. M0 resolves feasibility rather than silently deleting expensive requirements.

### Verification must exercise the actual trust boundaries

- **Adapter contracts:** sanitized fixtures and live disposable instances for each declared version; verify real returned values, pagination, units, capabilities and errors. Record source versions for fixtures.
- **State changes:** test a public action through Hubblarr and independently observe the upstream state. Include partial batches, duplicate submissions, permission revocation and timeouts after upstream acceptance.
- **Security:** cross-user reads/writes, guessed service IDs, CSRF, expired sessions, webhook forgery/replay, SSRF/redirect/DNS cases, secret leakage, host-key mismatch and WebSocket authorization. Include requester attempts against admin-backed integrations.
- **Real iPhone:** Safari and installed PWA on the declared minimum and current tested iOS versions; Add to Home Screen, notification permission/denial, locked phone delivery, notification deep links, badges, suspension/resume and service-worker updates. Playwright WebKit is useful but does not establish iPhone Web Push or installation behavior.
- **Network:** LAN, cellular, VPN, reverse proxy, split DNS, upstream outage, gateway outage, auth challenge and network transition during a write. Verify no blind action replay.
- **UX:** large library/history fixtures, VoiceOver, large text, narrow screens, keyboard, safe areas, loading/empty/stale states and Europe/Berlin daylight-saving boundaries. Screenshot affected states and record interaction flows.
- **Operations:** restore onto a clean instance, recover/re-enter secrets when the key is absent, rotate keys, upgrade from a prior schema, restart during a job and reconcile unfinished work.
- **Proposed performance gates:** usable cached shell within 2 seconds and first useful dashboard within 3 seconds on the agreed reference iPhone/network fixture; local non-upstream gateway reads p95 below 300 ms. Pin the device, library size, network profile and sample size in M0 before treating these as release gates.

## Risks, defaults and scope boundaries

| Risk or unresolved choice | Default recommendation | Earliest signal / resolution |
| --- | --- | --- |
| Native widgets and Siri parity | A native SwiftUI client now covers the core screens; widgets and Siri remain exceptions for the free-signed build. | IOS-01 and IOS-02 record the exceptions. Revisit widgets/Siri if distribution moves to a paid or App Store build. Manual Shortcuts recipes do not block release. |
| User wants no always-on backend | Keep the user-owned gateway. | M0 deployment review. Browser-only would lose SSH/WoL, reliable server work and broad connectivity. |
| Public descriptions omit features or overstate compatibility | Treat this as a documented-parity plan, not a verified clone specification. | First-hand Helmarr walk-through and versioned upstream spikes. |
| Plex resource metrics, Emby depth or Deluge history differ by deployment | Capability-gate unavailable actions, record a parity gap, and investigate rather than inventing values. | M0/M3 adapter proof against actual servers. |
| LAN hostname/TLS or proxy authentication breaks installed mode | Stable origin with split DNS/VPN or a supported HTTPS proxy. | M0 physical-device connectivity tests. |
| No target iPhone available for development | Build browser coverage, but do not close iPhone acceptance gates. | M0; obtain access to a real device before claiming PWA parity. |
| Estimate understates the integration long tail | Re-estimate after protocol spikes and keep every service in the backlog. | M0 evidence and first adapter throughput. |

Out of scope for the PWA baseline: media playback/transcoding on the phone, replacing the upstream services, automated copyright acquisition policies, complete upstream admin consoles beyond Helmarr's advertised capabilities, App Store distribution, paid subscriptions, native extensions and a hosted multi-tenant SaaS. Direct Jellyfin management is an optional future extension, not an inferred Helmarr feature.

## Sources and evidence limits

Fetched public sources on 30 November 2026; no installed Helmarr app or upstream server was exercised for this plan.

- [Helmarr homepage](https://helmarr.com/) and the per-service source links in the story document: integration list and advertised workflows.
- [Helmarr App Store listing](https://apps.apple.com/us/app/helmarr/id1638624921), retrieved through [Apple's lookup API](https://itunes.apple.com/lookup?id=1638624921&country=us): v2.5.1 description/release notes, customization, dashboard pages, add-media, Siri/Shortcuts and Plex sign-in. Version metadata is a snapshot, not a support guarantee.
- [Helmarr integration guide](https://helmarr.com/blog/helmarr-supported-services): additional Plex/Emby stream visibility; generic descriptions of an upstream product are not automatically Helmarr features.
- [Pangolin guide](https://helmarr.com/blog/pangolin-access-tokens-helmarr) and [Cloudflare guide](https://helmarr.com/blog/cloudflare-zero-trust-tunnel-service-tokens-helmarr): network/service header inheritance and separate proxy/upstream authentication.
- [Helmarr privacy policy](https://helmarr.com/privacy.html): local credentials/direct-connection claims. It does not disclose enough to reproduce Helmarr's notification delivery architecture, so none is assumed here.
- [WebKit: Web Push for iOS/iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/): Home Screen installation, iOS 16.4+, user gesture permission, badges and OS delivery.
- [MDN: offline/background operation](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation), [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS), [mixed content](https://developer.mozilla.org/en-US/docs/Web/Security/Mixed_content), and [WebSocket](https://developer.mozilla.org/en-US/docs/Web/API/WebSocket): browser constraints and lifecycle. Do not infer Safari support from generic API examples.
- Upstream discovery entry points: [Sonarr API](https://sonarr.tv/docs/api/), [Radarr API](https://radarr.video/docs/api/), [Unraid API](https://docs.unraid.net/API/). Fetch/pin actual API schemas and verify endpoint semantics during implementation. The older `api.radarr.video` URL returned HTTP 404; the current Radarr documentation URL was reachable.

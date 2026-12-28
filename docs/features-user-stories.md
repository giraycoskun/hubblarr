# Hubblarr feature user stories

Hubblarr should let an iPhone user manage the same self-hosted workflows Helmarr publicly advertises, with explicit exceptions for native iOS capabilities. This backlog covers all 23 homepage integrations, the additional advertised Seerr-family variants, and the PWA/security work needed to deliver them safely.

Status: MVP subset and a native SwiftUI client implemented and tested; the remaining stories below are the backlog. Research baseline: 30 November 2026. Architecture, milestones and verification strategy: [Technical plan](technical-plan.md).

**Implementation note (1 December 2026):** The first release covers the M1 media workflow for Sonarr, Radarr, qBittorrent and SABnzbd plus Seerr request actions plus read-only Bazarr, Prowlarr and Jellyfin showcase adapters with custom health/request/subtitle/indexer/session metrics, plus read-only Beszel system/container monitoring, read-only Uptime Kuma status-page monitoring, shared auth, grants, dashboard, calendar and PWA work. Notification delivery now includes a durable in-app inbox, unread badge, mark read/all-read, deep links, category-level in-app/push preferences, a service test-event button and manual Sonarr/Radarr webhook ingestion; real locked-iPhone push delivery, per-service/event preferences, quiet hours, deduplication/retry and automatic webhook setup remain open under NTF-01–04. Stories for the other integrations, SSH, Unraid and the later experience milestones remain open. The checklist at the end is deliberately not marked complete; see `README.md` for the tested surface and known limits.

## Read the evidence labels before treating this as full parity

- **H:** capability explicitly advertised on a Helmarr service page, homepage, App Store listing or linked guide. This is source evidence, not a hands-on verification.
- **P:** proposed Hubblarr requirement needed for a safe/useful PWA, or a deliberate addition. Do not attribute it to Helmarr.
- **A:** adapted experience; a workflow is retained but its native implementation cannot be replicated by the PWA.
- **V:** detail needs first-hand/API validation; it stays in scope as an unresolved parity requirement, not a completed feature.

Milestones M0–M5 are defined in the technical plan. Each row has a stable story ID, a user outcome and observable acceptance criteria. A milestone is a completion target, not permission to omit later stories. IDs are suitable for later issue creation; no issues have been created.

Personas: **owner** configures the deployment and credentials; **operator** manages assigned services; **viewer** reads assigned data; **requester** discovers and requests permitted media. These roles are a Hubblarr proposal; Helmarr publicly mentions sharing with access levels but not this exact role model.

### Acceptance rules apply to every story

1. Actions work in an installed iPhone PWA on the declared tested OS versions and only for authorized users. Hiding a button is not authorization.
2. Loading, empty, stale, unreachable, permission-denied and unsupported-capability states are distinguishable. Unavailable metrics never appear as zero.
3. A mutation shows its actual outcome or an explicit unknown state. No blind replay after a timeout or network switch; batches show success/failure per item.
4. Destructive actions name the target and consequence. Deleting an entry and deleting its files are separate choices, with no file deletion selected by default.
5. Large lists paginate or virtualize; controls work with VoiceOver, large text and touch. Drag/swipe affordances have a non-gesture alternative.
6. Tests verify upstream effects or independently derived displayed values, not only that a mock was called. Each closed story links test evidence and the exact upstream/iOS versions used.

## Install, connect and share the stack

Sources: [Homepage](https://helmarr.com/), [Seerr sharing FAQ](https://helmarr.com/seerr/), [Pangolin headers](https://helmarr.com/blog/pangolin-access-tokens-helmarr), [Cloudflare headers](https://helmarr.com/blog/cloudflare-zero-trust-tunnel-service-tokens-helmarr).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| CON-01 | As an iPhone user, I want to install Hubblarr on my Home Screen so I can open it like an app. | Guided Add to Home Screen flow; correct icon/name and standalone launch; safe areas respected; ordinary Safari remains usable; notification requirements explained. | P · M1 |
| CON-02 | As an owner, I want to add a service with its address and credentials so I can manage my existing stack. | Supported type, name, base path and auth fields; connection test distinguishes DNS/TLS/auth/version errors; secrets are masked and never returned after save; editing/removal works. | H+P · M1 |
| CON-03 | As an owner, I want multiple named service instances and network profiles so I can distinguish my servers. | Duplicate service types are allowed; every screen/action identifies its instance; service/resource IDs cannot collide; profiles can be edited without losing credentials. | H+P+V · M1 |
| CON-04 | As a mobile user, I want to use my stack at home and away without rebuilding the configuration. | Stable HTTPS app origin; LAN/cellular/VPN/proxy paths tested; gateway tries configured upstream fallbacks for safe reads; active endpoint visible; ambiguous writes are not replayed. Explain that this is gateway reachability, not iPhone SSID switching. | H+A · M1 |
| CON-05 | As an owner, I want network and per-service custom headers so protected endpoints remain accessible. | Network headers inherit; service overrides take precedence; gateway and service auth both apply; credentials stay scoped to approved origins; missing/expired proxy tokens yield actionable errors. | H · M1 |
| CON-06 | As an owner, I want to share selected services with household members without sharing administrator credentials. | Invite/revoke access; server-enforced per-service roles; requester cannot inspect secrets, approve others' requests or use admin actions; revocation applies to API, live streams and queued actions. | H+P · M2 |
| CON-07 | As an owner, I want to manage sign-ins and recovery so losing a phone does not expose my stack permanently. | Open member signup with per-IP rate limiting; token-protected `/admin` for creating owners and administering accounts; authenticated sessions; list/revoke sessions; rate-limited sign-in; documented recovery; logout clears local user data and reauthentication protects sensitive settings. | P · M1 |

## Make daily checks available from one dashboard

Sources: [Homepage](https://helmarr.com/), [App Store description/release notes](https://apps.apple.com/us/app/helmarr/id1638624921).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| HOME-01 | As an operator, I want one overview of my stack so I can spot pending work and failures. | Cards for service health, library completeness, downloads, requests, upcoming media and streams; independent loading/error state and refresh timestamp; selecting a card opens the relevant resource. | H · M3 |
| HOME-02 | As a user, I want to arrange dashboard cards and pages so important information is easiest to reach. | Add/remove/reorder cards; multiple swipeable pages with accessible page/move controls; layout persists per user across sessions; deleting a service leaves no broken card. | H · M4 |
| HOME-03 | As a user, I want customizable appearance and navigation so the app fits how I use it. | Accent/theme options, reorderable navigation, service switcher and service-specific tabs; saved preferences; clear route back Home; browser back and deep links behave consistently. | H+A · M4 |
| HOME-04 | As an operator, I want collection totals, breakdowns and growth so I can understand library changes. | Defined aggregation rules and service scope; totals reconcile to source data; growth states its observation period and never invents historical data; stats cards available in-app. | H+A+V · M4 |
| HOME-05 | As an operator, I want to add media quickly so I do not navigate through several services first. | Search/select target Sonarr, Radarr or Lidarr instance; choose required profile/root folder/monitoring options; detect existing items; show real add outcome and optionally start a search. | H · M2 |

## Manage TV, movies and music

Sources: [Sonarr](https://helmarr.com/sonarr/), [Radarr](https://helmarr.com/radarr/), [Lidarr](https://helmarr.com/lidarr/), [App Store release notes](https://apps.apple.com/us/app/helmarr/id1638624921).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| LIB-01 | As an operator, I want to browse and filter TV, movie and music libraries so I can locate an item quickly. | Sonarr series/seasons/episodes, Radarr movies and Lidarr artists/albums; search/filter/sort, A–Z navigation and item details; preserve list position when returning from details. | H · M2 |
| LIB-02 | As an operator, I want to change monitoring so automation follows my preferences. | Series/season/episode and movie/artist/album scopes follow each upstream's supported semantics; current monitored state is clear; changes persist upstream and refresh the UI. | H · M2 |
| LIB-03 | As an operator, I want a combined release calendar so I know what is coming and what recently arrived. | Upcoming/recent Sonarr episodes and Radarr releases; source/type filters; date selection and item navigation; distinguish air/release/import dates and date-only values; correct Europe/Berlin DST behavior. | H+P · M1 |
| LIB-04 | As an operator, I want automatic and interactive searches so I can obtain missing items or choose a particular release. | Sonarr episode/season/series searches; Radarr movie and Lidarr album searches; release filters/details/rejection reasons where provided; manual grab; confirmation for Search All Missing and honest command status. | H · M2 |
| LIB-05 | As an operator, I want to inspect and remove stuck media-manager queue items so imports can recover. | Progress, quality, warnings and related item; remove with distinct downloader-removal and blocklist options where supported; results reconcile with upstream queue state. | H · M2 |
| LIB-06 | As an operator, I want to refresh or rescan Sonarr series so library metadata matches the files on disk. | Separate refresh/rescan intent where supported; command progress/outcome; repeated taps do not submit duplicate work; updated episode/file state appears after completion. | H · M2 |
| LIB-07 | As an operator, I want to batch-delete Radarr movies so I can clean up the collection safely. | Explicit selection/count; separate optional file removal; consequence confirmation; per-movie outcome; partial failures retain failed selections. | H · M2 |
| LIB-08 | As an operator, I want to manually import Radarr downloads so ambiguous matches do not remain stuck. | Inspect candidates, select movie/file/quality and supported import options; show rejection reasons; confirm before import; verify final library state without claiming that acceptance equals completion. | H · M2 |
| LIB-09 | As an operator, I want a wanted-music view so I can find and search missing albums. | Lidarr wanted list and artist/album context; monitoring state, queue link and individual/all-missing searches; bulk operation scope shown before submission. | H · M2 |

## Fix missing subtitles and search indexers

Sources: [Bazarr](https://helmarr.com/bazarr/), [Prowlarr](https://helmarr.com/prowlarr/), [Jackett](https://helmarr.com/jackett/), [NZBHydra2](https://helmarr.com/nzbhydra2/).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| SUB-01 | As an operator, I want to see and retrieve missing subtitles so media is ready to watch. | Missing movie/episode subtitles by configured language; provider search with match details; explicit download; updated missing state and recent subtitle history. | H · M2 |
| IDX-01 | As an operator, I want to search Prowlarr, Jackett and NZBHydra2 so I can find releases across configured indexers. | Service/indexer/category filters where supported; results identify source, size and relevant metadata; partial indexer failures visible; paginated results; no direct disclosure of credential-bearing grab URLs. | H · M2 |
| IDX-02 | As an operator, I want to grab a selected release into the appropriate downloader so search leads to a trackable download. | Explicit compatible destination/category; torrent vs NZB validation; safe server-side retrieval; error/duplicate handling; link to resulting queue item when correlation is available. | H+P · M2 |
| IDX-03 | As an operator, I want to add, edit and test Prowlarr indexers so broken search sources can be repaired. | Supported provider fields and validation; save/test results; enabled state and health/errors; failed test never appears healthy. | H · M2 |
| IDX-04 | As an operator, I want Prowlarr usage and performance statistics so I can identify unreliable indexers. | Defined date range, source units and per-indexer statistics; health warnings on dashboard; missing statistics are labeled rather than fabricated. | H · M2 |

## Discover media and manage requests

Sources: [Seerr/Jellyseerr/Overseerr](https://helmarr.com/seerr/), [App Store](https://apps.apple.com/us/app/helmarr/id1638624921).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| REQ-01 | As a requester, I want to discover movies and shows so I can find something worth requesting. | Trending/popular/upcoming sections, search and details; genre/network/studio filters where applicable; existing library/request status shown; supported behavior tested for all three Seerr-family variants. | H · M2 |
| REQ-02 | As a requester, I want to request permitted titles or seasons so my administrator can add them. | Select supported scope/options; enforce quotas/permissions and ownership; prevent duplicate requests; pending/approved/available/declined status tracks upstream; never silently attribute every request to the admin. | H+P · M2 |
| REQ-03 | As an operator, I want to approve, decline or delete requests so I can manage household demand from my phone. | Filter pending requests; show requester and requested scope; confirm destructive choices; enforce approval role; changes reflect upstream and remain correct when another admin acts first. | H · M2 |
| REQ-04 | As a user, I want a pending-request card and quick-add entry so common request actions are nearby. | Authorized pending counts, recent items and request entry point; dashboard updates after an action; requester sees only permitted data. Native widget equivalent tracked separately. | H+A · M2 |

## Control torrents and Usenet downloads

Sources: [qBittorrent](https://helmarr.com/qbittorrent/), [Transmission](https://helmarr.com/transmission/), [Deluge](https://helmarr.com/deluge/), [rTorrent](https://helmarr.com/rtorrent/), [SABnzbd](https://helmarr.com/sabnzbd/), [NZBGet](https://helmarr.com/nzbget/), [App Store](https://apps.apple.com/us/app/helmarr/id1638624921).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| DL-01 | As an operator, I want a unified download overview so I can see progress without opening each client. | All six clients: item state/progress and available speed/ETA/size metrics; source instance, filters and detail views; client-specific missing metrics remain unavailable; aggregate values avoid double-counting media-manager queue entries. | H+P · M3 |
| DL-02 | As an operator, I want to pause, resume and remove downloads so I can recover a stalled queue. | Supported controls for all six clients; selected and global scope are explicit; torrent removal vs data deletion distinguished; per-item errors visible and reconciled. | H · M3 |
| DL-03 | As an operator, I want to add torrent files or links from my phone so I can start a download directly. | iPhone file picker and magnet/URL input; destination/category and supported options; content/size validation; upload failures recover safely; no forced assumption of iOS inbound Share Extension support. | H+P+V · M2 |
| DL-04 | As an operator, I want qBittorrent priorities, categories, tags and limits so I can organize torrents and bandwidth. | Adjust priority, categories/tags, global/per-torrent limits; distinguish paused/downloading/seeding; persist changes upstream and show invalid-option errors. | H · M2 |
| DL-05 | As an operator, I want to recheck or reannounce qBittorrent torrents so I can troubleshoot them. | Explicit selected target and operation; command accepted/running/result distinguished; no unsafe repeated request after timeout. | H · M2 |
| DL-06 | As an operator, I want Transmission session and seeding statistics so I can check its overall activity. | Download/upload rates, active/seeding/remaining counts and session statistics; correct units and freshness; session authentication recovery is transparent without replaying unsafe writes. | H · M3 |
| DL-07 | As an operator, I want Deluge sorting, priorities, speed limits and history actions so I can manage its queue. | Sort/filter; per-torrent priority and global speed limits; history/retry behavior verified against actual supported API. If history is not exposed, record the gap and agree an alternative before closing this story. | H+V · M3 |
| DL-08 | As an operator, I want rTorrent speed and status information so I can manage a seedbox with the other clients. | Supported endpoint configuration verified; live download/upload/status display and queue controls; reverse-proxy authentication works without treating an HTML UI as an API. | H · M3 |
| DL-09 | As an operator, I want to reorder Usenet queues and change priorities, categories and speed limits so urgent downloads finish first. | SABnzbd/NZBGet supported operations; order persists upstream; accessible non-drag reorder; limit units and unlimited state clear; unsupported per-client options hidden with capability explanation. | H · M3 |
| DL-10 | As an operator, I want to pause SABnzbd for a duration and refresh RSS so I can control bandwidth and incoming jobs. | Pause/resume deadline remains correct with PWA closed; timer uses upstream or durable server job; explicit cancel/resume; RSS refresh reports the real outcome. | H · M2 |
| DL-11 | As an operator, I want Usenet history, retry and cleanup so I can investigate failures and recover downloads. | SABnzbd history/progress and cleanup; NZBGet finished/failed history, retry and delete; queue-size/speed/free-disk metrics; distinguish deleting history from files; unsupported retry actions not invented. | H · M3 |

## Monitor media servers, streams and transcoding

Sources: [Plex](https://helmarr.com/plex/), [Emby](https://helmarr.com/emby/), [Tautulli](https://helmarr.com/tautulli/), [Jellystat](https://helmarr.com/jellystat/), [Tracearr](https://helmarr.com/tracearr/), [Tdarr](https://helmarr.com/tdarr/), [Integration guide](https://helmarr.com/blog/helmarr-supported-services), [App Store](https://apps.apple.com/us/app/helmarr/id1638624921).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| OBS-01 | As an operator, I want to connect Plex through web sign-in and monitor server resources so I can see what is happening. | Safe sign-in flow and server selection; server info/status, now-playing visibility and CPU/memory charts where available; correct units/window; identify missing API/license permissions. No media playback required. | H+V · M3 |
| OBS-02 | As an operator, I want Emby server and stream visibility so I can check an Emby-based stack. | Connection, server status and active stream detail demonstrated on a declared version; unavailable metrics labeled; exact extra actions investigated rather than inferred from “full integration” marketing. | H+V · M3 |
| OBS-03 | As an operator, I want Tautulli live sessions so I can see who is watching and whether transcoding is costly. | Users/media/clients, active and transcode counts, session details, LAN/WAN bandwidth and current freshness; dashboard and dedicated views agree. | H · M3 |
| OBS-04 | As an operator, I want to terminate a Tautulli session with an optional message so I can resolve an operational problem. | Select exact session; optional viewer message; permission and confirmation; observe termination or explicit failure; already-ended session handled accurately. | H · M3 |
| OBS-05 | As an operator, I want Tautulli history, last-watched items, statistics and a stream globe so I can understand usage. | Filtered/paginated history, sourced statistics, recent-activity cards and globe plotted only from available location data; no fake location for private/unknown addresses; accessible list alternative. | H · M3 |
| OBS-06 | As an operator, I want Jellystat current/recent playback, history and library statistics so I can monitor Jellyfin usage. | Views reconcile with Jellystat data, filters and ranges; version-specific support declared; clearly identify Jellystat as source rather than claiming direct Jellyfin administration. | H · M3 |
| OBS-07 | As an operator, I want Tracearr streaming activity and statistics so I can inspect its monitoring data. | Active/recent stream information and source-provided statistics with time range/freshness; permission-respecting data. Account-sharing rule editing is not inferred from what Tracearr itself can do. | H · M3 |
| OBS-08 | As an operator, I want Tdarr queue, node and library progress so I can check overnight processing. | Working/waiting state, node activity, library progress and errors where exposed; partial/offline nodes visible; no assumption that monitoring includes flow editing or transcode control. | H · M3 |

## Administer servers and invite users

Sources: [Unraid](https://helmarr.com/unraid/), [SSH/SFTP](https://helmarr.com/ssh/), [Wizarr](https://helmarr.com/wizarr/), [App Store](https://apps.apple.com/us/app/helmarr/id1638624921).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| OPS-01 | As an operator, I want Unraid vitals and storage status so I can spot resource or disk problems. | CPU/RAM/disk, shares, disks, parity, warnings/notifications and UPS state where available; no-UPS/unsupported distinct from healthy; dashboard cards link to details. | H · M4 |
| OPS-02 | As an operator, I want to start and stop Unraid containers and VMs so I can recover services remotely. | Unified compute list with distinct types; current state and confirmation; permission checks; async result reconciles; warn when stopping a resource could cut Hubblarr access. | H · M4 |
| OPS-03 | As an owner, I want an SSH terminal on my iPhone so I can administer a server directly. | Password/key authentication, host fingerprint verification and changed-key rejection; usable iPhone keyboard with terminal modifier controls; resize; WSS auth; idle timeout; honest reconnect after suspension. | H+A · M4 |
| OPS-04 | As an owner, I want server vitals alongside SSH so I can understand the effect of my commands. | CPU/RAM/network with units/timestamps; least-privilege read-only collection; unsupported OS reported; processes and containers can be managed through the shell without inventing separate native dashboards. | H · M4 |
| OPS-05 | As an owner, I want SFTP file access so I can maintain remote files from the same app. | Browse directories and metadata; transfer to/from iPhone Files; proposed create/rename/delete/edit operations confirmed against Helmarr in M0; safe overwrite/delete prompts, symlink/path handling, transfer limits and explicit interruption state. | H+P+V · M4 |
| OPS-06 | As an owner, I want to wake a sleeping server so I can connect to it remotely. | Configure MAC and LAN target; reachable always-on LAN gateway sends magic packet; distinguish packet sent from server online; explain firmware/network requirements and inability to wake the gateway's own host without another sender. | H+A · M4 |
| OPS-07 | As an operator, I want to create and manage Wizarr invitations so I can onboard friends immediately. | Create with supported expiry/usage/server options; list/status and supported revoke/delete actions; native outbound share sheet or copy-link fallback; links treated as bearer secrets. | H · M4 |

## Receive alerts even when the PWA is closed

Sources: [Sonarr](https://helmarr.com/sonarr/), [Radarr](https://helmarr.com/radarr/), [Lidarr](https://helmarr.com/lidarr/), [Seerr](https://helmarr.com/seerr/), [Tautulli](https://helmarr.com/tautulli/), [WebKit Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| NTF-01 | As an iPhone user, I want to opt into push alerts so I can notice important events without polling the app. | Installed/eligible state checked; permission only after a tap; test push reaches a real locked iPhone when permitted; denied/unavailable state has guidance; turning alerts off works. | H+A · M1 |
| NTF-02 | As an owner, I want webhook setup assistance so notification sources are configured correctly. | Explicit consent before modifying upstream; Sonarr/Radarr/Lidarr grabs/imports/health, Seerr-family new/approved requests and Tautulli playback supported by verified version; test delivery, safe reconciliation/removal and no overwriting another app's hooks. | H+P · M3 |
| NTF-03 | As a user, I want per-service/event alert preferences so notifications remain useful and private. | Select events and devices; proposed quiet hours/timezone and private lock-screen text; duplicate events collapse; revoked users stop receiving protected details; worker retries have a visible terminal failure state. | H+P · M3 |
| NTF-04 | As a user, I want an inbox, badge and deep links so I can act on missed alerts. | Durable unread/read state; supported icon badge matches user scope; tapping notification authenticates and opens correct service/resource; missing/deleted resources handled; authorization rechecked after grant changes. | P+A · M3 |

## Preserve usable behavior offline and during maintenance

These are proposed Hubblarr requirements, not claims about Helmarr.

| ID | User story | Acceptance criteria | Evidence · Target |
| --- | --- | --- | --- |
| REL-01 | As a mobile user, I want a useful offline screen so losing connectivity does not look like an empty library. | Cached shell and optional user-scoped read snapshots; clear timestamp/offline banner; no credentials cached; writes disabled; foreground reconnect revalidates; logout/account switch clears snapshots. | P · M1 |
| REL-02 | As a user, I want updates and network transitions not to repeat my commands or interrupt work unexpectedly. | Update prompt defers activation during terminal/upload/action; idempotency and unknown-outcome UI exercised; resuming refreshes session/grants/data; interrupted transfer status is explicit. | P · M5 |
| REL-03 | As an owner, I want backup, restore and upgrades so the installation is recoverable. | Consistent database backup, protected master-key procedure, clean-instance restore, schema migration and documented rollback tested; missing key clearly requires credential re-entry. | P · M5 |
| REL-04 | As an owner, I want diagnostics and an action audit so I can troubleshoot without exposing credentials. | Per-service connection/error details, job/push status, actor/resource/result audit; bounded retention and redacted export; no terminal/file content recording by default. | P · M5 |
| REL-05 | As a user with accessibility needs, I want every important task to work without precise gestures so I can manage my stack independently. | VoiceOver labels/order, focus management, large text, reduced motion, contrast and accessible reorder controls; narrow-screen/safe-area checks; test both default and error states on iPhone. | P · M5 |

## Native widgets and Siri are accepted parity exceptions

**Accepted scope decision:** Hubblarr now has a native SwiftUI client in addition to the PWA. The client is sideloaded through SideStore (with an optional LiveContainer path) as a self-signed IPA and uses the same gateway. Home/Lock Screen widgets and Siri/App Intents remain accepted exceptions for this distribution because free provisioning cannot provide a durable App Group or APNs entitlement. IOS-01 and IOS-02 retain the original parity goals for traceability. In-app cards, Web Push and supported badges remain required; manual Shortcuts recipes are optional future work.

Sources: [App Store widgets and Siri/Shortcuts](https://apps.apple.com/us/app/helmarr/id1638624921), per-service widget descriptions and [Helmarr privacy policy](https://helmarr.com/privacy.html).

| ID | User story | PWA acceptance and remaining gap | Evidence · Target |
| --- | --- | --- | --- |
| IOS-01 | As an iPhone user, I want Home Screen widgets for queues, upcoming releases, requests, stats and server vitals so I can glance without opening the app. | Accepted exception for the self-signed native build: no WidgetKit extension. The native app and PWA keep in-app cards and badges; they must not be described as OS widgets. Revisit if distribution uses a paid/App Store build with an App Group. | H+A · Exception accepted |
| IOS-02 | As an iPhone user, I want Siri/Shortcuts for library search, downloads, upcoming releases and request approval so I can automate quick tasks. | Accepted exception: no Siri/App Intents in the self-signed native build. Manual Shortcuts recipes using deep links or scoped APIs are optional future work, not a release gate. All underlying actions remain accessible in the native app and PWA. | H+A · Exception accepted |
| IOS-03 | As an owner, I want my credentials to remain under my control so the app does not send them to a vendor service. | User-owned gateway stores encrypted credentials; phone receives only its session; vendor telemetry off. Explicitly disclose difference from Helmarr's device-only Keychain/direct-connection model and backup/recovery implications. | H+A · M1 |
| IOS-04 | As an iPad or desktop user, I want a comfortable larger layout so I can use the same service connections on another screen. | Responsive PWA layouts and a universal native SwiftUI client; wider dashboard columns and multi-column library grids on iPad. No Mac Catalyst or macOS-native distribution in this release. | H+A · M4 |

## Coverage and release checklist

| Homepage integration | Story coverage |
| --- | --- |
| Sonarr | HOME-05, LIB-01–06, NTF-02 |
| Radarr | HOME-05, LIB-01–05, LIB-07–08, NTF-02 |
| Lidarr | HOME-05, LIB-01–02, LIB-04–05, LIB-09, NTF-02 |
| Prowlarr | IDX-01–04 |
| Bazarr | SUB-01 |
| Seerr, including Jellyseerr and Overseerr variants | REQ-01–04, CON-06, NTF-02 |
| Plex | OBS-01 |
| Emby | OBS-02 |
| Tautulli | OBS-03–05, NTF-02 |
| Jellystat | OBS-06 |
| Tracearr | OBS-07 |
| SABnzbd | DL-01–02, DL-09–11 |
| NZBGet | DL-01–02, DL-09, DL-11 |
| NZBHydra2 | IDX-01–02 |
| qBittorrent | DL-01–05 |
| Transmission | DL-01–02, DL-06 |
| Deluge | DL-01–02, DL-07 |
| rTorrent | DL-01–02, DL-08 |
| Jackett | IDX-01–02 |
| Tdarr | OBS-08 |
| Unraid | OPS-01–02 |
| Wizarr | OPS-07 |
| SSH, including SFTP and Wake-on-LAN | OPS-03–06 |

- [ ] M0 first-hand comparison resolves V-labeled details and identifies any undocumented Helmarr workflows.
- [ ] Every homepage integration and advertised Seerr variant has versioned, working adapter evidence.
- [ ] Every story's acceptance criteria pass or have a named, explicit exception; unsupported features are never silently called complete.
- [ ] iPhone installed-mode, locked-device push, network changes and suspension have physical-device evidence, not only browser emulation.
- [x] Native-widget and Siri limitations accepted for the self-signed native client (IOS-01 and IOS-02).
- [x] Native SwiftUI client covers the implemented dashboard, library, calendar, downloads, inbox, integration and household workflows.
- [ ] Direct-connection and credential-storage adaptations reviewed before claiming “PWA parity” (CON-04 and IOS-03).
- [ ] Security, accessibility, backup/restore, upgrade and unknown-outcome recovery gates pass.
- [ ] Release notes distinguish implemented capabilities, tested versions, limitations and remaining work.

This document is a buildable documented-parity backlog. It is not evidence that an application has been built, that APIs have been verified, or that literal native feature parity is possible in a pure PWA.

# Changelog

All notable changes to the Hubblarr gateway, PWA and documentation are recorded
here. The native iOS app is versioned and released independently; see
[`ios/CHANGELOG.md`](ios/CHANGELOG.md).

The project follows semantic versioning. Gateway/PWA releases use tags named
`vX.Y.Z`; native iOS releases use `ios-vX.Y.Z`.

## [Unreleased]

## [0.5.5] - 2027-01-02

### Added

- The landing page iOS card now leads with SideStore and lists AltStore with
  AltServer, the iloader desktop setup and the iLoader X on-device bootstrapper
  as alternatives, plus the optional LiveContainer path. The iOS install guide
  and README document each installer and its caveats.

### Changed

- Production and development dependencies are updated to clear the remaining
  audit findings: the Fastify static dependency tree, Vite 8.4.6 with
  plugin-react 6.4.0, Vitest 5.1.2, tsup 9.0.0 with esbuild 0.28.2, and a glob
  15.0.20 override. `npm audit` reports 0 vulnerabilities for production and
  development dependencies.
- The iOS release workflow builds and verifies the unsigned IPA on the
  self-hosted Apple silicon Mac runner, runs simulator tests on GitHub's macOS
  runner, supports a non-publishing dry run, and uses SideStore-first install
  notes on iOS releases.
- Pushes to `main` now notify the apps workspace of app updates.

### Fixed

- Signing out now returns to the landing page instead of keeping the
  signed-in screen visible.

## [0.5.4] - 2026-12-27

### Changed

- Beszel connections now sign in with the Beszel account email and password
  instead of an API key, across the gateway, web app and native iOS app.
  Accounts with email OTP MFA can request and enter a 6-digit code from the
  connection form; the code is single-use and never stored. The gateway
  encrypts MFA session tokens at rest, reuses them for background checks and
  renews them before expiry, so connections keep working across gateway
  restarts until the session expires or is revoked or the hub URL, email or
  password changes. Password sign-in sessions stay in memory, and the password
  is stored encrypted at rest. Existing API-key connections keep working and
  switch to password sign-in when edited; the old key is removed.

## [0.5.3] - 2026-12-24

### Added

- Movie details in the web app and native iOS app now include a View on
  Letterboxd link for titles with a TMDB or IMDb ID.

### Fixed

- Jellyfin Active streams now counts only sessions that are playing; paused
  sessions remain visible in Active sessions with a Paused status, idle
  clients without a playing item are excluded, and Active streams is shown
  first among the Jellyfin metrics.
- Grimmory books and audiobooks now show their covers in the PWA and native
  iOS app through an authenticated gateway proxy.

## [0.5.2] - 2026-12-23

### Added

- Sonarr and Radarr now have dedicated read-only integration pages in the web
  and native iOS apps, showing health issues, download queue, missing episodes
  or movies, recently added titles, root-folder storage and server version.
- Integration overviews now use status-rich sections with item status,
  progress, section totals, header details and friendly outage states, and the
  gateway keeps each service's last successful snapshot when a health check
  fails.

### Changed

- Sonarr and Radarr service tiles on the dashboard now open their integration
  pages instead of jumping to the filtered Library.
- Service setup is picker-first with persistent credential guidance, custom
  headers collapsed under optional settings and webhook controls limited to
  Sonarr and Radarr.
- Library filters are grouped into a Filters sheet with muted Unreleased
  badges, media details show media-specific stats, and Downloads has compact
  queue summaries with status filtering.

### Fixed

- Grimmory library entries now read the nested metadata, primary file and
  category fields returned by Grimmory, so real titles, authors, formats,
  genres and audiobooks appear in the Library and book details.
- Opening a push notification now marks the corresponding inbox item read and
  updates the unread count.

## [0.5.1] - 2026-12-22

### Changed

- The landing page screenshot gallery now shows the 0.5 interfaces, and the
  hero headline reads "A clear view of your media universe. And more..."

### Fixed

- The native iOS Calendar screen again shows only the TV and Movies filters
  instead of including truncated Books and Audiobooks options.

## [0.5.0] - 2026-12-22

### Added

- The Library in the PWA and native iOS app now includes books and
  audiobooks from connected Grimmory and Audiobookshelf services, with
  Books and Audiobooks views shown when those services are enabled, author
  and format metadata, author search and read-only book details.

### Fixed

- The More screen in the native iOS app now checks enabled services
  automatically and shows online, offline or checking status instead of
  falling back to Enabled after a service is added or changed.
- Relative gateway artwork URLs that include query parameters now load in
  the native iOS image cache.

## [0.4.2] - 2026-12-21

### Added

- Library pages in the web app and native iOS app now include an On disk
  filter next to Missing.
- Library titles without files now show Unreleased while their Radarr
  minimum-availability release date is still ahead, and release-date sorting
  uses that date.

### Changed

- Service lists, dashboards and service pickers in the PWA and native iOS app
  now use the landing page groups: Media, *arr, Downloads, Integrations and
  Monitoring, with matching group icons.

## [0.4.1] - 2026-12-20

### Added

- Library pages in the web app and native iOS app can now be sorted by name,
  release date, date added or runtime, in either direction. Sorting is applied
  by the gateway before pagination.

## [0.4.0] - 2026-12-20

### Added

- Audiobookshelf integration with API-token authentication and read-only
  library counts, audio-track and duration metrics, recently added items and
  server health in the web and native iOS apps.
- Grimmory integration with username/password API login and read-only library,
  book, audiobook and ebook metrics, in-progress and recently added books, and
  server health in the web and native iOS apps.
- Saving or enabling a service in the web app and native iOS app now tests
  the connection immediately, showing the result inline and keeping the form
  open when the connection fails.

### Changed

- The landing page now groups supported services into Media (Jellyfin,
  Audiobookshelf, Grimmory), *arr (Sonarr, Radarr, Bazarr, Prowlarr), Downloads,
  Integrations (Seerr) and Monitoring (Beszel, Uptime Kuma) sections with group
  headers and counts.
- Web service tiles, including landing integration cards, now display each
  service's official logo instead of a generic icon.

## [0.3.0] - 2026-12-20

### Added

- Gateway background monitors now create notifications when Sonarr/Radarr
  media is added, removed, upgraded or changes files, and when enabled
  services including Seerr become unreachable, reject credentials or recover
  access. Changing a service URL resets its monitoring baseline.
- Sonarr/Radarr webhook add, delete, download, upgrade and health-restored
  events map to readable library and health notifications with deep links.
  Overlapping library alerts from webhooks and monitoring are deduplicated per
  user, including push-only preferences, without collapsing distinct episode
  imports.
- Web and native iOS inboxes show event-specific icons and updated notification
  preference descriptions for library changes, upgrades and server access
  alerts.
- `HUBBLARR_MONITOR_INTERVAL_SECONDS` accepts bounded whole seconds so invalid
  or overflowing timer values fall back to the 60-second default.

## [0.2.4] - 2026-12-19

### Added

- Library pages in the PWA and native iOS app now include a Watched filter
  backed by connected Jellyfin servers, alongside Missing.
- Adding a Sonarr series now offers episode monitoring options such as all
  episodes, future episodes, first season only, latest season, missing/existing
  episodes, pilot and none.

## [0.2.3] - 2026-12-18

### Security

- Pin the Docker build and runtime stages to Node.js 26.15.1 to fix
  CVE-2026-143945, a memory corruption vulnerability in Node.js 26.0.0 through
  26.15.0.

## [0.2.2] - 2026-12-16

### Fixed

- Calendar entries without files now show Unreleased while their air date or
  release date is today or upcoming, and Missing only once that date has
  passed.
- Movie calendar entries now use Radarr's release date for Minimum
  Availability, including the 90-day cinema fallback, and normalize movie
  dates to date-only so a release on the current day is not treated as already
  passed at midnight UTC.

## [0.2.1] - 2026-12-16

### Changed

- Calendar movie entries show which Radarr release date they use — digital,
  physical or cinema — next to the date; digital releases remain the preferred
  date, with physical and cinema dates as fallbacks when Radarr has no digital
  date for a title yet.

## [0.2.0] - 2026-12-16

### Added

- Native SwiftUI app for iPhone and iPad, released as an unsigned IPA for
  AltStore/SideStore self-signing.
- Operator admin console at `/admin` with signup and activity analytics,
  integration-request triage, user administration and session controls.
- Public pre-release landing page with an integration request form and Hubble
  hero imagery.
- Development deployment badge in the app header (`HUBBLARR_DEPLOYMENT_ENV`).

### Changed

- Relicensed Hubblarr under `AGPL-3.0-only`; `v0.1.0` remains under
  `PolyForm Strict 1.0.0`.
- Improved responsive layouts and admin triage flows across the PWA.
- Updated documentation for the native iOS client, self-signing and releases.

### Security

- Patched the `minimatch` audit advisory.

## [0.1.0] - 2026-12-04

### Added

- Initial self-hosted gateway and installable PWA for Sonarr, Radarr,
  qBittorrent, SABnzbd, Seerr, Bazarr, Prowlarr, Jellyfin and Beszel.

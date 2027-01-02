# Changelog

All notable changes to the native Hubblarr iOS app are recorded here. The app
uses semantic versioning and publishes releases from tags named
`ios-v<major>.<minor>.<patch>`.

## [Unreleased]

## [0.5.5] - 2027-01-02

### Changed

- The About and More screens now describe the self-signed build as a SideStore
  build and point to the SideStore/LiveContainer source. The iOS install guide
  and release notes cover SideStore first, with LiveContainer, AltStore,
  iloader and iLoader X options and their caveats.
- iOS releases are built and verified on the self-hosted Apple silicon Mac
  runner with simulator tests on GitHub's macOS runner, and support a
  non-publishing dry run from the workflow.

## [0.5.4] - 2026-12-27

### Changed

- Beszel setup and editing now use the Beszel account email and password
  instead of an API key, with support for entering the 6-digit email MFA code
  when the account requires it. Existing API-key connections remain editable
  and ask for an email and password to switch to password sign-in.

## [0.5.3] - 2026-12-24

### Added

- Movie details now include a View on Letterboxd link when a TMDB or IMDb ID
  is available.

### Fixed

- Jellyfin Active streams now counts only sessions that are playing, while
  paused sessions remain visible in Active sessions with a Paused status and
  idle clients without a playing item are excluded.
- Grimmory books and audiobooks now load their covers through the
  authenticated gateway image proxy.

## [0.5.2] - 2026-12-23

### Added

- Sonarr and Radarr now have native integration overviews showing health
  issues, download queue, missing episodes or movies, recently added titles,
  root-folder storage and server version.
- Integration overviews now render status-rich sections with item status,
  progress, section totals, header details and friendly stale or outage states.
- Service setup is picker-first with persistent credential guidance, custom
  headers collapsed under optional settings and webhook controls limited to
  Sonarr and Radarr.

### Changed

- Sonarr and Radarr tiles on the Dashboard now open their native integration
  detail screens instead of switching to Library.
- Library filters are grouped into a Filters sheet with muted Unreleased
  badges, media details use media-specific stats, and Downloads shows compact
  queue summaries with status filtering.

### Fixed

- The unread notification count now appears only on the Dashboard bell button
  instead of also on the More tab.
- Opening a local notification now marks the corresponding inbox item read and
  updates the unread badge and app icon count.

## [0.5.1] - 2026-12-22

### Fixed

- The Calendar screen again shows only the TV and Movies filters instead of
  including truncated Books and Audiobooks options.

## [0.5.0] - 2026-12-22

### Added

- The Library now includes books and audiobooks from connected Grimmory and
  Audiobookshelf services, with Books and Audiobooks filters shown when those
  services are enabled, author and format metadata, and read-only details.

### Fixed

- The More screen now checks enabled services automatically and shows
  online, offline or checking status instead of falling back to Enabled
  after a service is added or changed.
- Relative gateway artwork URLs that include query parameters now load in the
  image cache.

## [0.4.2] - 2026-12-21

### Added

- The Library screen now has an On disk filter next to Missing.
- Library titles without files show Unreleased while their Radarr
  minimum-availability release date is still ahead, and release-date sorting
  uses that date.

### Changed

- Dashboard, More, Add service and member access service lists now use the
  same Media, *arr, Downloads, Integrations and Monitoring groups as the
  landing page, with matching group icons.

## [0.4.1] - 2026-12-20

### Added

- The Library screen can now be sorted by name, release date, date added or
  runtime, with ascending/descending options for each.

## [0.4.0] - 2026-12-20

### Added

- Read-only Audiobookshelf and Grimmory integrations, including add/edit
  service forms with the right credential fields and native integration detail
  screens for library metrics, recent activity and server health.
- Saving or enabling a service now tests the connection immediately, shows
  the result inline, and keeps the editor open when the connection fails.

## [0.3.0] - 2026-12-20

### Added

- The Inbox now displays event-specific icons for library additions, deletions,
  upgrades and server access problems/recoveries, with deep links to the media
  or affected service.
- Notification settings describe the gateway's automatic library and server
  access alerts and how they arrive as local notifications.

## [0.2.5] - 2026-12-19

### Added

- The Library screen now has a Watched filter backed by connected Jellyfin
  servers, alongside the Missing filter.
- Adding a Sonarr series now offers episode monitoring choices including all
  episodes, future episodes, first season only, latest season, missing or
  existing episodes, pilot and none.
- Read-only Uptime Kuma integration support is now available, including
  credential-free setup for public status pages.

## [0.2.4] - 2026-12-16

### Fixed

- Calendar movie rows now show the release kind (Digital, Physical or
  Cinemas) next to the date instead of a midnight UTC clock time, and rows
  without files stay Unreleased until the gateway's Radarr release date has
  passed, showing Missing only afterward.

## [0.2.3] - 2026-12-16

### Changed

- Calendar movie rows show which release date the gateway uses (digital,
  physical or cinemas) next to the date, and rows with date-only values now
  display the date instead of nothing.

## [0.2.2] - 2026-12-16

### Added

- The hosted demo server (`https://hubblarr.vps.giraycoskun.dev`) is now the
  default gateway URL on the sign-in screen, with a Use demo action when a
  different server is entered.

### Fixed

- Failed sign-ins now show the gateway's real authentication error, such as
  "Incorrect username or password", instead of an expired-session message.
- Library and Missing now load tracked titles on first open and reload cleanly
  when filters, search, service or library revision changes.
- Calendar entries without files are labeled Unreleased when their date is
  today or upcoming, and Missing only for past dates.
- The AltStore source declares the Face ID and Local Network privacy
  permissions used by the app.

## [0.2.1] - 2026-12-16

### Added

- First public unsigned IPA for AltStore and SideStore, signed with your own
  free Apple ID. No paid Apple Developer account is required.
- Native SwiftUI client for iPhone and iPad with dashboard, library, calendar,
  downloads, inbox, Seerr approvals, integrations, household settings, Face ID
  lock and offline read cache.

### Fixed

- The release workflow now attaches the unsigned IPA and updated AltStore
  source to a draft GitHub release and publishes it last, so GitHub's
  immutable-release protection locks a complete release.
- IPA verification now receives the release version, and an interrupted draft
  release can be resumed from `main` with the tag as input.

### Notes

- `ios-v0.2.0` was published without assets before the immutable-release
  ordering was fixed and cannot be modified; install or update from `ios-v0.2.1`.
- Widgets, Siri/App Intents and APNs are not included because free self-signing
  cannot reliably provide App Group and push entitlements. Local notifications
  depend on iOS background refresh timing.

## [0.2.0] - 2026-12-16

### Added

- First public unsigned IPA release for AltStore and SideStore. Sign with a
  free Apple ID; no paid Apple Developer account is required.
- Native SwiftUI app for iPhone and iPad with the Hubblarr gateway as its only
  network dependency.
- Dashboard with library completeness, service health, download speed and
  upcoming media.
- Sonarr and Radarr library browsing, search, service/type/missing filters,
  infinite scroll, details, seasons, monitoring, automatic search, release
  search/grab, add media and remove with optional file deletion.
- Calendar of recent and upcoming episodes and releases grouped by day.
- qBittorrent and SABnzbd queue overview with speeds, progress, ETA, status
  counts, pause/resume, recheck/reannounce and delete with optional files.
- Seerr request approvals, plus read-only Bazarr, Prowlarr, Jellyfin and Beszel
  integration views.
- Inbox with unread state, filters, mark read/all, category preferences and
  deep links.
- Local notifications from background inbox refreshes, unread app-icon badge
  and Web Push preferences for the Home Screen PWA.
- Face ID/Touch ID app lock, Keychain-backed session, read-only offline cache
  with a stale-data banner and authenticated image caching.
- Owner service management, connection tests, webhook URL copy/share/test,
  household members, per-service grants, password reset and account settings.
- Changelog-gated `ios-vX.Y.Z` release workflow that runs the Swift tests,
  builds and verifies the unsigned IPA, publishes the GitHub release and
  updates the AltStore source automatically.

### Notes

- Widgets, Siri/App Intents and APNs are not included because free self-signing
  cannot reliably provide App Group and push entitlements. Local notifications
  depend on iOS background refresh timing.

## [0.1.0] - 2026-12-06

- Internal pre-release build; never published. Superseded by 0.2.0.

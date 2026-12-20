# Third-party notices

Hubblarr is built with the following production dependencies and their transitive dependencies. Versions come from `package-lock.json` at the time of the audit. License texts remain in each package's distribution and in `node_modules` in the source tree and container image.

## Special notices

### web-push 3.6.7 — MPL-2.0

- Repository: [web-push-libs/web-push](https://github.com/web-push-libs/web-push)
- License: Mozilla Public License 2.0
- The package is used unmodified. Its MPL-covered source is available from the repository above and from npm.
- MPL-2.0 is file-level copyleft and compatible with the AGPL. Hubblarr's own source is licensed under AGPL-3.0-only.

### caniuse-lite — CC-BY-4.0 (build tooling only)

- Repository: [browserslist/caniuse-lite](https://github.com/browserslist/caniuse-lite)
- Used by the web build toolchain for browser compatibility data, not as a runtime dependency of the gateway.
- Data is made available under CC-BY-4.0; attribution: Can I Use / caniuse-lite contributors.

### Service icons — CC-BY-4.0

- Source: [selfh.st/icons](https://github.com/selfhst/icons) (`public/service-icons/*.svg`)
- License: [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/)
- Bundled unmodified for Sonarr, Radarr, Bazarr, Prowlarr, qBittorrent, SABnzbd, Seerr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma.
- Service names and logos are trademarks of their respective projects and are shown only to identify supported integrations.

## Production dependency summary

| License | Packages |
| --- | ---: |
| MIT | 84 |
| ISC | 7 |
| BlueOak-1.0.0 | 6 |
| BSD-3-Clause | 5 |
| Apache-2.0 | 1 |
| MPL-2.0 | 1 |
| **Total** | **104** |

No GPL, AGPL or LGPL packages were found. The complete package-by-package inventory is maintained in [`THIRD_PARTY_NOTICES.md`](https://github.com/giraycoskun/hubblarr/blob/main/THIRD_PARTY_NOTICES.md) at the repository root.

# Third-party notices

Hubblarr is built with the following production dependencies and their transitive
dependencies. Versions come from `package-lock.json` at the time of this audit.
License texts remain in each package's distribution and in `node_modules` in the
source tree and container image.

## Special notices

### web-push 3.6.7 — MPL-2.0

- Repository: <https://github.com/web-push-libs/web-push>
- License: Mozilla Public License 2.0
- The package is used unmodified. Its MPL-covered source is available from the
  repository above and from npm.
- MPL-2.0 is file-level copyleft and compatible with the AGPL. Hubblarr's own
  source is licensed under AGPL-3.0-only.

### caniuse-lite — CC-BY-4.0 (build tooling only)

- Repository: <https://github.com/browserslist/caniuse-lite>
- Used by the web build toolchain for browser compatibility data, not as a
  runtime dependency of the gateway.
- Data is made available under CC-BY-4.0; attribution: Can I Use / caniuse-lite
  contributors.

### Service icons — CC-BY-4.0

- Source: <https://github.com/selfhst/icons> (`public/service-icons/*.svg`)
- License: Creative Commons Attribution 4.0 International
  (<https://creativecommons.org/licenses/by/4.0/>)
- Bundled unmodified for Sonarr, Radarr, Bazarr, Prowlarr, qBittorrent,
  SABnzbd, Seerr, Jellyfin, Audiobookshelf, Grimmory, Beszel and Uptime Kuma.
- Service names and logos are trademarks of their respective projects and are
  shown only to identify supported integrations.

### BlueOak-1.0.0

The BlueOak Model License is a permissive license. Packages under it are listed
below with the rest of the dependency inventory.

## Production dependency inventory

The following list was generated with `license-checker --production
--excludePrivatePackages --markdown` against the lockfile.

[@fastify/accept-negotiator@2.1.2](https://github.com/fastify/accept-negotiator) - MIT
[@fastify/ajv-compiler@4.0.8](https://github.com/fastify/ajv-compiler) - MIT
[@fastify/cookie@11.1.5](https://github.com/fastify/fastify-cookie) - MIT
[@fastify/deepmerge@3.2.4](https://github.com/fastify/deepmerge) - MIT
[@fastify/error@4.3.0](https://github.com/fastify/fastify-error) - MIT
[@fastify/fast-json-stringify-compiler@5.2.0](https://github.com/fastify/fast-json-stringify-compiler) - MIT
[@fastify/forwarded@3.1.2](https://github.com/fastify/forwarded) - MIT
[@fastify/merge-json-schemas@0.2.2](https://github.com/fastify/merge-json-schemas) - MIT
[@fastify/proxy-addr@5.1.3](https://github.com/fastify/proxy-addr) - MIT
[@fastify/send@4.2.1](https://github.com/fastify/send) - MIT
[@fastify/static@11.0.0](https://github.com/fastify/fastify-static) - MIT
[@isaacs/nonrecursive-glob-match@1.1.0](https://github.com/isaacs/nonrecursive-glob-match) - BlueOak-1.0.0
[@lukeed/ms@2.0.2](https://github.com/lukeed/ms) - MIT
[@pinojs/redact@0.4.0](https://github.com/pinojs/redact) - MIT
[@tanstack/query-core@5.108.4](https://github.com/TanStack/query) - MIT
[@tanstack/react-query@5.108.4](https://github.com/TanStack/query) - MIT
[@types/react@19.3.3](https://github.com/DefinitelyTyped/DefinitelyTyped) - MIT
[abstract-logging@2.0.1](https://github.com/jsumners/abstract-logging) - MIT
[agent-base@7.1.4](https://github.com/TooTallNate/proxy-agents) - MIT
[ajv-formats@3.0.1](https://github.com/ajv-validator/ajv-formats) - MIT
[ajv@8.20.0](https://github.com/ajv-validator/ajv) - MIT
[asn1.js@5.4.1](https://github.com/indutny/asn1.js) - MIT
[atomic-sleep@1.0.0](https://github.com/davidmarkclements/atomic-sleep) - MIT
[avvio@9.3.1](https://github.com/fastify/avvio) - MIT
[balanced-match@4.0.4](https://github.com/juliangruber/balanced-match) - MIT
[bn.js@4.12.5](https://github.com/indutny/bn.js) - MIT
[brace-expansion@5.1.2](https://github.com/juliangruber/brace-expansion) - MIT
[buffer-equal-constant-time@1.0.1](https://github.com/goinstant/buffer-equal-constant-time) - BSD-3-Clause
[content-disposition@3.1.0](https://github.com/jshttp/content-disposition) - MIT
[cookie@1.1.1](https://github.com/jshttp/cookie) - MIT
[cookie@2.0.2](https://github.com/jshttp/cookie) - MIT
[csstype@3.2.4](https://github.com/frenic/csstype) - MIT
[debug@4.4.3](https://github.com/debug-js/debug) - MIT
[depd@2.0.0](https://github.com/dougwilson/nodejs-depd) - MIT
[dequal@2.0.3](https://github.com/lukeed/dequal) - MIT
[ecdsa-sig-formatter@1.0.11](https://github.com/Brightspace/node-ecdsa-sig-formatter) - Apache-2.0
[escape-html@1.0.3](https://github.com/component/escape-html) - MIT
[fast-decode-uri-component@1.0.1](https://github.com/delvedor/fast-decode-uri-component) - MIT
[fast-deep-equal@3.1.3](https://github.com/epoberezkin/fast-deep-equal) - MIT
[fast-json-stringify@7.3.11](https://github.com/fastify/fast-json-stringify) - MIT
[fast-querystring@1.1.2](https://github.com/anonrig/fast-querystring) - MIT
[fast-uri@3.1.9](https://github.com/fastify/fast-uri) - BSD-3-Clause
[fast-uri@4.2.4](https://github.com/fastify/fast-uri) - BSD-3-Clause
[fastify-plugin@6.0.1](https://github.com/fastify/fastify-plugin) - MIT
[fastify@5.12.8](https://github.com/fastify/fastify) - MIT
[fastq@1.20.3](https://github.com/mcollina/fastq) - ISC
[find-my-way@9.10.2](https://github.com/delvedor/find-my-way) - MIT
[glob@14.0.7](https://github.com/isaacs/node-glob) - BlueOak-1.0.0
[http-errors@2.0.1](https://github.com/jshttp/http-errors) - MIT
[http_ece@1.2.0](https://github.com/martinthomson/encrypted-content-encoding) - MIT
[https-proxy-agent@7.0.6](https://github.com/TooTallNate/proxy-agents) - MIT
[inherits@2.0.4](https://github.com/isaacs/inherits) - ISC
[ipaddr.js@2.5.0](https://github.com/whitequark/ipaddr.js) - MIT
[json-schema-ref-resolver@3.0.1](https://github.com/fastify/json-schema-ref-resolver) - MIT
[json-schema-traverse@1.0.0](https://github.com/epoberezkin/json-schema-traverse) - MIT
[jwa@2.0.1](https://github.com/brianloveswords/node-jwa) - MIT
[jws@4.0.1](https://github.com/brianloveswords/node-jws) - MIT
[light-my-request@6.8.1](https://github.com/fastify/light-my-request) - BSD-3-Clause
[lru-cache@11.5.4](https://github.com/isaacs/node-lru-cache) - BlueOak-1.0.0
[lucide-react@0.468.0](https://github.com/lucide-icons/lucide) - ISC
[mime@3.0.0](https://github.com/broofa/mime) - MIT
[minimalistic-assert@1.0.1](https://github.com/calvinmetcalf/minimalistic-assert) - ISC
[minimatch@11.0.9](https://github.com/isaacs/minimatch) - BlueOak-1.0.0
[minimist@1.2.8](https://github.com/minimistjs/minimist) - MIT
[minipass@7.1.3](https://github.com/isaacs/minipass) - BlueOak-1.0.0
[ms@2.1.3](https://github.com/vercel/ms) - MIT
[on-exit-leak-free@2.1.2](https://github.com/mcollina/on-exit-or-gc) - MIT
[path-scurry@3.0.3](https://github.com/isaacs/path-scurry) - BlueOak-1.0.0
[pino-abstract-transport@3.0.0](https://github.com/pinojs/pino-abstract-transport) - MIT
[pino-std-serializers@7.1.0](https://github.com/pinojs/pino-std-serializers) - MIT
[pino@10.4.0](https://github.com/pinojs/pino) - MIT
[process-warning@5.1.1](https://github.com/fastify/process-warning) - MIT
[quick-format-unescaped@4.0.4](https://github.com/davidmarkclements/quick-format) - MIT
[react-dom@19.3.1](https://github.com/react/react) - MIT
[react-router-dom@7.18.7](https://github.com/remix-run/react-router) - MIT
[react-router@7.18.7](https://github.com/remix-run/react-router) - MIT
[react@19.3.1](https://github.com/react/react) - MIT
[real-require@1.0.0](https://github.com/pinojs/real-require) - MIT
[require-from-string@2.0.2](https://github.com/floatdrop/require-from-string) - MIT
[ret@0.5.1](https://github.com/fent/ret.js) - MIT
[reusify@1.1.0](https://github.com/mcollina/reusify) - MIT
[rfdc@1.4.1](https://github.com/davidmarkclements/rfdc) - MIT
[safe-buffer@5.2.1](https://github.com/feross/safe-buffer) - MIT
[safe-regex2@5.1.2](https://github.com/fastify/safe-regex2) - MIT
[safe-stable-stringify@2.5.0](https://github.com/BridgeAR/safe-stable-stringify) - MIT
[safer-buffer@2.1.2](https://github.com/ChALkeR/safer-buffer) - MIT
[scheduler@0.28.0](https://github.com/react/react) - MIT
[secure-json-parse@4.1.1](https://github.com/fastify/secure-json-parse) - BSD-3-Clause
[semver@7.8.6](https://github.com/npm/node-semver) - ISC
[set-cookie-parser@2.7.3](https://github.com/nfriedly/set-cookie-parser) - MIT
[set-cookie-parser@3.2.3](https://github.com/nfriedly/set-cookie-parser) - MIT
[setprototypeof@1.2.0](https://github.com/wesleytodd/setprototypeof) - ISC
[sonic-boom@4.2.1](https://github.com/pinojs/sonic-boom) - MIT
[split2@4.2.0](https://github.com/mcollina/split2) - ISC
[statuses@2.0.2](https://github.com/jshttp/statuses) - MIT
[thread-stream@4.2.1](https://github.com/mcollina/thread-stream) - MIT
[toad-cache@3.7.4](https://github.com/kibertoad/toad-cache) - MIT
[toidentifier@1.0.1](https://github.com/component/toidentifier) - MIT
[web-push@3.6.7](https://github.com/web-push-libs/web-push) - MPL-2.0
[workbox-core@7.4.1](https://github.com/googlechrome/workbox) - MIT
[workbox-precaching@7.4.1](https://github.com/googlechrome/workbox) - MIT
[workbox-routing@7.4.1](https://github.com/googlechrome/workbox) - MIT
[workbox-strategies@7.4.1](https://github.com/googlechrome/workbox) - MIT
[zod@4.6.7](https://github.com/colinhacks/zod) - MIT

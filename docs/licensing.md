# Licensing

## Project license

Hubblarr is released under the **PolyForm Strict License 1.0.0**.

> **This is source-available, not OSI open source.** The license prohibits
> commercial use, distribution and derivative works, so it does not meet the
> Open Source Definition.

In plain language:

- You may read the source and run it for **personal, noncommercial self-use**.
- You may self-host it for your own household.
- You may **not** sell it, offer it as a paid service, bundle it into a commercial product or use it for business operations.
- You may **not** redistribute the software or publish modified versions under this license.
- The software comes **as is, without warranty**, and the licensor is not liable for damages.

The controlling terms are in the [LICENSE](https://github.com/giraycoskun/hubblarr/blob/main/LICENSE) file. If you need commercial use, redistribution, or the right to publish modifications, request a separate written license from the copyright holder.

This page is a plain-language summary, not legal advice.

## Why this license

The project is intended for people running their own media stack. The license is deliberately restrictive so that:

- no one turns Hubblarr into a paid hosted service;
- no one republishes a modified build as an official product;
- the copyright holder retains the option to grant commercial or collaboration licenses.

The project name, logo and original UI assets are not granted for independent commercial use.

## Dependency audit

The production dependency tree was checked with `license-checker` against the lockfile on **1 December 2026**:

```bash
npx license-checker --production --excludePrivatePackages --summary
npx license-checker --production --excludePrivatePackages --markdown
```

| License | Packages |
| --- | ---: |
| MIT | 84 |
| ISC | 7 |
| BlueOak-1.0.0 | 6 |
| BSD-3-Clause | 5 |
| Apache-2.0 | 1 |
| MPL-2.0 | 1 |
| **Total** | **104** |

The full development tree additionally contains BSD-2-Clause, 0BSD, CC0/MIT dual-licensed packages and `caniuse-lite` under CC-BY-4.0.

**No GPL, AGPL or LGPL packages were found.** The permissive licenses above allow Hubblarr's own source to remain under the PolyForm Strict License, provided copyright and license notices are preserved.

### MPL-2.0: `web-push`

`web-push@3.6.7` is MPL-2.0. MPL-2.0 is file-level copyleft and does not require the larger work to be relicensed. Hubblarr uses the package unmodified; its source is available from [web-push-libs/web-push](https://github.com/web-push-libs/web-push) and from npm.

### CC-BY-4.0: `caniuse-lite`

`caniuse-lite` is build tooling for browser compatibility data, not a runtime dependency. Attribution is included in the notices.

See [Third-party notices](third-party-notices.md) for the dependency inventory and special notices. The canonical file is also at the repository root: [`THIRD_PARTY_NOTICES.md`](https://github.com/giraycoskun/hubblarr/blob/main/THIRD_PARTY_NOTICES.md).

## What this means for contributors

Because the PolyForm Strict License does not grant a right to make changes or new works, contributions require the copyright holder's permission. Contact the owner before opening a substantial pull request; do not assume that a public repository is an open-source contribution project.

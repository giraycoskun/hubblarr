# Licensing

## Project license

Hubblarr is free software released under the **GNU Affero General Public License,
version 3 only** (`AGPL-3.0-only`). The AGPL is approved by the Open Source
Initiative.

In plain language:

- You may run Hubblarr for personal, household, or commercial purposes.
- You may study, modify, and redistribute the source under the AGPL.
- If you modify Hubblarr and let people use it over a network, section 13 requires
  you to offer those users the corresponding source of your modified version.
- If you distribute the software, include the license, preserve notices, and keep
  derivative works under the AGPL.
- The software comes **as is, without warranty**.

The controlling terms are in the [LICENSE](https://github.com/giraycoskun/hubblarr/blob/main/LICENSE)
file. This page is a plain-language summary, not legal advice.

### License transition

The `v0.1.0` release was published under the PolyForm Strict License 1.0.0.
Starting with `v0.2.0`, Hubblarr is released under the AGPL-3.0-only. This change
does not retroactively relicense `v0.1.0`; copies obtained under PolyForm Strict
remain governed by those terms.

## Why this license

Hubblarr is a self-hosted gateway that people may also expose to a household over
a network. The AGPL keeps the project open while ensuring that improvements to a
network-hosted version remain available to its users.

- Commercial self-hosting and paid support are allowed.
- A modified version offered as a network service must publish its source.
- No one can turn a modified Hubblarr into a proprietary hosted service without
  meeting the AGPL's source-offer requirement.
- The license is OSI-approved and compatible with the project's dependency tree.

The project name, logo, and original UI assets are not granted as trademarks for
independent commercial use. The AGPL licenses copyright and patent rights in the
code; it does not grant permission to impersonate the official project.

## Dependency audit

The production dependency tree was checked with `license-checker` against the
lockfile on **5 December 2026**:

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

The full development tree additionally contains BSD-2-Clause, 0BSD, CC0/MIT
dual-licensed packages and `caniuse-lite` under CC-BY-4.0.

**No GPL, AGPL or LGPL packages were found.** The permissive, BlueOak, and
MPL-2.0 dependencies above are compatible with Hubblarr's own AGPL-3.0-only
license, provided copyright and license notices are preserved.

### MPL-2.0: `web-push`

`web-push@3.6.7` is MPL-2.0. MPL-2.0 is file-level copyleft and compatible with
the AGPL. Hubblarr uses the package unmodified; its source is available from
[web-push-libs/web-push](https://github.com/web-push-libs/web-push) and from npm.

### CC-BY-4.0: `caniuse-lite`

`caniuse-lite` is build tooling for browser compatibility data, not a runtime
dependency. Attribution is included in the notices.

### CC-BY-4.0: bundled service icons

Service icons in `public/service-icons/` come from
[selfh.st/icons](https://github.com/selfhst/icons) under CC BY 4.0. Attribution
is included in the notices; service names and logos remain trademarks of their
respective projects.

See [Third-party notices](third-party-notices.md) for the dependency inventory and
special notices. The canonical file is also at the repository root:
[`THIRD_PARTY_NOTICES.md`](https://github.com/giraycoskun/hubblarr/blob/main/THIRD_PARTY_NOTICES.md).

## What this means for contributors

Contributions are welcome. By submitting a pull request, you agree that your
contribution may be distributed under `AGPL-3.0-only` and confirm that you have
the right to license it on those terms.

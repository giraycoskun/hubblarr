# Deployment

Komodo runs one `hubblarr` stack on central. GitHub sends signed JSON push
events to `https://vps.giraycoskun.dev/hooks/hubblarr`. Traefik routes the POST
to the webhook proxy. Komodo checks the stack secret and accepts only
`refs/heads/main`. Pushing a tag or another branch does not deploy.

Set the repository to `giraycoskun/hubblarr`, branch to `main`, and Compose
file to `compose.komodo.yaml`. Leave the commit blank. Enable builds, webhooks
and force deploy so source-only pushes rebuild the image. Disable automatic
pulls, polling and auto updates. GitHub Actions checks run independently.
Keep the external `proxy` network and the host's `/opt/stacks/hubblarr/.env`
and `/opt/stacks/hubblarr/data` in place. Back up the settings and use SQLite's
backup API for live databases before upgrades.

After a push, compare the deployed commit in Komodo with the tip of `main`
and check [application health](https://hubblarr.vps.giraycoskun.dev/api/health).
If a delivery fails, check GitHub's webhook history and Komodo's update log.
To roll back, revert the change on `main` after checking database compatibility.

## Admin token and signup

Signup is open. Every new account starts as a member and receives access to the
services that exist at signup. Service configuration and household management
remain owner-only.

Set the operator token in the Komodo Stack Environment:

```bash
openssl rand -hex 16
```

Add the result as `HUBBLARR_ADMIN_TOKEN` for the `hubblarr` Stack. The Compose file passes `${HUBBLARR_ADMIN_TOKEN}` and the legacy
`${HUBBLARR_SETUP_TOKEN}` into the container; `HUBBLARR_ADMIN_TOKEN` wins. For
plain Docker Compose, use the `.env` file instead. If neither is set, the admin
console is disabled but signup and the app still work.

The admin console is served at `/admin`. It shows user, session, service, grant,
push-device, notification and failed-login totals; 14-day signup and audit
charts; recent audit events; app version, uptime, database size and memory. It
can create users, change roles, grant service access, reset passwords, revoke
sessions and delete accounts. The last owner cannot be demoted or deleted;
create another owner first.

The public landing page also accepts integration requests. A requester can leave
an optional email address for follow-up; contact details are stored only in the
admin queue and are never shown on the landing page.

Signup is rate-limited to 10 accounts per IP per hour. New accounts start with
all services that exist at signup; adjust access from `/admin`.

## Release checklist

Gateway/PWA and native iOS releases share one commit on `main` but use separate
tags, so either client can ship independently.

1. Bump the gateway version in `package.json`, `package-lock.json` and
   `src/shared/version.ts`. Bump `MARKETING_VERSION` and
   `CURRENT_PROJECT_VERSION` in `ios/Version.xcconfig`.
2. Add matching sections to `CHANGELOG.md` and `ios/CHANGELOG.md`, then update
   version and status references in `README.md` and `docs/`.
3. Run `npm run typecheck`, `npm test`, `npm run build`,
   `uvx --from mkdocs-material mkdocs build --strict`, and the iOS unit tests.
4. Commit the release to `main` and push it. Wait for `CI` and `Docs`.
5. Create annotated tags on that commit and push both:

   ```bash
   git tag -a v0.2.0 -m "Hubblarr v0.2.0"
   git tag -a ios-v0.2.0 -m "Hubblarr iOS v0.2.0"
   git push origin v0.2.0 ios-v0.2.0
   ```

6. Verify the Komodo deployment from the main push. For iOS, check the
   release asset and AltStore-format source. Gateway tags only mark versions.

## Native iOS releases

The iOS app versions independently from the gateway and uses the
`ios-vX.Y.Z` tag namespace. Before tagging, set `MARKETING_VERSION` in
`ios/Version.xcconfig`, add the matching section to `ios/CHANGELOG.md`, and
commit to `main` through `dev`.

```bash
git tag ios-v0.2.0
git push origin ios-v0.2.0
```

`.github/workflows/ios-release.yml` validates the tag is on `main`, runs the
Swift tests, archives without code signing, verifies the unsigned IPA, updates
`ios/altstore.json` on `main` with a `[skip ci]` commit, attaches the IPA and
the AltStore-format source (`altstore.json`) to a draft GitHub release and
publishes it last so GitHub's immutable-release protection locks a complete
release. The stable AltStore-format source, used by SideStore and LiveContainer
and still compatible with AltStore, is:

```text
https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json
```

The release job needs write access to `main` for `GITHUB_TOKEN` so it can
commit that one metadata file. To resume an interrupted draft release without
moving its tag, run the `iOS release` workflow manually from `main` with the
`ios-vX.Y.Z` tag as input. A published release is immutable and its tag cannot
be reused; if it is incomplete, bump the iOS version and publish a new tag.
See [Native iOS](native-ios.md) for the install and self-signing details.

Keep a secure copy of the gateway master key with the database backup.

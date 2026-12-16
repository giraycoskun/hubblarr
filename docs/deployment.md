# Deployment

Komodo runs both environments as Docker Compose Stacks. The GitHub Actions
workflow is `.github/workflows/deploy.yml`.

| Environment | Trigger | Compose file | Image |
| --- | --- | --- | --- |
| Development | Push to `dev` | `compose.dev.yaml` | Local Komodo build tagged with the commit hash and `-dev` |
| Production | Push `vX.Y.Z` from `main` history | `compose.prod.yaml` | Release tag on GHCR with the image digest pinned |

The development Compose file sets `HUBBLARR_DEPLOYMENT_ENV=development`; production sets it to `production`. Only the development deployment shows the `DEV` flag in the app header.

A dev push runs CI before joining the tailnet. The deployment job confirms the
tested commit is still at the tip of `dev`, pins the `hubblarr-dev` Build to it
and waits for the build to finish. It checks the branch tip again before
deploying the `hubblarr-dev` Stack.

For production, push a new version tag after merging the intended release
commit into `main`. GitHub validates the tag and ancestry, runs CI, and
publishes the image before connecting to Komodo. The deploy job pins
`hubblarr-prod` to the tagged Compose commit and published image digest.
Both jobs wait for Komodo execution and Docker health checks, then record the
environment, commit, version and result in the workflow summary. The summary includes the exact image reference.

After the health check passes, Komodo adds `dev` or `prod`, `github`, and
`commit-<full SHA>` to the Stack. Production also gets `release-<tag>`.
The development Build gets the same dev tags. Each rollout replaces the
previous commit and release tags and preserves other resource tags.

Configure the dev Build and both Stacks in Komodo. Existing host assignments
determine placement. A local development image requires the Builder and dev
Stack to use the same Docker engine. Keep production registry pull access in
Komodo and disable Git webhooks, image polling and automatic updates for these
Stacks. Runtime env files and data live on their assigned hosts under
`/opt/stacks/hubblarr-dev` and `/opt/stacks/hubblarr`.

## Admin token and signup

Signup is open. Every new account starts as a member and receives access to the
services that exist at signup. Service configuration and household management
remain owner-only.

Set the operator token in the Komodo Stack Environment:

```bash
openssl rand -hex 16
```

Add the result as `HUBBLARR_ADMIN_TOKEN` for the `hubblarr-dev` and `hubblarr`
Stacks. The compose files pass `${HUBBLARR_ADMIN_TOKEN}` and the legacy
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

Set the Actions variable `KOMODO_URL` to the tailnet HTTPS endpoint.
The deploy jobs use `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE` with Tailscale
workload identity federation, and `KOMODO_API_KEY` and `KOMODO_API_SECRET` to
authenticate to Komodo. Allow the federated identity to join as `tag:ci` from
this repository's `dev` ref and release tag refs. If the identity checks
`job_workflow_ref`, allow `.github/workflows/deploy.yml`. Give the Komodo
service user Write on the Build and on both Stacks for the update and deploy
requests, with permission to inspect containers.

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

6. Monitor `Deploy` and `iOS release`. Verify the GHCR image and Komodo
   production deployment, the `Hubblarr.ipa` release asset, and the
   `ios/altstore.json` update committed by the iOS workflow.

Push only one tag when releasing only one client.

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
AltStore source to a draft GitHub release and publishes it last so GitHub's
immutable-release protection locks a complete release. The stable AltStore
source is:

```text
https://raw.githubusercontent.com/giraycoskun/hubblarr/main/ios/altstore.json
```

The release job needs write access to `main` for `GITHUB_TOKEN` so it can
commit that one metadata file. To resume an interrupted draft release without
moving its tag, run the `iOS release` workflow manually from `main` with the
`ios-vX.Y.Z` tag as input. A published release is immutable and its tag cannot
be reused; if it is incomplete, bump the iOS version and publish a new tag.
See [Native iOS](native-ios.md) for the install and self-signing details.

## Rollback and data

To roll back in Komodo, set the production Stack to the previous release's
Compose commit, `IMAGE_TAG` and digest-pinned `IMAGE_REF` before deploying it.
Keep a backup of the production database and master key before upgrades.
The development and production databases and credentials are separate.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Tailscale connection fails | Check the OIDC subject, audience and `tag:ci` access to the Komodo HTTPS endpoint. |
| Komodo rejects the API request | Check the service credentials, resource permissions and container inspection permission. |
| Production image pull fails | Check the Stack's GHCR read account and the digest from the publish job. |
| Admin console says not configured | Set `HUBBLARR_ADMIN_TOKEN` in the stack environment and recreate the stack. |
| Signup returns too many signups | The per-IP signup limit is 10 per hour; wait or create the account from `/admin`. |
| Build or deploy fails | Open the update ID printed by the workflow in Komodo. |

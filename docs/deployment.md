# Deployment

Komodo runs both environments as Docker Compose Stacks. The GitHub Actions
workflow is `.github/workflows/deploy.yml`.

| Environment | Trigger | Compose file | Image |
| --- | --- | --- | --- |
| Development | Push to `dev` | `compose.dev.yaml` | Local Komodo build tagged with the commit hash and `-dev` |
| Production | Push `vX.Y.Z` from `main` history | `compose.prod.yaml` | Release tag on GHCR with the image digest pinned |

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

## First-run setup token

Set a fixed token in the Komodo Stack Environment before the first start:

```bash
openssl rand -hex 16
```

Add the result as `HUBBLARR_SETUP_TOKEN` for the `hubblarr-dev` and `hubblarr`
Stacks. The compose files pass `${HUBBLARR_SETUP_TOKEN}` into the container,
so set it in Komodo rather than only in a runtime file. For plain Docker
Compose, use the `.env` file instead.

The gateway prints the active token at startup while no owner account exists.
When the variable is set, that value is used and printed. Otherwise the gateway
generates a token, stores it encrypted, prints it, and keeps it valid across
restarts; generated tokens expire 24 hours after creation. To print the active
token without restarting, run:

```bash
docker exec <hubblarr-container> npm run setup-token
```

Add `-- --rotate` to replace a generated token explicitly. The token is deleted
once the owner account exists.

Complete the owner setup, then remove the variable from the stack
environment. It is ignored once an owner exists, but keeping it out of the
environment avoids leaving a known setup secret around.

Set the Actions variable `KOMODO_URL` to the tailnet HTTPS endpoint.
The deploy jobs use `TS_OAUTH_CLIENT_ID` and `TS_AUDIENCE` with Tailscale
workload identity federation, and `KOMODO_API_KEY` and `KOMODO_API_SECRET` to
authenticate to Komodo. Allow the federated identity to join as `tag:ci` from
this repository's `dev` ref and release tag refs. If the identity checks
`job_workflow_ref`, allow `.github/workflows/deploy.yml`. Give the Komodo
service user Write on the Build and on both Stacks for the update and deploy
requests, with permission to inspect containers.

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
| Setup token is missing from logs | Check the `hubblarr` service logs in Komodo, run `docker exec <hubblarr-container> npm run setup-token`, or set `HUBBLARR_SETUP_TOKEN` in the stack env file and recreate it. |
| Build or deploy fails | Open the update ID printed by the workflow in Komodo. |

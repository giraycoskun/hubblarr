# Deployment

Hubblarr matches the Swipeboxd deployment shape: GitHub Actions runs the checks,
then calls one Komodo resource directly. Komodo owns placement, builds and
deploys.

```text
dev push
  └─ CI: tests, typecheck, build, dependency audit, docs
       └─ Deploy development: Tailscale → RunBuild hubblarr-dev
            └─ linked Deployment hubblarr-dev redeploys from that build
                 └─ tag Deployment with dev-<version>-<sha>

version tag on main
  └─ Release: validate tag + CI checks
       └─ build and publish ghcr.io/giraycoskun/hubblarr:<tag> and :latest
            └─ Deploy production: Tailscale → DeployStack hubblarr
                 └─ tag Stack with the release tag
```

There are no procedures in either path. Development uses a Komodo **Deployment**
with **Redeploy on Build**; production uses the existing **Stack**. The version
badge is written only after the corresponding deploy update succeeds.

## Files

| Path | Purpose |
| --- | --- |
| `.github/workflows/ci.yml` | Checks plus the development `RunBuild` job on pushes to `dev` |
| `.github/workflows/release.yml` | Validates a version tag, checks, publishes, then calls `DeployStack` |
| `.github/scripts/komodo-run.sh` | Runs the operation, waits for the deploy, and updates the resource badge |

The deployment Compose files, build configuration and server assignments stay
in Komodo. This repository does not duplicate them.

## Prerequisites

- Komodo Core and the existing Builder and Servers; keep the current assignments.
- Komodo Core reachable from GitHub Actions over Tailscale.
- A GitHub repository admin who can add Actions secrets and variables.
- HTTPS origins for both environments if you install the PWA or use Web Push.

## 1. Development Deployment

The existing `hubblarr-dev` environment is a Komodo Deployment, not a Stack.

### Build: `hubblarr-dev`

| Field | Value |
| --- | --- |
| Builder | the existing development builder |
| Repo | `giraycoskun/hubblarr` |
| Branch | `dev` |
| Build path | `.` |
| Dockerfile path | `Dockerfile` |
| Image name | `hubblarr-dev` |
| Image registry | `ghcr.io`, your account |

### Deployment: `hubblarr-dev`

| Field | Value |
| --- | --- |
| Image | Build `hubblarr-dev` |
| Redeploy on Build | on |
| Server | the existing development server |
| Volume / data | development-only; never the production data |
| Ports and environment | the existing development values |

When the Build finishes, Komodo starts a separate **Deploy** update for the
Deployment. The workflow waits for that automatic deploy to succeed, then sets
the `dev-<package-version>-<short-sha>` badge on the `hubblarr-dev` Deployment.
If the build or the automatic deploy fails, the existing badge is left unchanged.

Before building, the workflow performs a read-only check that the Deployment is
linked to Build `hubblarr-dev`, **Redeploy on Build** is enabled, and the
Deployment is not `NotDeployed`, `Exited` or `Unknown`. A misconfigured or
stopped Deployment fails immediately with that state instead of consuming a
build and waiting for the timeout.

## 2. Production Stack

The existing production resource is the Stack `hubblarr`. Its compose file is
`hubblarr/compose.yaml` in the stack source; this repository does not overwrite
it.

Keep these stack settings:

| Setting | Value |
| --- | --- |
| Image | `ghcr.io/giraycoskun/hubblarr:latest` or a pinned `vX.Y.Z` tag |
| Pre Pull Images / Auto Pull | on |
| Run Build | off |
| Auto Update | off; GitHub's tag workflow is the deploy trigger |
| Server | existing production server |

`latest` is written only by the release workflow, so it tracks the newest version
tag. To pin or roll back, change the image tag in `hubblarr/compose.yaml` to a
tag that exists in GHCR, for example:

```yaml
image: ghcr.io/giraycoskun/hubblarr:v0.1.0
```

Then deploy the `hubblarr` stack. The workflow does not edit the compose file;
it only calls `DeployStack hubblarr`, so Komodo pulls whatever tag that file
contains.

## 3. Version badges

Both running resources get a version badge in Komodo's **Tags** column:

| Environment | Resource | Badge |
| --- | --- | --- |
| Production | Stack `hubblarr` | the release tag, for example `v0.1.0` |
| Development | Deployment `hubblarr-dev` | `dev-<package-version>-<short-sha>`, for example `dev-0.0.1-99aa4ba` |

The update uses Komodo's `UpdateResourceMeta` with the full tag list. It removes
only the previous production semver badge or the previous `dev-<version>-<sha>`
badge, preserves every unrelated tag, and adds the new badge. The badge is written
only after the build's automatic Deployment deploy or the production `DeployStack`
succeeds; a failed deployment leaves the previous badge untouched.

`UpdateResourceMeta` creates the badge tag by name if it does not exist. If your
Komodo disables tag creation for non-admin users, either allow it for the
service user or pre-create the version tags.

## 4. Komodo API service user

GitHub Actions calls Komodo Core directly, not through SSH or Komodo git
webhooks.

1. In Komodo, open **Settings → Users → New Service User**.
2. Give the service user:
   - **Execute** on Build `hubblarr-dev`.
   - **Execute** on Stack `hubblarr`.
   - **Write** on Deployment `hubblarr-dev` and Stack `hubblarr` so
     `UpdateResourceMeta` can replace the badge tag.
   - **Read** access to the build, deployment and stack updates returned by
     `GetUpdate` and `ListUpdates`.
3. Open the service user and create an **API Key**. Copy the key and secret
   immediately; the secret is shown once.

The API key is used with:

```text
X-Api-Key: <key>
X-Api-Secret: <secret>
```

Requests go to `/execute`, `/read` and `/write` on `KOMODO_URL`. Keep Komodo
Core on the tailnet.

## 5. Tailscale

The workflows use GitHub OIDC workload identity federation.

1. Create or update a Tailscale federated identity for GitHub Actions.
2. Use a unique audience and store it as `TS_AUDIENCE`.
3. Set the subject to cover this repository and the `dev` branch and release tag
   refs. The exact syntax is in the
   [Tailscale workload identity documentation](https://tailscale.com/kb/1581/workload-identity-federation).
4. Give the identity the writable `auth_keys` scope and the `tag:ci` tag.
5. Allow `tag:ci` to reach the Komodo Core API port on the tailnet.

The workflows request `id-token: write` for this exchange.

## 6. GitHub repository configuration

Add these under **Settings → Secrets and variables → Actions**.

### Secrets

| Name | Value |
| --- | --- |
| `TS_OAUTH_CLIENT_ID` | Tailscale federated identity client ID |
| `TS_AUDIENCE` | Tailscale OIDC audience |
| `KOMODO_API_KEY` | Service-user API key |
| `KOMODO_API_SECRET` | Service-user API secret |

### Variables

| Name | Value |
| --- | --- |
| `KOMODO_URL` | Tailnet URL of Komodo Core, for example `https://komodo.example.ts.net` |
| `KOMODO_DEV_BUILD` | Optional; defaults to `hubblarr-dev` |
| `KOMODO_DEV_DEPLOYMENT` | Optional; defaults to `hubblarr-dev` |
| `KOMODO_PROD_STACK` | Optional; defaults to `hubblarr` |

The procedure variables `KOMODO_DEV_PROCEDURE` and `KOMODO_PROD_PROCEDURE` are no
longer used and can be removed.

## 7. First run

1. Push a commit to `dev`.
2. CI runs the checks, then **Deploy development** calls `RunBuild hubblarr-dev`.
3. Komodo builds the image and starts the automatic Deploy update for the linked
   `hubblarr-dev` Deployment.
4. After that Deploy update succeeds, the workflow sets the
   `dev-<package-version>-<short-sha>` badge on the Deployment.
5. Verify the Deployment update, the badge and the development URL in Komodo
   before continuing to production.

The dev job does not call `DeployStack`; the Deployment's **Redeploy on Build**
setting performs the deploy. A manual `workflow_dispatch` run remains read-only:
the deploy job only runs for a push to `dev`.

## 8. Production release

Production is tag-driven. The tag must be a strict `vX.Y.Z`, match
`package.json`, and point at a commit on `main`.

```bash
git switch main
git pull
npm version 0.1.0 --no-git-tag-version
git add package.json package-lock.json
git commit -m "chore: release 0.1.0"
git push origin main
git tag -a v0.1.0 -m "Hubblarr 0.1.0"
git push origin v0.1.0
```

The release workflow then:

1. Rejects a malformed tag, a tag that does not match `package.json`, or a tag
   whose commit is not on `main`.
2. Runs the same checks as CI.
3. Builds `linux/amd64` and `linux/arm64` and publishes
   `ghcr.io/giraycoskun/hubblarr:v0.1.0` and `:latest`.
4. Connects to Tailscale and calls `DeployStack hubblarr`.
5. Fails if Komodo reports a failed stack deploy or the update does not finish
   within 30 minutes.
6. After the stack deploy succeeds, sets the release tag (for example `v0.1.0`)
   on the `hubblarr` Stack. The previous production semver badge is removed and
   unrelated tags are preserved.

Ordinary pushes to `main` do not publish or deploy.

## 9. Rollback and data

- **Rollback:** change the image tag in `hubblarr/compose.yaml` to the previous
  version, then deploy the `hubblarr` stack. Change it back to `latest` when you
  want releases to track again.
- **Production data:** the existing `hubblarr` stack owns its volume, database
  and master key. Back them up before upgrades; this repository does not create
  or replace them.
- **Development data:** keep the `hubblarr-dev` Deployment's volume separate
  from production. Never attach development to production data or credentials.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Dev job waits for a Deployment update | Deployment `hubblarr-dev` is linked to Build `hubblarr-dev` and **Redeploy on Build** is enabled; inspect the Deploy update |
| `RunBuild` says build not found | `KOMODO_DEV_BUILD` matches the Build name |
| `DeployStack` says stack not found | `KOMODO_PROD_STACK` matches `hubblarr` |
| Badge did not change | Service user has **Write** on the target resource; `KOMODO_DEV_DEPLOYMENT`/`KOMODO_PROD_STACK` match; tag creation is allowed |
| `UpdateResourceMeta` returns 403 | Write permission on the resource or non-admin tag creation is disabled |
| Tailscale step times out | OIDC subject/audience, `id-token: write`, `tag:ci`, and the tailnet ACL to Komodo Core |
| Komodo returns 401 | `KOMODO_API_KEY`/`KOMODO_API_SECRET`, service-user enabled, API key not expired |
| Komodo returns 403 on build or deploy | Service user lacks Execute on the Build or Stack |
| Production keeps the old image | The stack compose tag is pinned; update `hubblarr/compose.yaml` and deploy, or use `latest` |
| Tag rejected | Use `vX.Y.Z`, bump `package.json`, and tag a commit already on `main` |

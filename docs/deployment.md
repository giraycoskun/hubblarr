# Deployment

Hubblarr matches the Swipeboxd deployment shape: GitHub Actions runs the checks,
then calls one Komodo resource directly. Komodo owns placement, builds and
deploys.

```text
dev push
  └─ CI: tests, typecheck, build, dependency audit, docs
       └─ Deploy development: Tailscale → RunBuild hubblarr-dev
            └─ linked Deployment hubblarr-dev redeploys from that build

version tag on main
  └─ Release: validate tag + CI checks
       └─ build and publish ghcr.io/giraycoskun/hubblarr:<tag> and :latest
            └─ Deploy production: Tailscale → DeployStack hubblarr
```

There are no procedures in either path. Development uses a Komodo **Deployment**
with **Redeploy on Build**; production uses the existing **Stack**.

## Files

| Path | Purpose |
| --- | --- |
| `.github/workflows/ci.yml` | Checks plus the development `RunBuild` job on pushes to `dev` |
| `.github/workflows/release.yml` | Validates a version tag, checks, publishes, then calls `DeployStack` |
| `.github/scripts/komodo-run.sh` | Starts `RunBuild` or `DeployStack` and waits for the update |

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
Deployment. The GitHub job only waits for the build update, so a green `RunBuild`
means the image was built, not that the automatic redeploy finished. Check the
Deployment's update in Komodo after each dev push.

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

## 3. Komodo API service user

GitHub Actions calls Komodo Core directly, not through SSH or Komodo git
webhooks.

1. In Komodo, open **Settings → Users → New Service User**.
2. Give the service user:
   - **Execute** on Build `hubblarr-dev`.
   - **Execute** on Stack `hubblarr`.
   - **Read** access to the build and stack updates returned by `GetUpdate`.
   - No permission on the development Deployment is required; the redeploy is
     triggered by Komodo's build completion.
3. Open the service user and create an **API Key**. Copy the key and secret
   immediately; the secret is shown once.

The API key is used with:

```text
X-Api-Key: <key>
X-Api-Secret: <secret>
```

Requests go to `/execute` and `/read` on `KOMODO_URL`. Keep Komodo Core on the
tailnet.

## 4. Tailscale

The workflows use GitHub OIDC workload identity federation.

1. Create or update a Tailscale federated identity for GitHub Actions.
2. Use a unique audience and store it as `TS_AUDIENCE`.
3. Set the subject to cover this repository and the `dev` branch and release tag
   refs. The exact syntax is in the
   [Tailscale workload identity documentation](https://tailscale.com/kb/1581/workload-identity-federation).
4. Give the identity the writable `auth_keys` scope and the `tag:ci` tag.
5. Allow `tag:ci` to reach the Komodo Core API port on the tailnet.

The workflows request `id-token: write` for this exchange.

## 5. GitHub repository configuration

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
| `KOMODO_PROD_STACK` | Optional; defaults to `hubblarr` |

The procedure variables `KOMODO_DEV_PROCEDURE` and `KOMODO_PROD_PROCEDURE` are no
longer used and can be removed.

## 6. First run

1. Push a commit to `dev`.
2. CI runs the checks, then **Deploy development** calls `RunBuild hubblarr-dev`.
3. Komodo builds the image and starts the automatic Deploy update for the linked
   `hubblarr-dev` Deployment.
4. Verify the Deployment update and the development URL in Komodo before
   continuing to production.

The dev job does not call `DeployStack`; the Deployment's **Redeploy on Build**
setting performs the deploy.

## 7. Production release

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

Ordinary pushes to `main` do not publish or deploy.

## 8. Rollback and data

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
| Dev job succeeds but dev does not update | Deployment `hubblarr-dev` is linked to Build `hubblarr-dev` and **Redeploy on Build** is enabled; inspect the separate Deploy update |
| `RunBuild` says build not found | `KOMODO_DEV_BUILD` matches the Build name |
| `DeployStack` says stack not found | `KOMODO_PROD_STACK` matches `hubblarr` |
| Tailscale step times out | OIDC subject/audience, `id-token: write`, `tag:ci`, and the tailnet ACL to Komodo Core |
| Komodo returns 401 | `KOMODO_API_KEY`/`KOMODO_API_SECRET`, service-user enabled, API key not expired |
| Komodo returns 403 | Service user lacks Execute on the Build or Stack |
| Production keeps the old image | The stack compose tag is pinned; update `hubblarr/compose.yaml` and deploy, or use `latest` |
| Tag rejected | Use `vX.Y.Z`, bump `package.json`, and tag a commit already on `main` |

# Deployment

Hubblarr uses two isolated environments. GitHub Actions runs checks, builds the
production image, and notifies Komodo. Komodo builds development and decides
where each stack is deployed.

```text
dev push
  └─ CI: tests, typecheck, build, dependency audit, docs
       └─ Deploy development: Tailscale → Komodo RunProcedure
            └─ hubblarr-dev-deploy: RunBuild hubblarr-dev → DeployStack hubblarr-dev

version tag on main
  └─ Release: validate tag + CI checks
       └─ build and publish ghcr.io/giraycoskun/hubblarr:<tag> and :latest
            └─ Deploy production: Tailscale → Komodo RunProcedure
                 └─ hubblarr-prod-deploy: DeployStack hubblarr-prod
```

Development is built by Komodo and published as the separate
`ghcr.io/giraycoskun/hubblarr-dev` image. Production is built by GitHub Actions.
The release workflow is the only writer of the production `latest` tag, so
production only moves when a version tag is pushed.

## Files

| Path | Purpose |
| --- | --- |
| `.github/workflows/ci.yml` | Checks plus the development deploy job on pushes to `dev` |
| `.github/workflows/release.yml` | Validates a version tag, checks, publishes, notifies Komodo |
| `.github/scripts/komodo-run-procedure.sh` | Starts a Komodo procedure and waits for its result |
| `deploy/dev/compose.yml` | Development stack, `hubblarr-dev` image and volume |
| `deploy/prod/compose.yml` | Production stack, GHCR image and separate volume |

The Compose projects are explicitly `hubblarr-dev` and `hubblarr-prod`. Their
volumes are explicitly `hubblarr-dev-data` and `hubblarr-prod-data`. Never point
development at the production volume, database, credentials or hostname.

## Prerequisites

- Komodo Core and a Periphery agent on every host you already use. Keep the
  existing Server and Builder assignments; these workflows do not choose hosts.
- Komodo Core reachable from GitHub Actions over Tailscale.
- A GitHub repository admin who can add Actions secrets and variables.
- HTTPS origins for both environments if you install the PWA or use Web Push.
  Set `HUBBLARR_SECURE_COOKIES=true` for any HTTPS deployment.

## 1. Komodo providers

Open **Settings → Providers**.

1. Add a **Git** provider account for `github.com` that can clone the private
   `giraycoskun/hubblarr` repository.
2. Add a **Docker registry** account for `ghcr.io`. The token needs
   `write:packages` because Komodo pushes the development image. A GitHub
   classic PAT with `write:packages` (and `read:packages`) is sufficient.
3. Make sure the Builder used by development can reach GHCR and has the Docker
   registry account attached.

If either image is private, each host that runs a Hubblarr stack needs a
read-only registry login once. Run this as the user Komodo uses on the host
(usually root):

```bash
echo "$GHCR_READ_TOKEN" | docker login ghcr.io -u giraycoskun --password-stdin
```

Use a separate classic PAT with only `read:packages` for hosts. Alternatively,
make both GHCR packages public and skip the host login.

The Compose files reference the `giraycoskun` image namespace. If your GHCR
account publishes under an organization instead, update the two `image:` lines
in `deploy/dev/compose.yml` and `deploy/prod/compose.yml` to the actual image
names.

## 2. Development resources in Komodo

Use the development Server and Builder that are already assigned in Komodo.

### Build: `hubblarr-dev`

| Field | Value |
| --- | --- |
| Builder | your existing development builder |
| Repo | `giraycoskun/hubblarr` |
| Branch | `dev` |
| Git account | the provider account from step 1 |
| Build path | `.` |
| Dockerfile path | `Dockerfile` |
| Image name | `hubblarr-dev` |
| Image registry | `ghcr.io`, your account |
| Include latest tag | on |
| Auto increment version | on |

The resulting image is `ghcr.io/giraycoskun/hubblarr-dev:latest` (plus Komodo's
version tags).

### Stack: `hubblarr-dev`

| Field | Value |
| --- | --- |
| Server | your existing development server |
| Repo | `giraycoskun/hubblarr` |
| Branch | `dev` |
| File paths | `deploy/dev/compose.yml` |
| Run directory | a dedicated directory such as `/opt/stacks/hubblarr-dev` |
| Project name | `hubblarr-dev` |
| Auto update | off; the procedure deploys after the build |

Stack **Environment** (these become the Compose `.env`):

```toml
HUBBLARR_APP_ORIGIN = https://dev.hubblarr.example.com
HUBBLARR_HOST_PORT = 8788
HUBBLARR_SECURE_COOKIES = true
HUBBLARR_VAPID_SUBJECT = mailto:admin@example.com
HUBBLARR_WEBHOOK_BASE_URL = http://192.168.1.10:8788
HUBBLARR_MASTER_KEY = [[HUBBLARR_MASTER_KEY]]
HUBBLARR_SETUP_TOKEN = [[HUBBLARR_SETUP_TOKEN]]
```

Create `HUBBLARR_MASTER_KEY` and `HUBBLARR_SETUP_TOKEN` under
**Settings → Variables** with the secret flag enabled. Generate them with:

```bash
openssl rand -base64 32   # HUBBLARR_MASTER_KEY
openssl rand -hex 16      # HUBBLARR_SETUP_TOKEN
```

If you leave the master key unset, Hubblarr creates `master.key` inside the
data volume. Back that file up separately; losing it makes stored upstream
credentials unrecoverable.

### Procedure: `hubblarr-dev-deploy`

Create a Procedure with two sequential stages:

1. **Build** — `RunBuild` for `hubblarr-dev`.
2. **Deploy** — `DeployStack` for `hubblarr-dev`.

The Deploy stage waits for the build to finish, so the stack pulls the image
that was just pushed.

## 3. Production resources in Komodo

Use the production Server that is already assigned in Komodo. Do not reuse the
development stack, volume or credentials.

### Stack: `hubblarr-prod`

| Field | Value |
| --- | --- |
| Server | your existing production server |
| Repo | `giraycoskun/hubblarr` |
| Branch | `main` |
| File paths | `deploy/prod/compose.yml` |
| Run directory | a dedicated directory such as `/opt/stacks/hubblarr-prod` |
| Project name | `hubblarr-prod` |
| Auto update | off; the release workflow triggers the deploy |

Stack **Environment**:

```toml
HUBBLARR_APP_ORIGIN = https://hubblarr.example.com
HUBBLARR_HOST_PORT = 8787
HUBBLARR_SECURE_COOKIES = true
HUBBLARR_VAPID_SUBJECT = mailto:admin@example.com
HUBBLARR_WEBHOOK_BASE_URL = http://192.168.1.10:8787
HUBBLARR_MASTER_KEY = [[HUBBLARR_MASTER_KEY]]
HUBBLARR_SETUP_TOKEN = [[HUBBLARR_SETUP_TOKEN]]
```

The production image defaults to
`ghcr.io/giraycoskun/hubblarr:latest`, which only the release workflow updates.
To pin or roll back, add `HUBBLARR_TAG = v0.1.0` to the stack environment and
deploy. Set it back to `latest` (or remove it) when you want releases to track
again.

### Procedure: `hubblarr-prod-deploy`

Create a Procedure with one stage:

1. **Deploy** — `DeployStack` for `hubblarr-prod`.

`pull_policy: always` in the Compose file makes the deploy pull the image tag
before recreating the container.

## 4. Komodo API service user

GitHub Actions talks to Komodo Core directly; it does not use SSH or Komodo git
webhooks. Push webhooks would run before CI, which is not what we want.

1. In Komodo, open **Settings → Users → New Service User**.
2. Give the service user:
   - **Execute** on `hubblarr-dev-deploy` and `hubblarr-prod-deploy`.
   - **Execute** on the `hubblarr-dev` Build, the `hubblarr-dev` Stack and the
     `hubblarr-prod` Stack. The procedure can run each execution only if the
     calling user has access to that resource.
   - **Read** on the procedures and their resources so the update can be read
     while the procedure runs.
3. Open the service user and create an **API Key**. Copy the key and secret
   immediately; the secret is shown once.

The API key is used with these headers:

```text
X-Api-Key: <key>
X-Api-Secret: <secret>
```

Requests go to `/execute` and `/read` on `KOMODO_URL`. Keep `KOMODO_URL` on the
tailnet; do not expose Komodo Core to the public internet for this workflow.

## 5. Tailscale

The workflows use GitHub OIDC workload identity federation, the same pattern as
the Swipeboxd deployment.

1. In the Tailscale admin console, create or update a federated identity for
   GitHub Actions.
2. Set the audience to a unique value and store it as `TS_AUDIENCE`.
3. Set the subject to cover this repository, for example a wildcard matching
   `giraycoskun/hubblarr`; exact syntax is in the
   [Tailscale workload identity documentation](https://tailscale.com/kb/1581/workload-identity-federation).
4. Give the identity the writable `auth_keys` scope and the `tag:ci` tag.
5. Allow `tag:ci` to reach the Komodo Core API port on the tailnet. Use the
   port and tags already configured in your tailnet; do not add a public
   listener.

The workflow requests `id-token: write` for this exchange.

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
| `KOMODO_DEV_PROCEDURE` | Optional; defaults to `hubblarr-dev-deploy` |
| `KOMODO_PROD_PROCEDURE` | Optional; defaults to `hubblarr-prod-deploy` |

`KOMODO_URL` must not include a trailing path. The helper appends `/execute` and
`/read`.

## 7. First run

The development deploy is a job inside CI, so a push to `dev` runs the checks
and then notifies Komodo without waiting for a merge to `main`. The release
workflow must be present on the commit you tag, so merge it to `main` before the
first production tag.

1. Commit and push the deployment files to `dev`.
2. Push a normal commit to `dev` (or re-run the failed CI job if the first push
   happened before the repository secrets existed).
3. Confirm **CI** passes, then **Deploy development** starts, connects to
   Tailscale, runs `hubblarr-dev-deploy`, and reports a Komodo update ID.
4. Open the development URL, complete first-run setup with
   `HUBBLARR_SETUP_TOKEN`, and install it from Safari if needed.
5. Check `/api/health` and `/docs` on the development origin.

No deployment is triggered by this repository preparation. The first real run
happens after the workflows are pushed and a `dev` push completes CI.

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

1. Rejects the tag if it is malformed, does not match `package.json`, or is not
   on `main`.
2. Runs the same checks as CI.
3. Builds `linux/amd64` and `linux/arm64` and publishes
   `ghcr.io/giraycoskun/hubblarr:v0.1.0` and `:latest`.
4. Connects to Tailscale and runs `hubblarr-prod-deploy`.
5. Fails the workflow if Komodo reports a failed procedure or the procedure does
   not finish within 30 minutes.

Ordinary pushes to `main` do not publish or deploy.

## 9. Rollback and data

- **Rollback:** set `HUBBLARR_TAG` in the production stack environment to the
  previous version and run `hubblarr-prod-deploy`. Set it back to `latest`
  afterwards if you want the next release to deploy automatically.
- **Production data:** `hubblarr-prod-data` holds SQLite, sessions, push
  subscriptions and the generated `master.key` (unless the key is supplied by
  environment). Back it up before upgrades and keep the master key separately.
- **Migrating an existing instance:** stop the old container first, then copy
  its data into `hubblarr-prod-data`. Do not start the new stack on an empty
  volume when the old database still matters. The container runs as the `node`
  user, so ensure `/data` remains writable by that user after restoring. If the
  old container already publishes the same host port, stop it or set
  `HUBBLARR_HOST_PORT` to a free port before the first deploy.
- **Development data:** `hubblarr-dev-data` is disposable, but it must never
  share a volume, database, master key or upstream credentials with production.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Dev deploy never starts | The CI run was a successful `push` to `dev`; the deploy job is present in the `dev` workflow; repository secrets and variables exist |
| Tailscale step times out | OIDC identity subject/audience, `id-token: write`, `tag:ci`, and the tailnet ACL to Komodo Core |
| Komodo returns 401 | `KOMODO_API_KEY`/`KOMODO_API_SECRET`, service-user enabled, API key not expired |
| Komodo returns 403 | Service user lacks Execute on the procedure, build or stack |
| GHCR pull denied | Package is private and the host has not run `docker login ghcr.io` |
| Tag rejected | Use `vX.Y.Z`, bump `package.json`, and tag a commit that is already on `main` |
| PWA login loops over HTTP | Set the correct `HUBBLARR_APP_ORIGIN` and use HTTPS, or set `HUBBLARR_SECURE_COOKIES=false` for a local HTTP trial only |

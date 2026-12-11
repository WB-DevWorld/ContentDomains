# Matlao operating guide

Start with the [mandatory instructions for the next AI agent](README.md#mandatory-instructions-for-the-next-ai-agent) and use the [tracker](IMPLEMENTATION_STATUS.md) for current acceptance evidence, blockers and the next task.

These procedures were checked against the repository at `ee24f1f`. Commands use Bash from the repository root. The examples describe how to run checks. Only record a pass once the command or journey has actually succeeded against the intended revision and environment.

## Bring up a local connected instance

Use an isolated worktree with Node 24.x, Corepack, pnpm 11.25.0 and Docker Compose. Check the [workspace](../../pnpm-workspace.yaml) and [root scripts](../../package.json) before installing. Leave the separate prototype lockfiles alone. The [older preview notes](../../apps/web/PREVIEW.md) describe an earlier package manager and static build. For media processing outside Docker, make `ffmpeg` and `ffprobe` available on the worker's PATH.

```bash
node --version
corepack enable
pnpm --version
pnpm install --frozen-lockfile
docker compose -f ops/compose.local.yml up -d
docker compose -f ops/compose.local.yml ps
pnpm --filter @matlao/api build
```

Wait for PostgreSQL to be healthy. [Local Compose](../../ops/compose.local.yml) starts PostgreSQL 17 alone. It uses a persistent local volume, one development login and a loopback port. Choose a distinct Compose project per worktree if sharing a Docker host and resolve port collisions before startup. Keep the development processes on a trusted machine. The API listens on all interfaces.

Create a protected, untracked root `.env` with only the local settings below. Use [the template](../../.env.example) as a list of names. Its URLs and production settings target other environments. Replace the bracketed password placeholder with the local fixture value from Compose. Confirm the effective target before migrating. Existing exported variables take precedence over Node's `--env-file`.

```dotenv
NODE_ENV=development
APP_ORIGIN=http://localhost:3000
DATABASE_URL=postgresql://matlao:<local-password>@127.0.0.1:54329/matlao_test
AUTH_MODE=disabled
ACCESSLOBBY_SESSION_RENEWAL_ENABLED=false
```

Run the migration once the API has compiled. Start each long-running process in a separate terminal. Pass only web settings to Next. Open `http://localhost:3000` with the exact host and port configured above.

```bash
node --env-file=.env apps/api/dist/migrate.js
node --env-file=.env apps/api/dist/main.js
```

```bash
node --env-file=.env apps/api/dist/worker.js
```

```bash
INTERNAL_API_ORIGIN=http://127.0.0.1:3001 NEXT_PUBLIC_MATLAO_MODE=connected pnpm dev:web
```

The worker consumes jobs and expires pending uploads. Point it only at the intended disposable data. For edits, [API scripts](../../apps/api/package.json) include `pnpm --filter @matlao/api watch` for TypeScript recompilation. Root `pnpm dev:api` builds once and watches compiled JavaScript. It requires settings in the process environment. Restart manually launched processes after rebuilding. Stop local processes with Ctrl+C and stop the database with `docker compose -f ops/compose.local.yml stop`.

### Enable only the integrations under test

- **Sign-in.** Disabled mode provides anonymous access. Expect 401 from `/api/auth/me` without cookies and 503 when attempting login. For real sign-in, use an approved development client with `AUTH_MODE=accesslobby`, `ACCESSLOBBY_ISSUER`, `ACCESSLOBBY_API_URL`, `ACCESSLOBBY_CLIENT_ID` and a dedicated `AUTH_ENCRYPTION_KEY` containing canonical base64 for 32 random bytes. Supply `ACCESSLOBBY_CLIENT_SECRET` only for a confidential client. Register the exact origin plus `/api/auth/callback` and the signed-out root URL. [Auth configuration](../../apps/api/src/auth/auth.config.ts) permits HTTP only for nonproduction loopback and limits session lifetime to 60–3600 seconds. Keep renewal off pending [rotation and replay qualification](../SESSION-UPLOAD-RECOVERY.md). Never reuse staging credentials or substitute a browser actor.
- **Media.** Configure both API and worker with a separate private test bucket and restricted key using `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_ACCESS_KEY_ID` and `B2_SECRET_ACCESS_KEY`. Use HTTPS. Match the browser origin in bucket CORS. See [storage and cleanup](../OPERATIONS.md#backblaze-provisioning). The default 1 GiB operating cap and zero attachment allowances do not establish commercial terms. [Attachment policy enforcement](../../apps/api/src/content/content.engagement.ts) rejects missing or zero eligible plan limits with 503. Leave unapproved features disabled.

## Verify each layer

```bash
node scripts/smoke.mjs http://localhost:3001 --api-only
node scripts/smoke.mjs http://localhost:3000
```

[Smoke](../../scripts/smoke.mjs) expects 200 from both health endpoints, 401 from anonymous `/api/auth/me` and, for the web check, 200 from `/`. It requires `localhost` for HTTP and does not follow redirects. Use `--expect-revision` with the exact 40-character lowercase API source SHA only when `APP_REVISION` is set correctly. [Readiness](../../apps/api/src/health.ts) checks migration names via the database. Verify hashes separately.

Stop Next dev before building in the same worktree. Use a clean test shell with no live credentials.

```bash
AUTH_MODE=disabled NEXT_PUBLIC_MATLAO_MODE=connected pnpm verify
node docs/handoff/check-memory.mjs
```

- `verify` runs tests, builds and type checks in order. Narrow failures with `pnpm --filter @matlao/api test` or `pnpm --filter matlao-social-pwa test`. The former builds before running `apps/api/test/*.test.ts`. The latter mixes connected and fixture tests in `apps/web/tests/`. Neither covers every real PostgreSQL grant or provider interaction.
- For a separate demonstration, run `pnpm --filter matlao-social-pwa build:preview`, then `pnpm --filter matlao-social-pwa verify:export` in an isolated worktree. Serve `apps/web/out/` only on a dedicated local origin with a separate browser profile. Keep sample state and offline caches away from the connected app. [Connected builds](../../apps/web/next.config.ts) use standalone Next and rewrite API calls. Preview actions cannot establish real purchases, identity or publication.
- For browser changes, follow the affected route through navigation, mutation, refresh and another view sharing the data. Check 1440 × 900, 834 × 1112 and 390 × 844. Record the actual role, origin, viewport, before/after result and any untested paths. Keep guest, owner, independent member and staff evidence separate.

### PostgreSQL and CI

The [verification workflow](../../.github/workflows/verify.yml) runs for pull requests, pushes to main and manual dispatch. Reproduce its role sequence only in a disposable, empty PostgreSQL fixture.

1. [Initialize roles](../../ops/init-database.sh) once. Use distinct bootstrap, migrator and runtime passwords of at least 32 characters. Both URLs must identify the same database, with matching percent-encoded passwords. An existing volume missing its isolation marker requires operator review. Never manufacture the marker or replace the volume.
2. Bind the migrator URL to `DATABASE_URL` for the migration process only. Run `node ops/migrate-and-grant.mjs` twice to verify repeatability. [Migration code](../../apps/api/src/migrate.ts) locks, sorts and hashes SQL, then commits each new file separately. Check LF versus CRLF if checksums differ. Preserve applied files and history. Inspect [the migration directory](../../apps/api/migrations) before allocating a new number. The dated Cursor guide's suggested `0010` is already used.
3. Switch to `matlao_runtime` and run `node ops/check-database-roles.mjs` and `node scripts/database-acceptance.mjs`. These probe denied operations, audit restrictions, exact hashes, Free defaults, ownership constraints and social writes with rolled-back fixtures. Compose startup uses only the read-only `--startup` role checks. A single-login local run cannot establish this isolation.
4. CI starts the real API for smoke, builds both [API](../../ops/Dockerfile.api) and [web](../../ops/Dockerfile.web) images and [tests routing](../../scripts/check-container-routing.sh) against competing and replaced containers. Only a successful push pipeline on main can publish GHCR images and release manifests. Deployment is separate. The [memory workflow](../../.github/workflows/project-memory.yml) also runs on integration pushes.

## Diagnose by symptom

| Symptom | First checks |
| --- | --- |
| Direct API works, web fails | Check `INTERNAL_API_ORIGIN` for a bare HTTP(S) origin. Restart dev or rebuild the web image after changing it. Compose uses private `matlao-api:3001`. Avoid fixed IPs and ambiguous shared service names. |
| Ready returns 503 or generic 5xx | Check database availability, applied names, role grants and migration exit status. [SafeErrorFilter](../../apps/api/src/errors.ts) suppresses server details. Correlate bounded, redacted API and worker logs by time. |
| Redirect, expired session or forbidden write | Distinguish Cloudflare Access from Matlao authentication. Check exact browser origin, session and the CSRF header sent by [api.ts](../../apps/web/src/features/connected/api.ts). Preserve work through same-account reauthentication. |
| Draft conflict or uncertain retry | A 409 `draft_conflict` carries the server draft. Review generation, version and [draft-state.ts](../../apps/web/src/features/connected/draft-state.ts) before resolving. Preserve newer typing. Reuse a submission reference only for an identical retry. |
| Signed PUT fails or media stalls | Separate API reservation, B2 preflight, signed PUT, completion and processing. Check expiry, type, byte length and [resume logic](../../apps/web/src/features/connected/upload.ts). Inspect job status, age, attempts and sanitized error category. The [worker](../../apps/api/src/worker.ts) reclaims expired six-minute leases. Blocked jobs need operator review. |

Never capture credentials, cookies, signed URLs, raw job payloads or private source content in diagnostics.

## Authorized release, maintenance and recovery

Use [operations](../OPERATIONS.md), [launch gates](../LAUNCH-STATUS.md) and the latest applicable section of the [setup record](../STAGING-SETUP-RECORD-2026-12-09.md). A continuation request grants no live change. Before a release, confirm the environment and operator approval.

1. **Inventory.** Review `scripts/host-preflight.sh`, actual Compose project, protected environment, routing override, tunnel, volume, row counts, checksums and previous digests. Preserve Access controls and the separate tunnel. Keep production isolated. Check image digests for API/worker, web and PostgreSQL 17. Set the matching API `APP_REVISION`. Run `node --env-file="$MATLAO_ENV_FILE" scripts/check-env.mjs --publishing` with the protected absolute path. It validates configuration shape only.
2. **Recovery point.** Export the correct `MATLAO_ENV_FILE` and `MATLAO_COMPOSE_FILE` in the operator shell. Run `bash scripts/backup.sh "$BACKUP_DIR"` with a dedicated restricted directory. Verify the custom dump and SHA-256 sidecar, encrypt, transfer off host and retrieve a copy. Verify the retrieved hash independently. Run `bash scripts/restore-check.sh "$DUMP_PATH"` against the recovered dump after exporting the tested `POSTGRES_IMAGE`. Without that variable the helper defaults to `postgres:17-bookworm`. It counts migrations, accounts and posts inside a temporary network-isolated container and skips owners and ACLs. Separately prove role isolation, object versions, key recovery and authorized sample reads. Record elapsed time and data cutoff. The December 10 seven-migration drill cannot certify later schema changes.
3. **Deploy and observe.** Retain the prior compatible configuration and pins. Follow [Compose dependencies](../../ops/compose.yml) through healthy PostgreSQL, successful migration/grants, API and worker, then web. Verify each running digest, volume, counts, hashes and readiness. The smoke script sends no Access credentials. Use an approved internal route that meets its origin requirements without changing ingress. An Access redirect leaves guest behavior unverified. Check actual login, media, review, recovery and two-person isolation separately. Preserve existing publications and sessions. [Granting staff access](../../scripts/grant-review-role.mjs) changes data and requires a verified local identity and explicit operator approval.
4. **Maintain or roll back.** Watch error rates, restarts, disk, connection pressure, queue age, pending uploads, reports and backup freshness. Pause rollout on unauthorized access, missing data or privacy regressions. Restore the previous compatible application images and routing together, preserve additive migrations and newer writes, then repeat checks. Never restore a dump over live data, prune volumes or reverse migrations as routine rollback. Record results, outstanding gates and rollback references in the tracker.

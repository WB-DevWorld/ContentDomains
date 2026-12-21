# Development guide

Procedures in this file were read from the repository on 11 December 2026. This audit did not run `pnpm install`, `pnpm verify`, Docker, or a browser. Where a command is the documented way to work, it is labeled. Do not tell a later reader that it passed unless you ran it.

## Prerequisites

- Node 24. Root `package.json` allows `>=24 <25`. `.node-version` contains `24`.
- pnpm 11.25.0 via Corepack (`packageManager` field).
- PostgreSQL 17 when you need a real server. `ops/compose.local.yml` publishes `127.0.0.1:54329` and is only a local database, not the staging stack.
- ffmpeg and ffprobe on the PATH if you run the worker outside Docker. The API image installs ffmpeg. This audit did not check the developer machine.
- An approved AccessLobby development client if you need a real sign-in. Do not point a laptop at the staging client to skip its callback rules (`README.md` and `apps/api/src/auth/README.md`).

There is no ESLint or Prettier step.

## Install

From the repository root:

```bash
corepack enable
pnpm install --frozen-lockfile
```

The workspace is `apps/*` only. `references/prototypes` has its own lockfiles. Do not `pnpm install` inside a prototype as if it were this app, and do not upgrade the root lockfile to match a prototype. v10's dependency declarations were recorded as unchanged from v8. Leave them frozen unless an integration owner is changing dependencies.

Copy `.env.example` to an untracked env file. `.gitignore` ignores `.env` and `.env.*` except `.env.example`. Never commit populated values.

## Environment names

Values belong in the secret store. Names below are the contract.

Required to boot the API process: `APP_ORIGIN`, `DATABASE_URL`.

Required before login, signup, or any authenticated call that has a cookie: `AUTH_MODE=accesslobby`, `NODE_ENV` of `production`, `development`, or `test`, `ACCESSLOBBY_ISSUER`, `ACCESSLOBBY_API_URL`, `ACCESSLOBBY_CLIENT_ID`, `AUTH_ENCRYPTION_KEY` (canonical base64 of 32 bytes).

`ACCESSLOBBY_CLIENT_SECRET` only if the client is confidential. The recorded staging client is public PKCE and has no secret.

Required together for storage calls: `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_ACCESS_KEY_ID`, `B2_SECRET_ACCESS_KEY`. Production endpoint must be `https:`.

Required for third-party attachment quotas, or the API returns 503: `MATLAO_ATTACHMENT_LIMIT_PLUS`, `MATLAO_ATTACHMENT_LIMIT_PRO`, `MATLAO_ATTACHMENT_LIMIT_MAX`, `MATLAO_ATTACHMENT_LIMIT_ULTRA`. Example file sets them to 0.

Database role passwords, used by Compose and `ops/init-database.sh`: `POSTGRES_PASSWORD`, `MATLAO_MIGRATOR_PASSWORD`, `MATLAO_RUNTIME_PASSWORD`, plus `MIGRATION_DATABASE_URL`. Three different passwords. The runtime URL is what the API uses. The migrator URL is what migrations and `scripts/grant-review-role.mjs` use.

Optional with defaults in code:

| Name | Default |
| --- | --- |
| `PORT` | `3001` |
| `APP_REVISION` | `development` |
| `SESSION_LIFETIME_SECONDS` | `3600` (integer 60–3600) |
| `ACCESSLOBBY_SESSION_RENEWAL_ENABLED` | `false` |
| `MEDIA_STORAGE_QUOTA_BYTES` | `1073741824` |
| `WORKER_POLL_MS` | `2000` (worker clamps 250–10000) |

Web build:

| Name | Role |
| --- | --- |
| `NEXT_PUBLIC_MATLAO_MODE` | `connected` or `preview`. Connected is the default. |
| `INTERNAL_API_ORIGIN` | Origin only, no path, user, query, or hash. Baked into the Next image. |
| `MATLAO_INDEXING_ENABLED` | Must be the string `true` before the connected root robots allow indexing. |

`scripts/check-env.mjs` prints missing names. It does not print values. `--publishing` also requires the five `B2_*` names. It does not require the client secret.

`AUTH_MODE=disabled` is what CI sets so the API can boot without a provider. Anonymous `GET /api/auth/me` returns 401. Login returns 503. It is not a local user.

## Local database

Documented command:

```bash
docker compose -f ops/compose.local.yml up -d
```

That file is a single Postgres 17 container for `matlao_test`, not the role-isolated staging Compose. Staging role setup is `ops/init-database.sh` against an empty volume, then `ops/migrate-and-grant.mjs`.

Build the API before migrating, because the migrate script runs compiled JavaScript:

```bash
pnpm --filter @matlao/api build
node --env-file=.env apps/api/dist/migrate.js
```

On this Windows checkout, migration files are CRLF on disk and LF in git. `migrate.ts` hashes the working-tree text. CI and the recorded staging checksums are the LF git bytes. Do not run this migrate against the staging database from a CRLF tree. For a brand-new local database, the checksums you store will not match a later Linux apply of the same commit. Prefer WSL or a container that reads the git blobs as LF. This limitation was verified by hashing `0009_post_drafts.sql` on 11 December 2026. There is no `.gitattributes` to force LF.

`ops/migrate-and-grant.mjs` is the staging path: it expects the migrator login, runs `apps/api/dist/migrate.js`, then grants the runtime role. Use it when you are simulating the real role split. Running `migrate.js` alone on a superuser does not prove the grants.

## Run locally

Documented in root `README.md`. Not re-run in this audit.

```bash
# API, after migrate, with a real env file
node --env-file=.env apps/api/dist/main.js

# worker, second terminal
node --env-file=.env apps/api/dist/worker.js

# web, third terminal
# PowerShell:
$env:INTERNAL_API_ORIGIN = "http://127.0.0.1:3001"
pnpm dev:web
```

Local `APP_ORIGIN` should be `http://localhost:3000` and `NODE_ENV=development` when you are actually signing in. The web dev server and the API origin must agree, because CSRF checks `Origin`.

Root scripts:

| Script | Effect |
| --- | --- |
| `pnpm dev:web` | `next dev` for `matlao-social-pwa` |
| `pnpm dev:api` | Builds the API, then `node --watch dist/main.js` |
| `pnpm worker` | `node dist/worker.js` |
| `pnpm db:migrate` | `node dist/migrate.js` via the API package. Requires a prior build and `DATABASE_URL`. |
| `pnpm verify` | Test, then build, then typecheck, for API and web |

`apps/web` `dev` does not set `INTERNAL_API_ORIGIN`. Set it in the environment or rewrites go to `http://matlao-api:3001`, which exists only on the Compose network.

Preview build, only for the demonstration:

```bash
pnpm --filter matlao-social-pwa build:preview
```

Do not serve that output on the staging or production origin.

## Test

API (`apps/api/package.json`): `pnpm build && node --experimental-strip-types --test test/*.test.ts`.

Web: `node --experimental-strip-types --test tests/*.test.ts`.

CI (`.github/workflows/verify.yml`), on pull requests, on push to `main`, and on manual dispatch. Push to `feat/production-foundation` does not start it.

1. `pnpm verify` with `AUTH_MODE=disabled` and `NEXT_PUBLIC_MATLAO_MODE=connected`.
2. Postgres 17 service. `ops/init-database.sh` inside the container.
3. `ops/migrate-and-grant.mjs` twice.
4. `ops/check-database-roles.mjs` and `scripts/database-acceptance.mjs`.
5. Start `apps/api/dist/main.js` and `scripts/smoke.mjs http://localhost:3001 --api-only --expect-revision <sha>`.
6. Build API and web images. Web image is loaded and `scripts/check-container-routing.sh` checks DNS to `matlao-api`.
7. On `main` only, push `ghcr.io/wb-devworld/matlao-api` and `matlao-web` tagged with the commit SHA.

The workflow file contains disposable fixture passwords. They are not staging secrets. Do not reuse them outside CI, and do not copy them into new docs.

API tests do not boot `main.ts`. Several use PGlite and apply only a subset of migrations. A green API test file can miss `0005`, `0006`, or `0007`. The CI Postgres step is the one that applies every file.

Web tests mix connected contract tests and preview store tests. Read the filename. `accounts.test.ts` and `commerce-journeys.test.ts` are preview. `connected-contracts.test.ts` and `upload-recovery.test.ts` are connected rules. Passing preview tests does not accept staging.

## Debug

- API logs: Nest is limited to `error` and `warn`. The error filter writes `Request failed (status)` for HTTP 500 and does not print the exception text to the client. Look at the worker and API stderr on the host, not at the browser body.
- `GET /api/health/live` shows `revision`. `GET /api/health/ready` is 503 until every migration file is applied.
- Session problems: confirm `APP_ORIGIN` matches the browser origin exactly, including scheme and host. CSRF failures return a message about reloading. A 401 on any API call other than `/api/auth/me` fires `matlao:session-expired` in the browser.
- Upload problems: the PUT is cross-origin to B2. CORS for staging is described by `ops/b2-cors.staging.json` (origin `https://staging.matlao.com`, methods PUT, GET, HEAD). Browser cookies are not sent. A 403 on PUT is a storage policy or signature problem, not a Matlao CSRF problem.
- Draft conflicts: HTTP 409 `draft_conflict` includes the current draft. The client must not overwrite the user's newer typing (`draft-state.ts`).
- Worker silence: a `blocked` job is not retried. Check `jobs.last_error` and `jobs.status` in the database with the runtime role's read access. Do not print sealed token columns.
- Do not log `DATABASE_URL`, `AUTH_ENCRYPTION_KEY`, session cookies, or signed URLs.

`apps/web/AGENTS.md` says this Next.js 16.4.6 differs from older training data and points at `node_modules/next/dist/docs/` under `apps/web`. Read that before changing Next APIs. This audit did not read those Next docs.

## Deploy

There is no automated staging deploy in CI. The operator procedure is `docs/OPERATIONS.md`. Summary, not a claim that this audit performed it:

1. Pin image digests. Do not deploy a floating tag.
2. Take a backup with `scripts/backup.sh` before a mutation. Mode 700 directory and a SHA-256 sidecar.
3. Prove restore with `scripts/restore-check.sh` into a disposable container on `--network none`. That script must not point at the live database.
4. Apply migrations with `ops/migrate-and-grant.mjs` before the new API and worker.
5. Confirm `/api/health/ready` returns the expected `APP_REVISION`.
6. Smoke `https://staging.matlao.com` is only the listener, the database, and the anonymous boundary.
7. Roll back by starting the previous image pair. Leave additive migrations and their rows in place.

Current operator-reported pair and the rollback pair are in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and the setup record. `7cc059f` is a docs commit and is not the deployed source. The uncommitted Explore diff is not an image.

Production is a separate qualification. The staging registry address `<local-registry>` is not the production registry.

`scripts/host-preflight.sh` is read-only inventory. `scripts/grant-review-role.mjs` writes a staff row. Do not run it to "see what happens".

Windows SSH aliases are in `docs/WINDOWS-SSH.md`. The recorded commands use the administrator account named in the private operator record and a key on the operator's machine. This audit did not open a session. Do not invent an `ubuntu` user.

## Conventions

- TypeScript, strict mode, NodeNext on the API. Web path alias `@/*` to `./src`.
- Connected UI calls `api()` with a path. Do not add a second fetch wrapper that omits CSRF.
- Server authority for plan, staff, ownership, and privacy. The client explains; it does not decide.
- Preview code stays under preview routes or behind `isPreview`. Shared presentation such as `RichText` may be imported by connected Studio. Do not import `useActor` or preview stores into a connected data path.
- New SQL is the next number, `0010_something.sql`. Never edit `0001` through `0009` after they are applied.
- Idempotent creates take a client request id and a fingerprint.
- Errors that members can fix are 4xx with a clear message. Unexpected failures stay on the generic 500 body.
- Commit style on this branch is a sentence about why: "Restore the media frame, route-aware sign-in, and account drafts."
- One lane does not edit another lane's files. Root lockfile and migrations have one owner.
- Report the commit, the tests that ran, the staging evidence, and the blockers. Do not hide a failed check.
- Update `cursor-handoff/` when behavior, decisions, or the deployed pin change. See [AI_HANDOFF_INSTRUCTIONS.md](AI_HANDOFF_INSTRUCTIONS.md).

## Browser verification

For a UI change, the project rule is to exercise the flow: click, type, submit, and check the other pages that share the state. A single screenshot is not enough. Connected checks need a real session or an explicit guest path. Fixture identities do not count.

This handoff did not open a browser. Staging guest measurements of the Hair card (frame sizes at 1440, 834, and 390 widths) are operator-reported in the setup record. Member draft and Explore-after-this-diff were not part of that report.

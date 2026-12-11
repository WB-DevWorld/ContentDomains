# Matlao — production foundation

## Continue work

Start with [AGENTS.md](AGENTS.md), then the [master memory](docs/handoff/README.md),
[implementation status](docs/handoff/IMPLEMENTATION_STATUS.md) and [decisions](docs/handoff/DECISIONS_LOG.md), in that order.
Read and update the same files on the working branch. The [next-agent handoff](docs/handoff/README.md#mandatory-instructions-for-the-next-ai-agent)
is ready to paste into a fresh session.

Matlao is a social PWA for sharing visual inspiration, conversation and local
discovery. Anyone can participate. Hair is the first content domain.

The connected foundation originated from the reviewed Next.js v4 prototype.
The latest cumulative frontend reference is v10. The v8 shell was committed
earlier; v10 is retained for bounded connected integration. The owner clarified
that the previous frontend exclusion was limited to that earlier prompt. **This is an integration candidate, not evidence of a live production
deployment.** The production gate is documented in [Launch status](docs/LAUNCH-STATUS.md).

## Engineering guides

- [Project handoff and acceptance plan](docs/handoff/PROJECT_HANDOFF.md)
- [Engineering guide](docs/handoff/IMPLEMENTATION_GUIDE.md) and [operating guide](docs/handoff/OPERATING_GUIDE.md)

- [Cursor audit handoff](cursor-handoff/README.md) — dated 11 December audit; the living memory is [docs/handoff](docs/handoff/README.md)
- [Cursor deployment handoff](docs/CURSOR-HANDOFF.md)
- [Continue from the current staging state](docs/STAGING-NEXT-STEPS.md)
- [Latest v10 prototype and connected integration map](docs/PROTOTYPE-V10-INTEGRATION.md)
- [API contract](docs/API-CONTRACT.md)
- [Architecture and scope](docs/ARCHITECTURE.md)
- [Validation evidence and limits](docs/VALIDATION.md)
- [Operations, backup and release](docs/OPERATIONS.md)
- [Windows SSH access](docs/WINDOWS-SSH.md)
- [AccessLobby integration](apps/api/src/auth/README.md)

## Layout

| Path | Responsibility |
| --- | --- |
| apps/web | Existing visual frontend; connected mode is the default |
| apps/api | NestJS application, PostgreSQL migrations and durable worker |
| ops | Separate API/worker and Next.js containers; isolated Compose stack |
| scripts | Read-only host inventory, configuration checks, backup/restore and smoke checks |
| .github/workflows | Tests, real PostgreSQL migration checks, container builds and immutable release images |

## Development

Use Node 24 and the root pnpm workspace.

```bash
corepack enable
pnpm install --frozen-lockfile
pnpm verify
docker compose -f ops/compose.local.yml up -d
```

Copy .env.example into a protected, untracked local environment file; use the
local database connection from ops/compose.local.yml. Build the API before
running migrations. Start the API and worker with that environment loaded.
Local development uses NODE_ENV=development and APP_ORIGIN=http://localhost:3000.
Use AUTH_MODE=disabled until an approved local callback registration exists;
do not repurpose the staging client to bypass its registered callback checks.
For the web development process set INTERNAL_API_ORIGIN=http://localhost:3001.
AccessLobby settings must come from an approved development/staging client.

```bash
pnpm --filter @matlao/api build
node --env-file=.env apps/api/dist/migrate.js
node --env-file=.env apps/api/dist/main.js
# In another terminal:
node --env-file=.env apps/api/dist/worker.js
# In another terminal, with INTERNAL_API_ORIGIN set:
pnpm dev:web
```

A missing identity provider or B2 configuration makes the corresponding operation
unavailable; no browser-local account, admin role or payment is substituted.

## Preview is a separate mode

The original demonstration remains available explicitly through
NEXT_PUBLIC_MATLAO_MODE=preview. It uses sample data and browser-local state.
Connected builds use a Next.js server and reject unsupported preview routes.
Never use preview mode for the public production domain or call preview actions
real account creation, publication, storage, moderation or payment.

## Delivery intent

The original 11 December 2026 target for a controlled release remains subject to
actual deployment and acceptance evidence. AccessLobby, B2, DNS, real signup,
backups and a restore drill must pass before opening the corresponding journey.
Paid plans, official checkout and promotion guarantees are not sold by this
foundation. Keep these disabled until their independent money and fulfilment
gates pass.


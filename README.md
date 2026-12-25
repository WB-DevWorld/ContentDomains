# Matlao

Matlao is a social web app for sharing visual ideas. People post photos or video, explain them in their own voice, and others find the products and services nearby that make the idea real. Hair is the first subject. Anyone can take part.

It is live at [matlao.com](https://matlao.com) for invited members. What works today, and what is still being tested, is in the [launch status](https://github.com/WB-DevWorld/ContentDomains/issues/264).

**Everything known about Matlao starts at the [knowledge index](PROJECT_KNOWLEDGE_INDEX.md).** To change something, read [Contributing](CONTRIBUTING.md). AI agents start with [AGENTS.md](AGENTS.md), then the [shared memory](docs/handoff/README.md#mandatory-instructions-for-the-next-ai-agent).

## How it is put together

```mermaid
flowchart LR
  person([Member]) --> web["Web app<br/>Next.js"]
  web --> api["API<br/>NestJS"]
  api --> db[(PostgreSQL)]
  worker["Worker<br/>media, articles, notices"] --> db
  api --> files["Private files<br/>Backblaze B2"]
  worker --> files
  api --> partners["AccessLobby sign-in<br/>Medusa shop · Paystack"]
```

| Folder | What it holds |
| --- | --- |
| `apps/web` | The web app members and staff use. It installs like an app on a phone |
| `apps/api` | The API, the background worker and the database migrations |
| `ops` | Container images, Compose files, database logins and server timers |
| `scripts` | Release, backup, checking and documentation tools |
| `docs` | The documents, listed in the [index](PROJECT_KNOWLEDGE_INDEX.md) |
| `integrations` | A small plugin for the older WooCommerce shop |
| `references`, `cursor-handoff` | Earlier prototypes and a dated audit, kept as history |

## Quick start

You need Node 24, Docker, and `ffmpeg` for uploads and some tests. No key or account is needed.

```bash
corepack enable
pnpm install --frozen-lockfile
docker compose -f ops/compose.local.yml up -d
pnpm --filter @matlao/api build
```

Create a file called `.env` in the main folder. Git ignores it. The password is the one written in `ops/compose.local.yml`, which only works on your own computer.

```dotenv
NODE_ENV=development
APP_ORIGIN=http://localhost:3000
DATABASE_URL=postgresql://matlao:local-development-only@127.0.0.1:54329/matlao_test
AUTH_MODE=disabled
```

Then start each part, the last three in windows of their own:

```bash
node --env-file=.env apps/api/dist/migrate.js
node --env-file=.env apps/api/dist/main.js
node --env-file=.env apps/api/dist/worker.js
INTERNAL_API_ORIGIN=http://127.0.0.1:3001 pnpm dev:web
```

Open `http://localhost:3000`. You see Matlao as a signed-out visitor, with no posts. Sign-in, uploads, payments and AI need their own settings ([list](docs/reference/SETTINGS.md), [how to add them](docs/handoff/OPERATING_GUIDE.md#enable-only-the-integrations-under-test)). Without them the feature says it is unavailable. Nothing is imitated in the browser: there is no preview mode (M-016).

`pnpm dev:web` rewrites `apps/web/AGENTS.md` and `apps/web/next-env.d.ts`. Do not commit those two changes.

## Check your work

```bash
pnpm verify                          # API and web tests, builds and types
node --test scripts/test/*.test.mjs  # release, approval and document rules
```

Changes reach staging by themselves after they are merged. Each release to matlao.com needs the owner's approval of one exact commit ([delivery](docs/DELIVERY.md)).

## Security

This repository is public. Never commit a key, a server address or anybody's personal details ([security policy](docs/SECURITY.md)). Report a vulnerability by email as described there, not in an issue.

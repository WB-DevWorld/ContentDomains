# Project overview

Evidence classes are defined in [README.md](README.md). Stack versions below were read from manifests on 11 December 2026.

## What it does

Matlao is a social product for people to share visual work, a separate spoken narration, and a fine locality, then talk about that work. The first domain is Hair. A post is not public when the member submits it. A staff reviewer checks the source, writes or confirms a transcript and a grounded article of at least 300 words, and publishes it.

The connected application is the production path. A separate preview build keeps the original demonstration: sample people, browser-local posts, and simulated commerce. Preview is not an account system.

## Problem it is solving

The repository is the production foundation for an existing visual prototype. The prototype proved screens and local behavior. It did not prove identity, durable storage, real billing, or live publication. This workspace adds:

- AccessLobby sign-in for personal accounts
- PostgreSQL ownership of posts, places, media references, enquiries, and jobs
- Private object storage and a worker that makes safe renditions
- Human editorial review
- A connected Next.js UI that calls those APIs

Peer products (shop, DonLoft storage, FLAIROC) stay outside Matlao until their own gates pass. Matlao must remain useful if those peers are unfinished.

## Users and workflows

| Person | What the code supports | What has been accepted on staging |
| --- | --- | --- |
| Guest | Read published Hair posts, comments, public collections, profiles, and search. Sign-in and sign-up links stay visible. | Operator-reported: a guest already through Cloudflare Access saw the Hair card and route-aware sign-in links. |
| Member | Sign in, upload media, keep one studio draft, submit a Hair post, follow, like, save, comment, report, enquire. | One personal Free owner. Repeat login, local sign-out, API restart, uploads, and one reviewed publication are operator-reported. Draft save/reload on the live account was not run. Likes, saves, comments, and follows were not accepted as member journeys. |
| Second member | Foreign-library denial, private-source exclusion, enquiry or report. | Not done. Needs a new verified AccessLobby identity and an explicit Access allow. Do not share the first member's login or widen the policy to a domain. |
| Staff reviewer | Queue, source read, publish, remove, resolve reports, approve fine places. | Osu was approved and one Hair post was published. The grant itself is operator-provisioned. There is no self-serve staff API. |
| Operator | Migrations, images, backups, tunnel, secrets. | Staging ingress and the first publication are recorded. Production is not. |

Organization accounts exist in the schema and are rejected at session load (`Organization sign-in is not enabled in this release` in `apps/api/src/auth/auth.service.ts`).

## Goals and scope

In scope for the current foundation:

- Personal Free accounts only, plan stored in the database, never taken from the browser
- Hair publishing with collection, approved fine locality, 1–4 visuals, separate narration, and rights confirmation
- Human review before a post is public
- Private media custody and public projection that omits private narration and private context
- Comments to three levels, reports, blocks, follows with a Free incoming-follow rule, likes, private saves
- Member offerings and participant-only enquiries
- Ranked feed modes `discover` (For you), `following`, and `surprise`
- One server draft per account

Out of scope until separate approval and live prerequisites exist:

- Paid plans, renewals, WooCommerce checkout, refunds, campaigns, impression settlement
- Automatic transcription, SEO keyword research, and AI-written articles
- Organization creation and publishing
- Content domains other than Hair
- Self-service media deletion, export, and garbage collection
- Provider approval of third-party attachments (rows stay `pending_review`; default quotas in `.env.example` are 0)
- PWA offline caching in connected mode
- Production host `49.13.152.39`

Prices, quotas, and cleanup terms in older blueprints are proposals. `AGENTS.md` says the latest explicit user decision wins. Do not turn a proposal into a checkout.

## Requirements that the code enforces

Verified from `apps/api/src/content/content.policy.ts`, `media-policy.ts`, and related services:

- Narration minimum 60 seconds, or 30 seconds on Ultra. Maximum stored narration duration is 300 seconds. Post video maximum is 60 seconds.
- Private narration requires plan Pro, Max, or Ultra.
- Reusing audio that was private, as public audio, requires an explicit consent flag.
- Upload cap 64 MiB. Default library quota 1 GiB (`MEDIA_STORAGE_QUOTA_BYTES`, default 1073741824), counting failed rows until a cleanup that is not implemented removes them.
- Article at review time: plain text, at least 300 word-like segments, and three review checkboxes all true.
- Free accounts can receive a new follower only after they themselves follow at least 20 accounts, unless a 72-hour grace row exists. Existing followers are kept. Unfollow does not delete other people's follows.
- One own product or service per post. Products do not attach to someone else's post.
- Comments store depth 1–3. A reply to a depth-3 comment stays at depth 3 and records `reply_to_id`.
- Idempotency: repeating the same client request id returns the same row; a different body under the same id is a conflict.
- `commerce`, `promotions`, and `organizationManagement` are hard-coded `false` on `GET /api/auth/me`.

## Intended workflows

1. Member opens `/api/auth/login` or `/api/auth/signup`, completes AccessLobby, and returns with an HttpOnly session cookie.
2. Member uploads into a private library. The worker copies the original to an immutable key and writes a rendition.
3. Member fills Studio (collection, fine place, visuals, narration, rights). The server keeps one draft in `post_drafts`. Submit creates a post in `processing` and a `publish-post` job.
4. The worker waits until media is `ready`, then sets `needs_review`. It does not invent a transcript or article.
5. Staff reads the source, supplies transcript and article, and publishes. The author gets a notification.
6. Other people see the public post, public transcript, and article. Private context and private narration stay with the owner.
7. Another member may comment, follow, like, save, report, or enquire about an eligible offering.

Full reload still drops unsent form text and `File` objects. Server reservations and the saved draft survive. Online renewal of the provider session is implemented and defaults off. Staging sessions have been observed at about five minutes because the provider lifetime is shorter than the one-hour local cap.

## Technology stack

Verified from `package.json`, `apps/api/package.json`, `apps/web/package.json`, `.node-version`, and Dockerfiles.

| Piece | Choice |
| --- | --- |
| Language | TypeScript 5.9.3 |
| Runtime | Node 24 (`.node-version` is `24`; root engines `>=24 <25`) |
| Package manager | pnpm 11.25.0, workspace `apps/*` only |
| Web | Next.js 16.4.6, React 19.3.1. Connected output is `standalone`. Preview output is static `export`. |
| API | NestJS 12.6.3 on Express 5.3.0. Global prefix `api`. Default port 3001. |
| Database | PostgreSQL 17 (`postgres:17-bookworm`). SQL migrations are the schema. `pg` 8.23.1. |
| ORM | `drizzle-orm` 0.45.4 is constructed in `DatabaseService` and has no other readers. Queries are raw SQL. |
| Identity | AccessLobby OIDC, authorization code + PKCE S256, library `jose` 6.2.19 |
| Objects | S3-compatible client `@aws-sdk/client-s3` 3.922.x against Backblaze B2 |
| Media tools | `ffmpeg` and `ffprobe` on the API image |
| Tests | Node's built-in test runner. API integration tests can use `@electric-sql/pglite`. CI also runs Postgres 17. |
| Lint / format | No ESLint or Prettier config in the workspace manifests |
| CI | `.github/workflows/verify.yml`. Image publish runs only on push to `main`. |
| Prototypes | `references/prototypes/v7`, `v8`, `v10`. Outside the pnpm workspace and outside Docker. v10 is the current UI reference. There is no v9 tree. |

## Repository map

| Path | Role |
| --- | --- |
| `apps/api` | HTTP API, worker, migrations, API tests |
| `apps/web` | Next.js app: connected UI and preview UI |
| `ops` | Compose, Dockerfiles, database bootstrap, grants, B2 CORS sample |
| `scripts` | Env check, smoke, backup, restore-check, host preflight, role grant |
| `docs` | Operator and product records, plus this `handoff/` folder |
| `references/prototypes` | Frozen prototype trees and manifests |
| `.github/workflows/verify.yml` | Verify, container build, optional GHCR publish |

Root `README.md` is the human entry. It still says the release target is 11 December 2026 and that this tree is an integration candidate, not proof of a live production deployment.

## Users of the documentation

- The next coding agent uses this folder plus `AGENTS.md`.
- The operator uses `docs/STAGING-SETUP-RECORD-2026-12-09.md` and `docs/OPERATIONS.md` for hosts.
- Prototype visual intent lives in `references/prototypes/v10` and `docs/PROTOTYPE-V10-INTEGRATION.md`.

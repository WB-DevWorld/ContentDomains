# Production launch assessment and 48-hour plan · 12 December 2026

Owner instruction, 12 December 2026 (Accra): take technical ownership and deliver "a usable Matlao production platform within 48 hours, supported by a sustainable CI/CD ecosystem", without compromising production safety.

Evidence labels: **repo** (checked in this repository), **live read-only** (server inventory run from the owner's PC on 12 December, nothing changed), **not checked**.

## What Matlao is

The brief mentions bench, DocTypes and Redis workers. Those are Frappe/ERPNext concepts and do not apply here. Matlao is:

| Part | Technology | Where |
| --- | --- | --- |
| Web | Next.js 16, static export, PWA | `apps/web` |
| API | NestJS, raw PostgreSQL | `apps/api` |
| Worker | Node process in the API image (media processing, article jobs) | `apps/api/src/worker.ts` |
| Database | PostgreSQL 17, versioned SQL migrations 0001–0027 on main | `apps/api/migrations` |
| Media | Private Backblaze B2 bucket, signed URLs | `apps/api/src/media.ts` |
| Sign-in | AccessLobby (the only identity authority) | AGENTS.md |
| Shop | Separate headless WordPress/WooCommerce sites, not called by Matlao code today | outside this repo |

Commerce stays off (AGENTS.md: prices unapproved, M-017). WooCommerce is therefore **not** on the first launch path; securing both shop backends follows the 9 December access review as a separate milestone.

## Earlier decisions this plan follows

The project files and repository memory already settle most launch questions. This plan reuses them instead of asking again.

| Decision | Source |
| --- | --- |
| Launch a usable Matlao slice with replaceable interim services, then move one capability at a time to the peer apps. Do not wait for the whole peer suite. | Owner's 8 December revision, recorded in the Blueprint and Ecosystem Audit |
| AccessLobby is the only identity authority; Matlao keeps its own sessions and per-record permissions. | AGENTS.md; Blueprint audit |
| Staging is `staging.matlao.com` with shop `staging-headless.matlao.com`; production is `matlao.com` with shop `headless.matlao.com`. Staging never points at the production shop. | Headless WooCommerce Access Review, 9 Dec; OPERATIONS.md |
| WooCommerce is the interim official catalogue and order authority in its own database; member offerings stay separate from the official shop; FLAIROC stays external. Checkout, billing and promotions stay off until approved. | Product and Commercial Design v2; Blueprint audit; M-017 |
| Both WooCommerce backends get the same headless security baseline (Access on admin, service identity for APIs, narrow payment callbacks), qualified on staging first. | Headless WooCommerce Access Review; Secure Headless WordPress |
| Launch gates still open: self-service registration and email verification, provider logout and revocation, narrower B2 runtime key, moderation and support, terms and privacy, monitoring and an accountable operator. | LAUNCH-STATUS.md; Matlao Handoff 11 Dec |
| Seed 50–100 staff-managed accounts with 5–20 curated Hair image posts each, clearly labelled; no seed videos or member offerings. | Blueprint audit; M-020, M-029 |
| The original delivery plan named Thursday 17 December 2026 as the first accepted user release. | Peers Apps MVP Master Plan, 7 Dec |
| Commerce runs through CommerceEngine (Medusa) in the longer term; WooCommerce is interim. Not on this launch path. | CommerceEngine Backend Connection |

## Current state

| Area | Finding | Evidence |
| --- | --- | --- |
| Staging host | Separate server. Ubuntu 24.04, 4 CPU, 15 GiB RAM, 23 GB disk free. Dokploy + Traefik. | live read-only |
| Staging app | Compose project `matlao`: web, api, worker, postgres, Cloudflare tunnel. Running commit `3b7a9d7` (owner profile), 10 migrations applied. Behind Cloudflare Access. | live read-only |
| Staging backups | 9 dumps 9–11 Dec in the app folder; last two have no checksum; an encrypted bundle sits next to its key; no scheduled backup found. Dump size fell from 185 KB to 116 KB on 11 Dec, not yet explained. No restore tested today. | live read-only |
| Production host | Separate server. Ubuntu 24.04, 4 CPU, 15 GiB RAM, 36 GB disk free. Also runs ToolTrack, Chatwoot, two ERPNext/Frappe stacks, Nextcloud, POII staging and an AccessLobby project. **No Matlao deployment exists.** | live read-only |
| Production backups | Dokploy's nightly backup failed at 00:00 on 12 Dec (storage upload refused, 403). Its log prints the storage key in plain text. | live read-only |
| matlao.com | Cloudflare → "404 page not found". | live read-only |
| AccessLobby for production | The production server runs only the AccessLobby identity service and databases (project named `accesslobbystaging`); its web, API and gateway are not there. | live read-only |
| CI | `verify.yml`: install, lint/typecheck/tests, real PostgreSQL migrations and grants, API smoke, container builds and routing check, GHCR publish on main. `project-memory.yml` checks the memory files. | repo |
| CD | None. Staging releases were done by hand from source folders on the server. | repo + live read-only |
| Main vs staging | Main has migrations 0011–0027 and two days of merged features that staging does not run. | repo |

## Launch blockers, in order

1. **Production sign-in.** Matlao cannot accept public users until an AccessLobby production realm with self sign-up, email verification and password reset is live and Matlao is registered there. That is AccessLobby work.
2. **Production recovery.** Production's nightly backup is failing. Nothing should be added to that server until it works again.
3. **Staging is two days behind main.** Migrations 0011–0027 have never run on a real staging database.
4. **No automated deployment.** Every release is a manual, multi-step procedure.
5. **Production secrets.** A production environment file, a separate B2 bucket and runtime key, and a Cloudflare route are needed. The owner or operator creates the secrets; Claude never handles them.

## 48-hour plan

Times are Accra (UTC). Each step is reversible unless marked **approval**.

| When | Step | Done when |
| --- | --- | --- |
| Sat 12 Dec, afternoon | Explain the smaller staging dump; take a fresh checksummed staging backup; restore it into a disposable container. | Restore check prints migrations, accounts and posts. |
| Sat 12 Dec, evening | Release current main to staging (backup first, migrations 0011–0027, smoke test, previous images kept for rollback). | Health, readiness, revision and smoke pass on staging; owner signs in. |
| Sat 12 Dec, evening | Add a staging deployment workflow (GitHub Actions → staging over SSH with a deploy-only key, or a pull-based script on the host) and a nightly checksummed backup with off-host copy. | A merge to main reaches staging by itself and is smoke-tested. |
| Sun 13 Dec | **Approval:** fix production's backup (owner rotates the storage key); confirm which AccessLobby serves production. | Backup succeeds once and is retrieved. |
| Sun 13 Dec | **Approval:** first production deployment as an isolated Compose project (internal network, no host ports, Traefik route, separate database volume, separate B2 bucket). Invite-only behind Cloudflare Access until sign-in is live. | Smoke tests pass on matlao.com; backup and restore check pass. |
| Sun–Mon | Terms, privacy and support pages; error alerts and uptime checks; seeded curated accounts on production (M-029 import). | Pages live; an alert reaches the owner. |
| Mon 14 Dec | Open matlao.com publicly once AccessLobby production sign-up is live; production smoke and a real sign-in. | A new person signs up, signs in, uploads and publishes. |

If AccessLobby production is not ready by Monday, the honest milestone is an invite-only production release on matlao.com, not a public one.

## Branching and release rules (in force now)

- `main` is the release branch. Feature work happens on `feat/…`, `fix/…` and `docs/…` branches and reaches `main` through pull requests that pass CI.
- Every image is traceable to its commit (`APP_REVISION`, GHCR digest recorded by CI).
- Staging receives every merge to `main`. Production receives the same image digests after staging passes, only with the owner's approval.
- Migrations are additive (expand and contract). Applied migrations are never edited.
- Rollback = previous image digests plus, if a migration is not backward compatible, the pre-release backup. Rollback is only claimed after it has been rehearsed.

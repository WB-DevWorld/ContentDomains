# Validation record — 9 December 2026

> **HISTORICAL.** Tests of 9 December 2026. For what is tested now read [Contributing](../CONTRIBUTING.md#tests) and the [implementation status](handoff/IMPLEMENTATION_STATUS.md).

This record distinguishes local verification from external operational acceptance.
It does not certify an installed production release.

| Check | Evidence |
| --- | --- |
| Backend suite | 63 passing tests, zero failures/skips, including signed local issuer JWTs and isolated PGlite databases with actual migrations |
| Frontend suite | 69 passing tests: 61 preserved prototype tests and eight connected contract/state/error/upload/comment tests |
| API TypeScript build | Passed |
| Connected Next.js production build | Passed; standalone entry point is apps/web/.next/standalone/apps/web/server.js |
| Independent web TypeScript | Passed |
| Explicit preview preservation (historical; preview removed by M-016) | Export verified: 45 HTML entry points, 150 local linked paths, 12 recorded examples |
| Standalone HTTP checks | Unsupported legacy admin/shop/plans/promote/look/views/review surfaces returned 404; Studio returned private,no-store; post view retained noindex |
| Real local media commands | WebP, 60.948-second MP3 and six-second silent MP4 were probed, converted and fully decoded successfully with FFmpeg 7.1.6 |
| Shell/YAML structure | Checked locally; production container runtime still requires CI/staging evidence |
| Pinned workflow actions | All six referenced commits resolved in their official upstream repositories |

## What the backend tests establish

They exercise AccessLobby code/PKCE/nonce/session validation against a controlled
issuer with actual RSA-signed tokens; admission denial and receipt requirements;
account creation/idempotency; current plan and staff capabilities; CSRF and
Origin; revocation and bounded outage grace; identity isolation even for equal
email addresses; encrypted stored capabilities; private media and source scopes;
storage quota/custody; finite dependency waits and stale worker fencing.

Content tests exercise required ownership, media, fine locality and rights,
private audio reuse consent, current plan/geography and blocks, member offerings,
three-level comments, persistent reports, enquiry participants and forged
post/offering associations. Review tests exercise authorization, source auditing,
concurrent publication, grounded-content attestation, notifications and removal.

These tests use simulated S3 operations. They are not a live Backblaze test.

## What is not verified here

- Live AccessLobby registration, email delivery, callback, admission, revocation
  or logout through Matlao's deployed HTTPS/proxy.
- Live B2 credentials, bucket privacy, browser CORS, upload and rendition access.
- Server resource availability, actual Dokploy domain configuration or deployment.
- Production database initialization/role grants, off-host backup or restore.
- Real-user/device end-to-end interactions or accessibility/performance.

A browser interaction pass was attempted but could not run: the Chromium launcher
exists without its referenced executable, and no Playwright browser is installed.
No browser screenshots or interactions are reported as successful.

Docker is unavailable in the workspace. The workflow is configured to apply
migrations and test role restrictions against a real PostgreSQL service, then
build both container images. Read the actual PR workflow result before calling
those remote checks successful. The current handoff remains a draft until its
deployment gates have evidence.

## Scope honesty

Current publication uses explicit human editorial review. No successful
automatic transcription, keyword research, AI article generation, billing,
official checkout, promotion fulfilment or full peer integration is claimed.
Connected post pages remain noindex until public SEO routes are qualified.


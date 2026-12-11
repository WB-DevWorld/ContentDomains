# Architecture

Verified from source on 11 December 2026 unless marked operator-reported. Product rules that predate the code are also in `docs/ARCHITECTURE.md` (decision date 9 December 2026). Where that file and the code disagree, the code is the behavior.

## System shape

One TypeScript workspace. Three processes share one PostgreSQL database:

```text
Browser
  |  HTTPS via Cloudflare Access + cloudflared (staging, operator-reported)
  v
Next.js web (port 3000)
  |  same-origin /api/* rewritten to INTERNAL_API_ORIGIN
  v
NestJS API (port 3001, prefix /api)
  |                \
  |                 \ presigned PUT / signed GET
  v                  v
PostgreSQL 17      Backblaze B2 (S3-compatible)
  ^
  |
Worker (same API image, node dist/worker.js, no port)
```

AccessLobby is a neighboring identity service. It is not in this repository. Matlao stores sealed tokens and a peer receipt. It does not collect passwords.

WooCommerce, DonLoft, and FLAIROC are future adapters. They are not called by `apps/api`.

Staging Compose (`ops/compose.yml`) publishes no host ports. Web joins external network `dokploy-network`. API is only on the internal network, alias `matlao-api`. The web image is built with `INTERNAL_API_ORIGIN=http://matlao-api:3001`.

## Processes

| Process | Entry | Notes |
| --- | --- | --- |
| API | `apps/api/src/main.ts` | Requires `APP_ORIGIN` (https in production). JSON body limit 128kb. Sets `nosniff`, `no-store`, `Referrer-Policy: same-origin`. Global `SafeErrorFilter`. Listens on `0.0.0.0` and `PORT` or 3001. No CORS middleware and no global auth guard. |
| Worker | `apps/api/src/worker.ts` | Polls `jobs`. Default poll 2000ms. Does not load auth config. Handles `process-media` and `publish-post` only. |
| Migrate | `apps/api/src/migrate.ts` | Advisory lock `1835627631`. Applies `apps/api/migrations/*.sql` in filename order. Stores SHA-256 of the UTF-8 file text. Refuses a changed already-applied file. |
| Web | `apps/web` Next server | Connected mode. Preview is a different build. |

`AppModule` (`apps/api/src/module.ts`) imports `DatabaseModule`, `HealthModule`, `AuthModule`, `ContentModule`, `MediaModule`, and `AdminModule`.

## Directory map

```text
apps/api/src/auth/          AccessLobby client, cookies, CSRF, sessions
apps/api/src/content/       Posts, feed, drafts, follows, offerings, enquiries
apps/api/src/admin/         Staff review and notifications
apps/api/src/media.ts       Upload reservation and signed reads
apps/api/src/media-policy.ts
apps/api/src/worker.ts
apps/api/src/database.ts    pg pool; drizzle instance is unused
apps/api/migrations/        0001 through 0009
apps/api/test/              9 files, 58 top-level test() calls
apps/web/src/app/           App Router pages
apps/web/src/features/connected/   Production UI
apps/web/src/features/      Preview and shared presentation (studio, feed, shop, account)
apps/web/tests/             24 files, 116 top-level test() calls
ops/                        Images and Compose
scripts/                    Host and smoke tools
references/prototypes/v10/  UI reference, not imported by the build
```

There is no `packages/` workspace and no `infra/` directory.

## Connected mode and preview mode

`apps/web/src/features/connected/mode.ts`: `isPreview` is true only when `NEXT_PUBLIC_MATLAO_MODE === "preview"`. Any other value, including unset, is connected. The value is inlined at build time.

`apps/web/src/app/layout.tsx` mounts `SessionProvider` and `features/connected/Shell` in connected mode. Preview mounts `components/Shell`, which includes the demo account chooser, plus `PwaState`.

`apps/web/next.config.ts`:

- Preview: `output: "export"`, then `apps/web/scripts/build-offline.mjs` writes `out/sw.js`.
- Connected: `output: "standalone"`. Rewrites send legacy prototype URLs to `/unavailable/`, which always 404s: `/admin`, `/discover-people`, `/listings`, `/look`, `/maker`, `/makers`, `/plans`, `/promote`, `/views`, `/review`.
- `/shop/` is a real connected route. It renders an empty shelf. It is not in that deny list. `apps/web/README.md` says connected mode denies `/shop`. That sentence does not match the code.
- `/api/:path*` rewrites to `INTERNAL_API_ORIGIN`. Default in config is `http://matlao-api:3001`. Local dev must set `http://127.0.0.1:3001` or `http://localhost:3001`. The value is fixed when the image is built.

The browser never receives a public API base URL. `apps/web/src/features/connected/api.ts` fetches same-origin `/api/...` with `credentials: "same-origin"`. Mutations send `X-CSRF-Token` and throw before fetch if the token is missing. Upload bytes use `XMLHttpRequest` PUT to the signed storage URL with credentials omitted.

Connected `SessionProvider` unregisters `/sw.js` and deletes caches named with prefix `mane-atlas-public-v1-`. The service worker is generated only for the preview export.

## Request path for a mutation

1. Browser has called `GET /api/auth/me` and holds `csrfToken` in memory. The session cookie is HttpOnly.
2. `api()` sends `Origin` (the browser does this) and `X-CSRF-Token`.
3. The handler calls `AuthService.assertMutation`: session must be valid, `Origin` must equal `APP_ORIGIN`, `Sec-Fetch-Site` must not be `cross-site`, CSRF HMAC must match, membership role must be `owner` or `editor`.
4. Logout checks CSRF but does not require the publishing role.
5. Staff routes also call `AdminService.requireStaff` (`staff_roles.role` of `admin` or `moderator` for that identity).

Anonymous `GET /api/auth/me` returns 401 even when auth settings are missing. `localSession` checks for a session cookie before it reads `AUTH_MODE`. Login and signup call the provider immediately, so a missing or non-`accesslobby` configuration becomes HTTP 503 `Sign-in is not configured for this environment`.

Cookie name is `__Host-matlao_session` when `APP_ORIGIN` is HTTPS, otherwise `matlao_session`.

## Identity data flow

`apps/api/src/auth/accesslobby.client.ts` performs discovery, PKCE, code exchange, RS256 checks, `/v1/me`, `/v1/application-entry`, receipt status, and optional session end.

`callback` in `auth.service.ts`:

- Consumes one-time OIDC state
- Inserts `accounts.kind = 'personal'`, `plan = 'Free'`, an identity, and membership role `owner`, or reuses the account when `accesslobby_person_id` matches
- Email match never merges two people. Issuer plus subject is the identity key.
- Seals the receipt and tokens with AES-256-GCM. The database stores SHA-256 of the session token, not the token.
- Rejects a later session whose account kind is not `personal`

Receipt recheck runs on mutation, on a fresh staff read, when renewal is due, or when `check_after_seconds` has elapsed. A provider outage may allow a normal read inside `offline_grace_seconds` (at most 90). Mutations fail closed.

`ACCESSLOBBY_SESSION_RENEWAL_ENABLED` defaults to false. When false, refresh tokens are not stored. When true, renewal is server-side only, one-use, and cannot move the original absolute deadline (`SESSION_LIFETIME_SECONDS`, default 3600, allowed range 60–3600). There is no public refresh route.

## Media data flow

`MediaService.begin` (`apps/api/src/media.ts`):

- Validates kind and content type (`apps/api/src/media-policy.ts`)
- Locks the account, sums `byte_length` against the quota, including failed assets
- Inserts `media_assets` status `pending`, expiry 15 minutes
- Keys: `incoming/{account}/{id}` and `originals/{account}/{id}`
- Returns a presigned PUT (600 seconds)

Complete or resume HEADs the original. If the incoming object is the one that exists, the server copies it to the original key, then enqueues one `process-media` job. A client request id replays the same reservation when the file metadata matches.

Worker `processMedia`:

- Refuses to decode `pending` or `failed` as if they were stored
- Downloads the original, checks byte length, runs ffprobe then ffmpeg
- Audio duration must be in (0, 300] seconds. Video in (0, 60]. Pixel count at most 40,000,000. Each side at most 12,000.
- Writes `rendered/{account}/{asset}/{lease}.webp|mp4|mp3` with metadata stripped
- Sets status `ready`

`publish-post` waits until narration and visuals are `ready` (30-minute cap), then sets the post to `needs_review`. It does not write a transcript. Comments in the worker say not to fabricate one.

`GET /api/media/:id/content` redirects to a 60-second signed GET. Public access requires a published post, an active product, or a plan-eligible service offering. A `reviewPostId` query requires a fresh staff session and writes an audit row. `ContentService` also appends `?postId=` or `?offeringId=` onto content URLs. The media handler does not use those query names for authorization. Authorization is the SQL usage check.

Expired `pending` rows are marked `failed`. Objects are not deleted. Quota still counts them.

## Content data flow

Create post (`ContentService.createPost`):

- Plan is read from `accounts`, not from the client
- Idempotency key is `(account_id, client_request_id)` plus a fingerprint of the parsed body
- Requires an owned collection and an approved fine place
- Domain must be `hair`
- Inserts status `processing` and a `publish-post` job in one transaction

Public reads hide `privateContext`. Private narration assets are omitted for other viewers, so their transcript is omitted too. A block between viewer and author turns a direct get into not found.

Ranked feeds (`listRankedPosts`, `apps/api/src/content/feed-rank.ts`) run when `GET /api/posts` includes `mode`:

| Mode | Behavior in code |
| --- | --- |
| `discover` | For you. Followed authors get weight +2, then newer `publishedAt`. |
| `following` | Chronological among followed accounts. Anonymous viewers get an empty page. |
| `surprise` | Hash of post id and a numeric seed. |

The cursor is bound to viewer, mode, seed, and filters. Pages continue after a frozen anchor. The implementation loads matching published rows into the Node process and sorts there. A style other than `All styles` returns no ranked posts. The comment in `feed-rank.ts` says style interest and saved-style weight are not implemented.

Search (`searchPublic`) in the committed tree returns no posts when both text and area are empty. The uncommitted working tree removes that early return, adds keyset pagination, and returns `items` plus `nextCursor`. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).

Drafts: one `post_drafts` row per account. Saves require the expected generation and version. A mismatch is HTTP 409 `draft_conflict` with the current draft. Discard deletes the draft row and does not delete media.

## Jobs and leases

`runWorker` claims one row with `FOR UPDATE SKIP LOCKED`: pending and due, or running with an expired lock. Lease is 6 minutes. `withJobLease` updates only if the token and lock still match.

| Outcome | Job state |
| --- | --- |
| Success | `completed` |
| `WaitForDependency` | `pending`, attempt undone, retry in 15 seconds |
| Unknown kind or storage missing | `blocked` (`NeedsConfiguration`). Nothing selects blocked jobs again. |
| Lost lease | Ignored by the loser |
| Other error, attempts under 3 | `pending` after 15 seconds |
| Permanent failure or attempts exhausted | `failed`, and the asset or post is failed when the kind matches |

There is no admin route to unblock a job.

## Error model

`apps/api/src/errors.ts`: `HttpException` bodies become `{error: 'request_rejected', message}` below 500, and a generic `temporarily_unavailable` at 500 and above. The filter does not write the exception text to the client. Content routes add `ContentValidationFilter`: validation errors are 400 with a code, and draft conflicts are 409.

## HTTP surface

All paths are under `/api`. Auth legend: public; optional session; session; mutation (session + CSRF + owner/editor); fresh (receipt recheck); staff (fresh or mutation plus `staff_roles`).

### Health — `apps/api/src/health.ts`

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/health/live` | public. `{status:'ok', revision}` from `APP_REVISION` or `development` |
| GET | `/api/health/ready` | public. 200 only if every file in `migrations/` is in `schema_migrations`; otherwise 503 |

### Auth — `apps/api/src/auth/auth.controller.ts`

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/auth/login` | public. 303 to AccessLobby. Sets a short flow cookie. |
| GET | `/api/auth/signup` | public. Same with `prompt=create`. |
| GET | `/api/auth/callback` | public. Sets the session cookie. 303 to a safe return path. |
| GET | `/api/auth/me` | session, or 401 when no cookie |
| POST | `/api/auth/logout` | CSRF. Body `scope` omitted, `this_app`, or `all_connected_apps` |

### Content — `apps/api/src/content/content.controller.ts`

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/collections` | session |
| GET | `/api/collections/public` | optional |
| GET | `/api/collections/:id` | optional |
| POST | `/api/collections` | mutation |
| GET | `/api/accounts/:id/profile` | optional |
| POST, DELETE | `/api/accounts/:id/follow` | mutation |
| POST, DELETE | `/api/accounts/:id/block` | mutation |
| GET | `/api/places` | public. Approved fine places only. |
| POST | `/api/place-requests` | mutation |
| GET | `/api/posts` | optional. Ranked when `mode` is set and this is not an owner listing. |
| GET | `/api/posts/:id` | optional |
| POST | `/api/posts` | mutation |
| GET | `/api/my/posts` | session. Includes unpublished own posts. |
| GET | `/api/search` | optional |
| GET | `/api/people` | optional |
| GET | `/api/saved` | session |
| GET, PUT, DELETE | `/api/studio/draft` | GET session; PUT and DELETE mutation |
| GET, POST | `/api/offerings` | list is optional when `accountId` is set, otherwise own session; create is mutation |
| GET | `/api/offerings/:id` | optional |
| GET, POST | `/api/enquiries` | GET session; POST mutation |
| GET | `/api/enquiries/:id` | session |
| POST | `/api/enquiries/:id/replies` | mutation |
| GET, POST | `/api/posts/:id/comments` | GET public for a published post; POST mutation |
| POST, DELETE | `/api/posts/:id/like` | mutation |
| POST, DELETE | `/api/posts/:id/save` | mutation |
| POST | `/api/posts/:id/reports` | mutation |
| GET | `/api/posts/:id/attachments` | public for a published post |
| POST, DELETE | `/api/posts/:id/attachment` | mutation |
| PATCH | `/api/posts/:id/attachment-policy` | mutation |

### Media — `apps/api/src/media.ts`

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/media` | session. Own assets, limit 200. |
| POST | `/api/media/uploads` | mutation |
| POST | `/api/media/:id/resume` | mutation |
| POST | `/api/media/:id/complete` | mutation |
| GET | `/api/media/:id/content` | ready rendition only; public, owner, or staff review. 302 to a signed URL. |

### Admin and notifications — `apps/api/src/admin/admin.controller.ts`

| Method | Path | Auth |
| --- | --- | --- |
| GET | `/api/admin/review` | fresh + staff |
| GET | `/api/admin/posts/:id` | fresh + staff |
| POST | `/api/admin/posts/:id/review` | mutation + staff |
| POST | `/api/admin/posts/:id/remove` | mutation + staff |
| POST | `/api/admin/reports/:id/resolve` | mutation + staff |
| POST | `/api/admin/place-requests/:id/approve` | mutation + staff |
| GET | `/api/notifications` | session |
| PATCH | `/api/notifications/:id/read` | mutation |

`docs/API-CONTRACT.md` does not yet document `/studio/draft`, `/health/live`, `/health/ready`, or `GET /offerings/:id`. The contract file says the implementation is authoritative.

## Database

Source of truth: `apps/api/migrations/`. There is no Drizzle schema file. `schema_migrations` is created by `migrate.ts`, not by a numbered file.

| Migration | What it adds |
| --- | --- |
| `0001_foundation.sql` | `accounts` (personal or organization; plans Free, Basic, Plus, Pro, Max, Ultra), `identities` unique on issuer+subject, `account_memberships` (owner, editor, viewer), `jobs`, `usage_events`, `audit_events` |
| `0002_auth.sql` | AccessLobby person id, `auth_oidc_states`, `auth_sessions`, `auth_login_limits` |
| `0003_content.sql` | Collections, places, place requests, posts, post media, offerings, enquiries, comments, reports, blocks, attachments. Post domain defaults to `hair`. |
| `0004_media.sql` | `media_assets` and foreign keys from posts and offerings |
| `0005_review.sql` | `staff_roles`, review columns, `post_reviews` (article at least 300 words, three checks required), notifications, report resolution, `place_reviews` |
| `0006_auth_renewal.sql` | Absolute expiry and sealed refresh-token columns. A refresh token cannot exist without deadline, expiry, and nonce. |
| `0007_media_upload_requests.sql` | Optional client request id and `original_version_id` |
| `0008_social.sql` | `account_follows`, `account_follow_grace`, `post_likes`, `post_saves` |
| `0009_post_drafts.sql` | One draft row per account. Media and place columns are not foreign keys. |

No payment, subscription, or organization-membership tables exist in these files.

Runtime role is `matlao_runtime`. Migrator is `matlao_migrator`. `ops/check-database-roles.mjs` asserts the runtime role cannot write `staff_roles` or `schema_migrations`, and cannot delete `audit_events`. Staff rows are inserted by `scripts/grant-review-role.mjs` using the migration URL, not by the API.

### Relationships that matter

- Identity belongs to one account. Session `active_account_id` must match a membership.
- Post belongs to an account, a collection, a fine place, and a narration asset. Visuals are `post_media`.
- Offering belongs to an account and a place, with areas and media.
- Enquiry belongs to a sender, a recipient, and an offering.
- Staff role is on the identity, not the account. Being an owner or an Ultra subscriber does not grant it.
- Jobs point at posts and assets through JSON `payload`, not foreign keys.

## Web routes

`trailingSlash: true`. Shared pages switch on `isPreview`. Routes that exist only in one mode call `notFound()` in the other, and connected mode also rewrites some preview URLs. Component paths in the table are under `apps/web/src/`.

| URL | Connected UI | Preview UI |
| --- | --- | --- |
| `/` | `features/connected/Feed.tsx` | `features/feed/Feed.tsx` |
| `/explore/` | `ConnectedExplore` | discovery gallery |
| `/studio/` | `features/connected/Studio.tsx` | `features/studio/Studio.tsx` |
| `/library/` | connected library | local library |
| `/activity/` | notifications and enquiries | preview activity |
| `/me/`, `/account/` | `Account.tsx` | local profile or account chooser |
| `/post/?id=` | `Post.tsx` | local post page |
| `/saved/` | saved posts from the API | local saves |
| `/collections/` | public collections | catalog edits |
| `/community/` | people from the API | fixture community |
| `/shop/` | empty shelf | simulated shop |
| `/domains/` | local domain catalog | 404 |
| `/collection/?id=` | public collection | 404 (preview uses `/collection/:slug/` instead) |
| `/profile/?id=` | public profile | 404 |
| `/offerings/` | offerings | 404 |
| `/review-queue/` | staff review | 404 |
| `/auth-complete/` | re-reads the session after a popup | not wrapped in `SessionProvider` |
| `/admin/`, `/plans/`, `/promote/`, `/listings/`, `/discover-people/`, `/makers/`, `/maker/:slug/`, `/look/:slug/` | rewritten to 404 | preview fixtures |

Indexing: root robots are indexable only when the build is connected and `MATLAO_INDEXING_ENABLED === "true"`. Account, library, studio, post, offerings, review queue, activity, profile, and collection set `robots` index and follow to false. Home and explore do not set their own robots. Emitted meta tags were not checked in a build during this audit.

## Staging topology (operator-reported)

Not rechecked against the host in this audit. Identifiers are in the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md`.

- Staging host `49.12.212.170`. Production host `49.13.152.39` is a different machine and a different key.
- Origin `https://staging.matlao.com` through tunnel `7ae28ebe-d45f-4ae0-aada-2c169b7ee6eb`, cloudflared 2026.12.0, Access team `tight-boat-a90d`, application `a7da0658-dc5e-41c4-acdb-9a4301634ab7`.
- Volume `matlao_postgres_data`. API is not published on a host port. `traefik.enable` is false for Matlao.
- Images for source `267e79c` are on the host-local registry `127.0.0.1:5000`, not the same registry as production.
- AccessLobby staging client name recorded in `apps/api/src/auth/README.md` is `matlao-staging`, public PKCE, no client secret. The application UUID in that file is `5ce18982-9c43-4a08-ac8f-0b070cedbd87`.

Neighboring shops and AccessLobby on that host are out of scope. `shop.matlao.com` returning 525 is recorded as unrelated.

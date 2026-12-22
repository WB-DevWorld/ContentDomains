# Implementation status

Audit snapshot: 11 December 2026.  
HEAD `7cc059f480eda8916a3de00ace775007d9141c85` (documentation). Parent code revision `267e79ce24dd512998ac789492a73f77e05f46e1`.  
Branch `feat/production-foundation` was even with origin.  
Tests in this audit: not run. Count of top-level `test(` calls: 58 in `apps/api/test`, 116 in `apps/web/tests`.

Re-run `git status` before relying on the uncommitted section. A parallel session can commit or discard it.

## How to read status words

| Word | Meaning here |
| --- | --- |
| Implemented | The behavior exists in committed source at `267e79c` / HEAD, unless the row says uncommitted. |
| Deployed | Operator-reported on staging for source `267e79c`. This audit did not SSH. |
| Accepted | An operator-reported user journey, not merely a green CI run. |
| Partial | Code exists and a named gap remains. |
| Absent | No implementation that would satisfy the product sentence. |

CI for `267e79c` is operator-reported as run [48766856653](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48766856653). This audit did not open that run. The workflow publishes container images only on push to `main`. This branch does not. Staging images were built on the host, not pulled from GHCR by that rule.

## Snapshot of git

Recent commits, verified with `git log`:

| Commit | Subject |
| --- | --- |
| `7cc059f` | Record the first repair release separately from its acceptance gaps. Docs only. |
| `267e79c` | Restore the media frame, route-aware sign-in, and account drafts. This is the operator-reported running source. |
| `b00be22` | Record the qualified social staging release and its open member checks. |
| `93915bb` | Stop a changed follow or a late social read from repeating or skipping a post. Rollback pair. |
| `919bcee` | Repair v10 social build, privacy, and account-state regressions. |
| `91adc57` | Serve the v10 feed from real follows, likes, and saves. Historical CI failure on the web build. |
| `bb777a8` | Preserve editorial work through session recovery. |
| `6e29986` | Session expiry preservation and owned upload resume. |
| `84c3393` | Human editorial approval sentence in Studio. |

### Uncommitted working tree (verified diff, not deployed)

| File | Change |
| --- | --- |
| `apps/api/src/content/content.service.ts` | `searchPublic` no longer returns an empty post list when text and area are both empty. It keyset-pages on `(published_at, id)`, returns `posts`, `items`, `styleAvailable`, and `nextCursor`. People search still runs only when there is a text pattern and no cursor. A style request still sets `styleAvailable: false` and does not filter the posts out. |
| `apps/api/test/content.persistence.test.ts` | New test `explore lists published posts by default and continues after its anchor`. |
| `apps/web/src/features/connected/Destinations.tsx` | `ConnectedExplore` uses the local `usePostPages` helper, shows posts with an empty query, and renders `MorePosts`. |
| `apps/web/src/features/connected/v10-feed.css` | `.ct-explore-posts` uses a responsive grid. |

`docs/PROTOTYPE-V10-INTEGRATION.md` step 6 says default Explore still has no published discovery response. This diff is that gap, in progress. It does not update `docs/API-CONTRACT.md`. It was not tested in this audit. Do not describe it as deployed.

## Completed and present in source

### Identity

Implemented in `apps/api/src/auth/`.

- Login, signup, callback, `/me`, logout
- Personal Free account on first successful admission
- CSRF HMAC, origin check, HttpOnly session cookie
- Sealed receipt and tokens
- Online renewal code path, default off
- In-tab session recovery on the web: `session.tsx`, `session-recovery.ts`, popup return at `/auth-complete/`
- Anonymous `/me` is 401 without a cookie, including when `AUTH_MODE` is not `accesslobby`

Accepted on staging, operator-reported: one member at 23:51 UTC on 9 December 2026; repeat login; local sign-out; API restart at 00:26 UTC on 10 December; same-account Studio and editorial text survived a short expiry. Provider-wide logout and a second person are not accepted.

### Media library

Implemented in `apps/api/src/media.ts`, `media-policy.ts`, `worker.ts`, and `apps/web/src/features/connected/Library.tsx` plus `upload.ts`.

- Reserve, resume, complete, signed private read
- Worker renditions
- Upload recovery that does not start a second PUT after the bytes are stored (`apps/web/tests/upload-recovery.test.ts` covers the client rules; not re-run here)

Accepted on staging, operator-reported: four browser uploads, worker jobs, playback. The setup record's latest count is 4 media rows. Narrower B2 key, version cleanup, video, and a foreign owner are still open.

### Publishing and review

Implemented in `content.service.ts`, `worker.ts`, `admin.service.ts`, `Studio.tsx`, `ReviewQueue.tsx`.

- Hair-only create
- Human review publishes transcript and article and sets `article_origin` to `human_reviewed`
- Studio sentence that the post becomes public after the team reviews and approves it
- One draft per account (`0009`, `readDraft` / `saveDraft` / `discardDraft`, connected Studio)

Accepted on staging, operator-reported:

- Place Osu approved
- Post `92be9097-34dc-4b5c-afd3-44fa697dba69` published, Hair, with a public transcript and a 381-word article
- Collection recorded as Braided Hair Ideas in earlier notes
- `post_drafts` count was 0 at the 11 December observation
- Member draft save, reload, recovery, and discard were not run against the live account. Conflict behavior was proven on a disposable database before that release, according to the setup record.

### Social

Implemented in `content.engagement.ts`, `feed-rank.ts`, `Feed.tsx`, `Post.tsx`, `PostActions.tsx`, `Discussion.tsx`.

- For you, Following, Surprise me
- Follow, like, save, comments, reports, blocks
- Public profile, public collections, people list
- Ranked pagination that continues from an anchor (`e48a062` and follow-up `93915bb`)

Deployed as part of `267e79c`, operator-reported. Guest For you, Following, Surprise me, and the Hair post page are recorded as passed. Member likes, saves, comments, and follows are not accepted journeys.

### Operations in the repo

Implemented as scripts and CI, not as a push-button production deploy:

- `ops/compose.yml`, `Dockerfile.api`, `Dockerfile.web`
- `ops/init-database.sh`, `ops/migrate-and-grant.mjs`, `ops/check-database-roles.mjs`
- `scripts/check-env.mjs`, `smoke.mjs`, `backup.sh`, `restore-check.sh`, `host-preflight.sh`, `grant-review-role.mjs`
- `.github/workflows/verify.yml`

Staging deployment itself is operator work on the host. There is no automated deploy job to the staging server.

## Partial

| Area | What exists | What does not |
| --- | --- | --- |
| v10 visual parity | Shell, feed, media frame, domains page, studio, account. v10 CSS files under `apps/web/src/features/connected/`. | `docs/PROTOTYPE-V10-INTEGRATION.md` says no screen is v10-complete. Portrait, handle, style taxonomy, waveform, and data saver are unfinished. `apps/web/src/features/connected/v8-shell.css` is on disk and is not imported. |
| Explore | Search and people endpoints. Uncommitted default listing. | Committed Explore is empty until the member types a query or an area. Style does not classify posts. |
| Domains page | `DomainBrowser.tsx`, `domain-registry.ts`. Hair is the only domain marked ready to look at. Shortlist is `localStorage` key `matlao:domain-shortlist:v1:` plus account id. On-screen copy says it is saved on this device. | Not an account setting. Other domains are not open for publishing. Registry `readiness: "preview"` is a content-domain label, not `NEXT_PUBLIC_MATLAO_MODE`. |
| Offerings and enquiries | Create, list, attach to own post, enquiry and reply. | No payment. Third-party attachment rows are inserted `pending_review`. No handler sets `post_attachments.reviewed_by`. Public attachment lists and enquiry checks require those columns, so third-party attachments cannot become public through this API. Quota env vars default to 0 in `.env.example`; a missing allowance is HTTP 503. |
| Plans | Enum and entitlement checks (narration privacy, video-use counts, offering video, service areas). | No route updates `accounts.plan`. Signup always inserts Free. |
| Staff | Review queue and publish. | No grant or revoke HTTP route. |
| Session length | Local cap and optional renewal. | Renewal off. Staging observation about five minutes. Full reload drops unsent files. |
| SEO | Some routes set noindex. | No accepted server-rendered public post URL, canonical metadata, or sitemap. Connected post view is query-string `?id=` and is noindex. |
| Profile | Public portfolio and the owner's `/me/` page: portrait or initials, display name, saved handle, place summary, plan-limited biography, follow controls, and collection covers. Opening a collection shows its published posts. `0010_account_profiles.sql` stores handle, bio and portrait. | Deployed as `3b7a9d7`. Owner journey is in the latest setup-record section. Guest and a second viewer were not live. No separate credited-creator field. Not v10-complete. |
| Shop | Connected empty state: "Nothing is listed for sale yet." | Preview shop is a simulation and must stay in preview. |
| Transcription | Column `narration_transcript` exists. | Worker never fills it. Staff paste it at review. `article_origin = 'ai_assisted'` is allowed by SQL and never written. |
| Organization | `accounts.kind` allows it. UI would label it. | Sessions of that kind are forbidden. Capability flag is false. |
| Enquiry close | Schema allows `closed` and `reported`. | No route sets those statuses. |
| Feed style | Client chips. Style control on the home feed is disabled. | Ranked feed returns no posts when style is set to something other than `All styles`. Search does not filter by style. |
| Object cleanup | Expired uploads become `failed`. | Bytes and quota rows remain. |
| Drizzle | Dependency and `DatabaseService.orm`. | No queries use it. |
| API contract doc | Most routes. | Draft routes, health routes, and `GET /offerings/:id` are implemented and not in `docs/API-CONTRACT.md`. |
| Tests | Large unit and PGlite coverage. `content.persistence.test.ts` applies migrations `0001`, `0002`, `0003`, `0004`, `0008`, `0009` only. `admin.review.test.ts` applies `0001`–`0005` and `0008`. | Not a substitute for two-person staging. Historical docs cite 63/69, 86/98, 93/108, and 105. Those runs were not repeated. Current source has 58 and 116 top-level tests. |

## Not started, or present only as preview fixtures

These preview modules must not be wired up as if they were the server:

- `apps/web/src/features/account/actor.ts` and `AccountChooser.tsx` — fixture people, including names such as Guest and Sena Addo. Session key `matlao:preview-session:v1`.
- IndexedDB `matlao-studio-v1` in `apps/web/src/features/studio/local-db.ts` and related stores
- `apps/web/src/features/shop/orders.ts`, `apps/web/src/features/matlao/PlanPreview.tsx`, and demo roles under `apps/web/src/features/membership/`
- Preview service worker from `apps/web/scripts/build-offline.mjs`

Also absent as product behavior:

- Automatic AI article publication
- WYSIWYG editing of a published article (`RichText` is shared for compose and display; it is not a published-article editor with its own contract)
- Self-service registration acceptance (the signup route exists; the unassisted journey is not accepted)
- The 50–100 staff-managed seed programme. The seed planner is not 60 real logins.
- Coordinated `AUTH_ENCRYPTION_KEY` rotation
- Billing anniversary jobs, multicurrency, pickup and delivery quotes, refund reconciliation
- Reference-aware garbage collection and a DonLoft purchase flow
- Featured circles and paid campaigns
- Every-twelve-post shopping cadence

## Connected files worth knowing

All of these paths are under `apps/web/src/`.

| File | Responsibility |
| --- | --- |
| `apps/web/src/features/connected/Shell.tsx` | Masthead, real sign-in links, sign-out |
| `apps/web/src/features/connected/session.tsx` | Loads `/api/auth/me`, recovery, clears preview caches |
| `apps/web/src/features/connected/api.ts` | `api`, `ApiError`, `errorText` |
| `apps/web/src/features/connected/Feed.tsx` | For you / Following / Surprise me |
| `apps/web/src/features/connected/feed-page.ts` | Drops duplicate ids on a later page |
| `apps/web/src/features/connected/social-scope.ts` | Viewer scope. The scope string does not include the CSRF token. |
| `apps/web/src/features/connected/social-recovery.ts` | A lost write stays unconfirmed until a later read |
| `apps/web/src/features/connected/Studio.tsx` | Draft and `POST /api/posts` with `domainId: "hair"` |
| `apps/web/src/features/connected/draft-state.ts` | Do not overwrite newer typing; a save counts only for that edit |
| `apps/web/src/features/connected/Destinations.tsx` | Explore, saved, community, collections, profile, empty shop |
| `apps/web/src/features/connected/DomainBrowser.tsx` | Device shortlist, no API |
| `apps/web/src/features/connected/Offerings.tsx` | Own offerings and enquiries |
| `apps/web/src/features/connected/Activity.tsx` | Notifications and enquiry inbox |
| `apps/web/src/features/connected/ReviewQueue.tsx` | Staff actions |
| `apps/web/src/features/connected/review-recovery.ts` | Do not replay an uncertain review decision |
| `apps/web/src/features/connected/upload.ts` | Reserve, PUT, complete, resume |
| `apps/web/src/features/connected/contracts.ts` | DTO types. `parseSession` requires publishing, media, and enquiries. It does not require the commerce flags. |

## Staging data the next agent must not recreate

Operator-reported in the latest setup section. Production was not contacted.

| Fact | Value |
| --- | --- |
| Running source | `267e79ce24dd512998ac789492a73f77e05f46e1` |
| Accounts / posts / collections / places / media | 1 / 1 / 1 / 1 / 4 |
| Draft rows | 0 |
| Published post | `92be9097-34dc-4b5c-afd3-44fa697dba69` |
| Migration `0009` checksum stored on the server | `27c4b2129f8d816a2de3bf3fa423ceb981972d9f98a9e4b506804f664d7fe15f` |
| API and worker image | `<local-registry>/matlao-api@sha256:92bd927b3311a225cb3610484596cd25b1c74f646df61eabe5f42e4a27e660cb` |
| Web image | `<local-registry>/matlao-web@sha256:faa98ab7d39c2e597d52009e464f00afeb649ce95fbbdad41d1b979a9b9ebe5f` |
| Rollback directory | `/opt/matlao/rollback/pre-repair1-20261211T105139ZZ` |
| Pre-change dump, do not restore over live data | `/opt/matlao/backups/matlao-20261211T105139Z.dump` |

The git blob of `0009_post_drafts.sql` (LF, no CR) hashes to that same SHA-256. The Windows working tree of this checkout is CRLF. `migrate.ts` hashes the bytes it reads. A migrate from this working tree against the staging database would see a different digest and throw `Applied migration changed`. Details are in [ISSUES_AND_KNOWN_LIMITATIONS.md](ISSUES_AND_KNOWN_LIMITATIONS.md).

## Prototype reference status

| Tree | Role |
| --- | --- |
| `references/prototypes/v10` | Current UI reference. Integration doc says 294 files, archive SHA-256 `10492fce981ba712e4e98f52af25b726c6590d13d9d4dc23c55ff4485b6802be`. This audit did not recompute the archive hash. |
| `references/prototypes/v8` | History. `docs/PROTOTYPE-V8-INTEGRATION.md`. |
| `references/prototypes/v7` | History. The v7 mark was restored into the product on purpose. |

`.cursor/rules/matlao.mdc` used to tell agents that v8 was the latest reference. That sentence contradicted `AGENTS.md`. The rule now points at this handoff and at v10. If you are reading an old copy of the rule, follow `AGENTS.md`.

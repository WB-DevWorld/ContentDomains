# Document 4 · Matlao system architecture

> **HISTORICAL.** True on 12 December 2026, with 30 migrations. Much that it lists as missing has been built since. The current page is [Architecture](../ARCHITECTURE.md).

12 December 2026 · Revision inspected: `main` at `febf1ff`. Complements [the first architecture page](../archive/ARCHITECTURE-2026-12-09.md) (decisions and scope) and the [engineering guide](../handoff/IMPLEMENTATION_GUIDE.md) (request tracing). Labels: **Verified** (read in code or observed), **Hypothesis** (needs checking).

## 1. System as built (verified)

```
Browser (PWA, Next.js 16 / React 19)
   │  same-origin /api/* (cookies + CSRF)
   ▼
web container ── Next standalone server, rewrites /api/* to INTERNAL_API_ORIGIN
   │
   ▼
api container ── NestJS 12 modular monolith ──► PostgreSQL 17 (Drizzle + pg, 30 migrations)
   │                                            ▲
   │ jobs table                                 │
   ▼                                            │
worker container ── same codebase: process-media, small-rendition, publish-post,
                    write-article, regenerate-article, generate-image
   │
   ├──► Backblaze B2 (private originals, renditions; signed URLs)
   ├──► OpenAI / Anthropic (transcription, articles, images; admin-controlled, budgeted)
   └──► AccessLobby (OIDC identity, renewal, organisations)

ops: Docker Compose (postgres, migrate, api, worker, web), systemd timer pulls green main
     to staging (M-038), nightly backup with restore check.
CI: verify.yml (verify, containers, publish), project-memory.yml (memory structure).
```

### API modules (verified, `apps/api/src`)

| Module | Files | Responsibility | Size |
| --- | --- | --- | --- |
| Auth | `auth/*` | AccessLobby OIDC, sessions, renewal, password checks, login budget, organisations | 9 routes; `auth.service.ts` 643 lines |
| Content | `content/*` | Posts, feed ranking, engagement (likes, saves, follows, comments), offerings, reviews, attachments, privacy, profiles, collections, search, rankings | 54 routes; `content.service.ts` 1,481 lines |
| Media | `media.ts`, `media-policy.ts` | Uploads, B2 custody, renditions | 290 lines |
| Admin | `admin/*` | Editorial review, moderation, users, curated accounts, seeding, AI keys, article health, research and rankings | 39 + 12 routes; `admin.service.ts` 913 lines |
| Enrichment | `enrichment/*` | Provider adapters, prompts, prices, budgets, AI controls | used by worker and admin |
| Health, Database | `health.ts`, `database.ts`, `migrate.ts` | Readiness, pool, hashed migration runner | |

### Web (verified, `apps/web/src`)

- 31 routes in `app/`, each a thin page that renders one component from `features/connected`.
- `features/connected` holds **70 files in one folder**: page components, shared components, contracts, API client, session, state helpers and 10 stylesheets.
- Shared infrastructure: `session.tsx` (SessionProvider, expiry recovery, password check), `api.ts` (same-origin fetch, CSRF, errors), `resource.ts` and `post-pages.tsx` (loading and cursor paging), `mode.ts` (path builders), `social-scope.ts` (cross-component events scoped to the viewer), `contracts.ts` (types and parsers).
- Styling: `globals.css` (v10 primitives and base), `tokens.css` (semantic tokens, new), nine `v10-*.css` ports plus `post-voice.css`, `connected.css`, `admin.css`, `studio/writing.css`.

### Product domains and their relationships

```
Identity (AccessLobby) ─► Account (personal | organisation | curated) ─► Plan, staff roles
Account ─► Library media ─► Post (media[], narration, collection, place, domain, hashtags)
Post ─► Engagement (like, save, comment, follow author) ─► Activity notifications
Post ─► Article (AI or staff; versions, approval) ─► Review / moderation
Post ─► Offering attachment (own or third-party service) ─► Enquiry ─► Review of offering
Admin ─► Users, moderation, editorial review, AI settings and keys, research, rankings, curated accounts
```

Common workflows: sign in → browse feed → open post → like/save/comment/follow; upload → compose → publish (worker checks) → live → article written later → notification; report → moderation → outcome notification; admin changes setting → audit record.

## 2. Observations

### Strengths (verified)

- Clear authority boundaries: AccessLobby authenticates, Matlao authorises every resource; browser hints never grant plans or roles.
- Idempotent writes (`clientRequestId`), CSRF on all writes, private caching headers, report-only CSP, audited admin actions.
- One worker from the same codebase avoids a distributed system while keeping slow work off requests.
- Continuous staging delivery with backup and rollback files; project memory checked in CI.
- Faithful v10 ports: seven of nine ported stylesheets are identical to v10 or within 13 changed lines.

### Inconsistencies and duplication (verified)

| ID | Finding | Evidence |
| --- | --- | --- |
| A1 | Two component layers in the web app: v10 ports (`mn-`, `sf-`, `ma-`, `mv-`, `md-`; about 145 class names) and the older connected layer (`ct-`; 209 class names) | Class-prefix count over `features/` |
| A2 | 25 class names are used in components but defined in no stylesheet. Most are harmless hooks or unused wrappers; two were visible defects (`sf-sr`, `ct-table`), both fixed in this work | Script in this document's appendix |
| A3 | Three dialog implementations: `ma-dialog` (v10), `ct-dialog` (report), `ct-ex-dialog` | `<dialog className=…>` count |
| A4 | `features/connected` is a single 70-file folder mixing pages, shared components and infrastructure | Directory listing |
| A5 | `Destinations.tsx` hosts several unrelated pages (Community, Collections, Collection, Shop) | File content |
| A6 | Large services: `content.service.ts` 1,481 lines, `admin.service.ts` 913 lines | Line counts |
| A7 | `domain-registry.ts` is a copy of the prototype registry (identical apart from whitespace); static field data lives in the web bundle rather than the API | Diff against `references/prototypes/v10/src/features/domains/registry.ts` |
| A8 | Hard-coded hashtag suggestions (`topicTags`) in the feed filter, not from data | `features/connected/domains.ts` |
| A9 | Undefined page wrappers `ct-settings-page`, `ct-form`, `ct-moderation-page`, `ct-review-page` mean admin pages rely on generic rules; the compact look comes from `[data-admin]` scoping | `admin.css` |
| A10 | Block exists in v10 but no block endpoint or control exists in the connected app | No `block` in `api.ts`/`contracts.ts` callers |

### Scalability and maintainability concerns

- **Hypothesis:** the feed, search and people endpoints rank in the API process; at real volumes ranking may need precomputation or indexes beyond migration 0011. Measure with production-like data before launch.
- **Hypothesis:** cross-component consistency uses window events (`matlao:like`, `matlao:save`, `matlao:follow`); it works for one tab but grows fragile as pages multiply. A small client cache keyed by post and account would be simpler.
- Stylesheet growth: every page that ports v10 adds a file; without tokens, a brand change touches hundreds of literals.

## 3. Target architecture (proposed where evidence supports it)

1. **Web folder structure** (A4, A5): keep `features/connected` as the root, split into `pages/` (one component per route), `components/` (PostMedia, PostActions, NarrationPlayer, dialogs, states), `data/` (api, resource, paging, contracts, session) and `styles/` (tokens, v10 ports, connected, admin). Move by file with no behaviour change, one area per PR, after the other thread's v10 pages land to avoid conflicts.
2. **One design layer** (A1, A3): tokens → v10 components → page compositions. New pages use v10 components; `ct-*` remains for staff tools only, restyled on tokens.
3. **Class contract check** (A2): add the undefined-class script to `apps/web/tests` so CI fails when a component uses a class nobody defines (allow-list for hook classes).
4. **API services** (A6): split `content.service.ts` along existing files (posts, feed, profiles, collections, offerings), keeping one module and one transaction style. Pure refactor, covered by the existing 160+ API tests.
5. **Domain registry** (A7): serve fields from the API (or a shared package) when a second field opens, so web and API agree on which fields accept posts.
6. **Safety** (A10): add block and unblock endpoints with the existing projection filters, then the ••• menu on feed cards and post detail.

## Appendix · undefined-class check

```python
# Run from apps/web/src. Lists class names used in TSX that no stylesheet defines.
import re, glob, collections
css = ''.join(open(f).read() for f in glob.glob('**/*.css', recursive=True))
defined = set(re.findall(r'\.(-?[_a-zA-Z][\w-]*)', css))
used = collections.defaultdict(set)
for f in glob.glob('**/*.tsx', recursive=True):
    for a, b in re.findall(r'className=(?:"([^"]+)"|\{([^}]*)\})', open(f).read()):
        for tok in (a.split() if a else re.findall(r'["\'` ]([a-z][a-z0-9]*-[\w-]+)', b)):
            used[tok].add(f)
print(sorted(k for k in used if '-' in k and k not in defined))
```

Result on `febf1ff` before this work: `ct-comment-form, ct-delete-post, ct-form, ct-managed-page, ct-media-removal, ct-moderation-page, ct-monetize, ct-place-picker, ct-report-message, ct-review-form, ct-review-page, ct-review-summary, ct-settings-page, ct-submit-section, ct-table, ct-upload-recovery, ma-comments, ma-is-kept, ma-is-liked, ma-share, md-title-break, sf-single, sf-sr` (plus two prefix fragments). `ma-is-liked` and `sf-single` are also undefined in v10 and act as hooks.

# Matlao web

This package is the Matlao web app, backed by the Matlao API. It has one build, the connected app. The browser-local preview mode was removed on 11 December 2026 (M-016); the approved design reference is the v10 prototype in `references/prototypes/v10`.

## Run from the workspace

Use Node 24 and the root workspace's pnpm 11.25.0 installation and lockfile. Install dependencies at the ContentDomains root, not as an independent nested project.

```sh
pnpm install --frozen-lockfile
pnpm --filter matlao-social-pwa test
pnpm --filter matlao-social-pwa build
pnpm --filter matlao-social-pwa typecheck
```

For local development, set `INTERNAL_API_ORIGIN=http://127.0.0.1:3001` before starting this package's `dev` command. In Compose, the default origin is `http://matlao-api:3001`, using an alias attached only to Matlao's private project network. This is a server-only, build-time setting. The browser uses same-origin `/api/` requests. Rebuild the web image when changing this origin; a runtime environment edit cannot change an existing rewrite. Do not use the generic `api` hostname on a shared proxy network or pin a container IP in a hosts override.

The default build uses Next standalone output. In this monorepo its entry point is `apps/web/.next/standalone/apps/web/server.js`. The deployed standalone tree also needs `public/` and `.next/static/` copied into its `apps/web` directory. The workspace Dockerfile owns that packaging.

## Connected routes

| Route | Backed behavior |
| --- | --- |
| `/` | Published feed, pagination, public narration transcript, attached-offering indicator |
| `/account/`, `/me/` | Server-confirmed session, sign-in/sign-up redirect, sign-out, own post statuses and account links |
| `/studio/` | Owned library media, narration, collection, approved locality, private context, permission attestation, idempotent submission |
| `/library/` | Signed uploads, confirmation retry, media processing status, narration playback without download, and deletion of narrations no live post holds |
| `/looks/<words>-<code>/`, `/people/<words>-<code>/` | A public post and a public profile (M-175). The last part is the id written shorter; the words before it may change without breaking a link. `readable-path.ts` makes and reads them |
| `/guest/…` | What a signed-out visitor is given at `/`, `/explore/`, `/shop/`, `/people/` and `/collections/` (`next.config.ts`): the same page with its first content in it. It has no address of its own |
| `/post/?id=…` | The first address of a post; a public one forwards to `/looks/`, a private link stays. Globally resolvable post, owner processing/review states, public/private projections, comments, reports, own attachments and enquiry entry |
| `/offerings/` | Illustrated owned products/eligible services; no payments or independent product-feed insertion |
| `/activity/` | Account notifications, enquiry participant inbox and idempotent replies |
| `/review-queue/` | Server-authorized source review, transcript/article checks, publication, place approval and moderation decisions |

API DTOs are centralized in `src/features/connected/contracts.ts`. Enquiries use `{enquiry:{…,messages}}`; replies use `/api/enquiries/:id/replies` with `{clientRequestId,message}`. Failed requests never fall back to local demo data.

All writes require the CSRF token returned by `/api/auth/me`. The API independently enforces permissions and ownership. Cookies are sent only to the app origin; signed object uploads omit app credentials. Sessions and plan grants are not kept in local storage. A lost upload-confirmation response can retry the same reservation without reuploading bytes while the page remains open.

Only `published` posts are described as live. Processing, review, failure and removal states remain distinct. Until a qualified automatic enrichment provider exists, an authorized reviewer can supply an accurate transcript and at least 300 supported article words, explicitly attest to grounding/rights/transcript accuracy, and publish. This is labelled human review, never AI generation. Each narration belongs to one post only and is never reused (M-015).

## Retired preview routes

The legacy `/admin`, `/plans`, `/promote`, `/listings`, fixture profile/archive pages and responsive review helper routes open `/unavailable/`. Their preview code was deleted (M-016). The app still unregisters the old preview service worker and clears its cache if this origin once hosted the prototype. It makes no offline-publishing promise. A separate small app worker, `/app-sw.js` (M-053), makes Matlao installable and shows `/offline.html` without a connection; it never stores pages, API answers or media. The install offer and its 7-day hide rule live in `src/features/connected/InstallOffer.tsx` and `install-rules.ts`.

## Qualification and remaining scope

Tests cover the original rules plus connected API errors, CSRF, session validation, pending-state wording, upload retry and comment threading. Builds and mocked browser checks do not establish successful external identity, B2 permissions/CORS, production media processing or physical-device journeys. Those require integrated staging evidence.

Connected payment/plan purchases, official shops, promotions, third-party attachment submission, organization management, native microphone capture, follower algorithms, profile editing and creator article editing are not exposed as finished features. The context/article editor retains the restricted text-markup editor with preview; it is not a full WYSIWYG replacement. Uploads are retryable within the open page, not a durable cross-device or byte-range resumable implementation. Pending posts remain accessible from the account's own-post list.

Indexing stays disabled unless the image is built with `MATLAO_INDEXING_ENABLED=true` (the repository variable of that name, used only for the published production image). Then public posts, profiles and products, the public pages and `/sitemap.xml` open together (M-146, `src/features/connected/site-map.ts`). Private, operator and draft legal pages always ask not to be indexed.

## Pages with their content in them (M-175)

For a visitor without a sign-in cookie the web server reads the page's first answers from the API and sends them inside the page, so it can be read before any script runs and by search engines.

- `public-reads.ts` makes the reads. They carry no cookie, so they hold only what a signed-out visitor may see. A visitor with a sign-in cookie gets none: their browser asks for itself.
- `first-data.tsx` hands each answer to the `useResource` that asks for exactly that address, which then skips its first request. Keep the addresses in `page-paths.ts`; a mismatch only costs an extra request.
- A post or a collection opened with its private link is never read on the server.
- Do not put a `<Suspense>` around that content: React may then send it hidden until a script runs.
- Text drawn on the server must not depend on the visitor's clock, language or storage before the first effect.
- `structured-data.ts` writes the page's facts (JSON-LD). State only what the page shows and we know.
- Import from `shop-catalog.ts`, not `Shop.tsx`, and load `Studio` parts with `lazyPart`: a plain import brought the whole shop and Studio to every visitor.
- Code that only staff or the owner of a post needs loads for them alone (M-180): import `ModerationPanel` from `StaffModeration.tsx`, and keep forms for a member's own things out of files a visitor's page imports (`OwnOfferings.tsx`, `SafetyLists.tsx`, `Organizations.tsx`).
- Load such parts with `lazyPart`, not `next/dynamic`: when the code fails to load, `next/dynamic` replaces the whole page with the error screen.
- Only the first photo of a page loads at once. Keep `POST_PHOTO_SIZES` for post photos, and wrap what is far down in `WhenNear`.

### What is seen first comes first (M-229)

`next.config.ts` sends a visitor's page through `app/first-view`, which asks this same server for the page and changes the order in which the browser gets things (`features/first-view`): used styles inside the page, main photos, then whole sheets and scripts, then photos marked `lazy`. A page that does not look as expected goes out unchanged, and `MATLAO_FIRST_VIEW=off` sends all of them unchanged (they still pass through that request). After an update of Next.js check that the page still has `<style id="first-styles">`; journey `quick` does.

- The photo that fills the screen needs `fetchPriority="high"` (`first` on `ShopPhoto`). The scripts wait for photos marked so, so mark at most two.
- A class that only a script adds has its styles a moment later, with the whole sheets.
- Presses made before the scripts run are kept and done in order (`early-press.ts`). Give a button `data-each-press` when pressing it twice means two.
- `EarlyReads` stands on a member's page and names the answers it needs first. Use the addresses of `page-paths.ts`; `api()` then takes each answer once. A wrong address costs one extra request.
- Measure with Lighthouse's `devtools` throttling behind HTTP/2. Over HTTP/1 on localhost, or with simulated throttling, the order cannot be seen.

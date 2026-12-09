# Matlao web

This package retains the v4 social design and adds a connected application backed by the Matlao API. **Connected mode is the default.** The browser-local prototype is available only through an explicit preview build.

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
| `/library/` | Signed uploads, confirmation retry, media processing status and reusable owned assets |
| `/post/?id=…` | Globally resolvable post, owner processing/review states, public/private projections, comments, reports, own attachments and enquiry entry |
| `/offerings/` | Illustrated owned products/eligible services; no payments or independent product-feed insertion |
| `/activity/` | Account notifications, enquiry participant inbox and idempotent replies |
| `/review-queue/` | Server-authorized source review, transcript/article checks, publication, place approval and moderation decisions |

API DTOs are centralized in `src/features/connected/contracts.ts`. Enquiries use `{enquiry:{…,messages}}`; replies use `/api/enquiries/:id/replies` with `{clientRequestId,message}`. Failed requests never fall back to local demo data.

All writes require the CSRF token returned by `/api/auth/me`. The API independently enforces permissions and ownership. Cookies are sent only to the app origin; signed object uploads omit app credentials. Sessions and plan grants are not kept in local storage. A lost upload-confirmation response can retry the same reservation without reuploading bytes while the page remains open.

Only `published` posts are described as live. Processing, review, failure and removal states remain distinct. Until a qualified automatic enrichment provider exists, an authorized reviewer can supply an accurate transcript and at least 300 supported article words, explicitly attest to grounding/rights/transcript accuracy, and publish. This is labelled human review, never AI generation. Recordings previously selected for private use require explicit consent before public reuse.

## Preview mode

```sh
pnpm --filter matlao-social-pwa build:preview
pnpm --filter matlao-social-pwa verify:export
```

Set `NEXT_PUBLIC_MATLAO_MODE=preview` for preview development. The historical v4 guide is preserved in [PREVIEW.md](./PREVIEW.md); its old standalone install/build instructions are superseded by this file. Preview uses static export and the original offline worker. It includes fictional account selection, local roles and simulated commercial records. Do not deploy it as a connected production release.

Connected mode denies the legacy `/admin`, `/plans`, `/promote`, `/shop`, `/listings`, fixture profile/archive pages and responsive review helper routes. Their code remains under the preview route group. Connected mode does not register the preview service worker and removes its known cache/registration if this origin previously hosted the prototype. It makes no offline-publishing promise.

## Qualification and remaining scope

Tests cover the original rules plus connected API errors, CSRF, session validation, pending-state wording, upload retry and comment threading. Builds and mocked browser checks do not establish successful external identity, B2 permissions/CORS, production media processing or physical-device journeys. Those require integrated staging evidence.

Connected payment/plan purchases, official shops, promotions, third-party attachment submission, organization management, native microphone capture, follower algorithms, profile editing and creator article editing are not exposed as finished features. The context/article editor retains the restricted text-markup editor with preview; it is not a full WYSIWYG replacement. Uploads are retryable within the open page, not a durable cross-device or byte-range resumable implementation. Pending posts remain accessible from the account's own-post list.

Indexing stays disabled unless `MATLAO_INDEXING_ENABLED=true` is deliberately supplied for a qualified public deployment. Private/operator routes remain non-indexable. The current `/post/?id=…` view loads its content in the client and explicitly remains non-indexable even when general indexing is enabled; SEO publication has not been qualified. Public server-rendered post metadata/canonicals and physical-device accessibility/performance checks remain release work.

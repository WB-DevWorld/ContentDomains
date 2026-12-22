# Decisions log

Each decision below is something a later agent can undo only by repeating the harm the decision was meant to prevent. Sources are `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/CURSOR-HANDOFF.md`, `apps/api/src/auth/README.md`, and the code those documents describe. "Verified" means the code still matches. "Product" means an owner instruction recorded in those docs; this audit did not interview the owner again.

## Product authority

| Decision | Why | Do not replace it with |
| --- | --- | --- |
| AccessLobby is the only production identity authority. Authenticate centrally, authorize every resource in Matlao. | A browser-supplied actor, plan, or staff flag would forge accounts. Verified: `readAuthConfig` rejects any `AUTH_MODE` other than `accesslobby`. Comment in `auth.config.ts`: no local-owner, password, fixture-user, or automatic fallback. | The preview account chooser, `AUTH_MODE=disabled` as a signed-in mode, or email-based account merge. |
| New personal accounts start on Free. The plan column is the authority. | Browser fields must not grant paid behavior. Verified: callback inserts `plan='Free'`. No route updates `accounts.plan`. | A plan picker, a query parameter, or a preview membership store in connected mode. |
| Staff is a separate identity grant. | Paying or owning an account is not site administration. Verified: `staff_roles` is selected by the API and inserted only by `scripts/grant-review-role.mjs`. | A hidden admin switch, or treating Ultra as staff. |
| Connected and preview builds stay distinct. | Preview contains fictional people and simulated money. Verified: build-time `NEXT_PUBLIC_MATLAO_MODE`. | One deployment that flips mode at runtime, or shipping `preview` to `staging.matlao.com` or production. |
| v10 is the UI reference. v7 and v8 are history. | Owner clarification recorded in `AGENTS.md` and `docs/PROTOTYPE-V10-INTEGRATION.md`. The v7 mark was restored because v10 brought it back. | Copying the whole prototype, or treating a prototype commercial rule as an approved price. |
| Frontend work may continue beside acceptance. | The owner said the earlier frontend exclusion applied only to one infrastructure prompt. | Freezing the UI, or pausing acceptance to chase visual parity. |
| Human review is the publication path. | Transcription and AI articles have no qualified provider. Verified: `publish-post` moves a post to `needs_review` and does not write a transcript. | Padding an article to 300 words, or setting `article_origin` to `ai_assisted` without a real pipeline. |
| Hair is the only publishable domain. | Other domain ids exist so feeds and the domains page can name them. Verified: `parsePostInput` rejects anything except `hair`. | Enabling a second domain because the registry lists it. |
| Commerce, promotions, and organization management stay off. | Money, refunds, and org membership have no accepted provider or terms. Verified: capabilities hard-coded false. | Wiring the preview shop or plan screens into the connected server. |
| Official shop, member offerings, and FLAIROC products are different things. | FLAIROC must not show a price on Matlao. Dispatch rules for official goods are specified and not simulated. | A single "product" widget that mixes the three. |
| One own offering on the author's own post. | Products must not ride someone else's post. Geography exemption does not override blocks. | Attaching an offering by post id from the client without the ownership checks. |
| Free follow limit governs new incoming follows only. | Existing followers stay. Verified in `setFollow` and grace handling. | Deleting followers when a Free account is over a count. |
| Comments stop at three levels. | Product rule in `AGENTS.md`. Verified: depth column max 3, with `reply_to_id` when a reply would have been deeper. | A fourth nested level. |
| Public content excludes private narration, source transcripts that are private, and extra private context. | Privacy boundary. Verified in `projectPosts`. | Putting `privateContext` on a public DTO "for the owner view" without an owner check. |
| Do not invent missing facts. | Articles and places must be grounded. Place catalogue starts empty. Staff approval creates fine places. | Seeding famous cities, or generating an article to pass a word count. |
| Cancellation and refund are separate, and nothing is dispatched while payment is missing. | Commerce is not live. The rule is recorded so a future checkout does not collapse those states. | A preview order marked paid. |
| December 8 prices and quotas are proposals. | `AGENTS.md`. The 1 GiB cap and 64 MiB upload are operating limits. | Selling a six-tier storage matrix. |
| Online renewal stays off until the shared realm proves refresh rotation and replay rejection. | A short session is honest. Lengthening it in the client would hide expiry. Verified: default `ACCESSLOBBY_SESSION_RENEWAL_ENABLED` is false. | Raising the provider lifetime, accepting expired tokens, or enabling the flag to make Studio feel stable. |
| Application rollback does not reverse additive migrations or restore an older dump. | `0008` and `0009` stay with their rows. Restoring a pre-social or pre-draft dump deletes newer data. | `compose down -v`, or copying `/opt/matlao/backups/matlao-20261211T105139Z.dump` onto the live volume. |
| One integration owner for root manifests, the lockfile, shared migrations, and the API contract. | Parallel agents otherwise split the contract. | A second lockfile, or editing `pnpm-lock.yaml` and migrations in two lanes at once. |
| Do not bypass AccessLobby deployment and restore gates. | Identity and backup are operator-owned. | Recreating the tunnel, Access app, client, or bucket because an older paragraph says they are missing. |
| The demo chooser is not authentication. | It exists so the prototype can be demonstrated. | Importing `getActorId()` into a connected page. |
| Real sign-in stays visible. | Guests must be able to enter. Neutral photo labels. No fictional portrait or handle on a real account. | Replacing the sign-in link with a sample face, or labeling every photo an AI concept. |
| A handle, biography and portrait are saved by that account. | Public biography length and links follow the stored plan: Free and Basic have none, Plus and Pro have 3,000 plain-text characters, Max and Ultra have 5,000 and http(s) links. The portrait is one ready library image owned by the account. | Inventing `@handle` or a sample face when the field is empty, or letting a viewer edit another account. |
| Connected post pages stay noindex until real SEO routes exist. | A query-string post is not the public canonical URL. | Removing `robots` noindex from `/post/` to "help launch". |
| Failed and pending media use honest copy. | "This file is unavailable." and "This file is being prepared." | A blank frame or a catalogue filename invented on the client. |
| Unsent form state is not an autosave promise, except the explicit server draft. | Full reload loses `File` objects. The draft row is the persistence that was actually built. | Porting the prototype autosave and calling it done. |
| Idempotency keys are part of the contract. | Repeating a request must not create a second post. Changing the body under the same key is a conflict. | Dropping `clientRequestId` to "simplify". |
| Jobs are the only background work. | The worker is a process boundary, not a second business service. | A new queue product, or running ffmpeg inside the HTTP request. |
| Immutable originals, sanitized renditions. | Bytes land in `incoming/`, then a server copy to `originals/`, then a rendition. | Serving the upload bytes as the public file. |
| Runtime database role cannot grant staff or rewrite migration history. | Verified by `ops/check-database-roles.mjs` and the CI step that runs it. | Using the migrator URL as `DATABASE_URL` for the API. |
| CI publish is main-only. | `.github/workflows/verify.yml` job `publish`. | Assuming a green pull request updated GHCR or the staging host. |
| Staging and production are different hosts, keys, issuers, and registries. | Documented SSH targets: the staging server and the production server. | Copying the staging issuer or the host-local image digest onto production. |
| Keep personal and organization ownership distinct. | Org sign-in needs a membership-selection contract that does not exist. | A dropdown of account ids posted by the browser. |
| Neighbor applications on the staging host stay up. | Headless shops and AccessLobby are not this repair. | A Compose project that attaches to their routes or publishes Matlao on a public port. |
| Secrets stay out of git and out of chat. | Setup notes were redacted after an earlier readable copy. | Pasting `.env`, signed URLs, or the tester's email into docs. |

## Alternatives that were rejected or left behind

| Alternative | Evidence | Current choice |
| --- | --- | --- |
| Local password or fixture login in connected mode | Explicit comment in `apps/api/src/auth/auth.config.ts` and `apps/api/src/auth/README.md` | AccessLobby only |
| `AUTH_MODE=disabled` as a developer identity | README tells local setup to use it until a callback exists. Code turns login into 503. Anonymous `/me` still returns 401 so CI smoke can pass. | Disabled means "sign-in unavailable", not "logged in as a fixture" |
| Latest posts as a stand-in for For you | `docs/CURSOR-HANDOFF.md` says that substitution was withdrawn on 10 December 2026 | Server modes `discover`, `following`, `surprise` |
| Reducing v10 until it fits the old API | Handoff says to build the missing API instead | v10 is the interaction target; the API may grow |
| Public Traefik route and a new origin certificate | Older path was retired. Direct origin requests returned 404. | Cloudflare tunnel plus Access |
| Ubuntu SSH user | Owner correction on 9 December 2026, recorded in `docs/CURSOR-HANDOFF.md` and `docs/WINDOWS-SSH.md` | The administrator account in the private operator record, with the operator's existing keys. This audit did not test SSH. |
| Drizzle as the query layer | Dependency is installed and `this.orm` is assigned | Raw SQL through `DatabaseService.query` |
| Preview service worker on the connected origin | Connected session startup unregisters it | No offline worker for private data |
| Self-serve third-party attachment approval | Rows are `pending_review` and no reviewer route sets `reviewed_by` | Attachments from other accounts stay invisible. Quotas default to 0. |

## Constraints that are easy to "clean up" and should not be

- Presigned upload URLs go to B2 with credentials omitted. App cookies must not be sent there.
- `safeReturnTo` rejects protocol-relative URLs and paths under `/api/auth` and `/account`.
- Health ready fails if the image contains a migration the database has not applied. Shipping a new SQL file is a host migration, not only a code change.
- Migration checksums are the file bytes. Do not rewrite an applied file. Add `0010_...sql`.
- Windows CRLF checkouts do not hash to the Linux checksum. See the issues document.
- `GET /api/health/ready` and `/live` are public and unauthenticated. They must not grow into data exports.
- The global error filter hides 500 details. Do not log request bodies, tokens, or database URLs from a new catch block.
- Preview tests passing is not production evidence. Say which command ran and which journey was not run.

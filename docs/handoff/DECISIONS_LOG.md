# Matlao decision history

Append new entries. Keep each original decision and its evidence. A change receives a new ID that names what it supersedes, the reason, effective scope and consequences. The date below distinguishes an owner's decision from the date on which an existing rule was documented. Alternatives illustrate the trade-off unless the record explicitly says they were proposed.

## M-001 · 11 December 2026 · Shared repository memory

**Accepted by owner.** Use [AGENTS.md](../../AGENTS.md) and the three tracked handoff files for every agent. An editor's private memory, a historical export or a conversation alone cannot give a new collaborator a verifiable account of the current implementation.

**Consequence.** Maintain a single live tracker with the implementation. While the default branch has only introductory material, its entry pages route agents to the working copies identified by [the master](README.md). On integration, the merged files take over. Never maintain separate ChatGPT, Cursor or Claude histories. Without write access, provide a complete unapplied patch and disclose the limitation. The handoff remains pending until the actual files are updated.

## M-002 · 9 December 2026 architecture record · One application, separate worker

**Established.** Keep the TypeScript web and NestJS API in a pnpm workspace with PostgreSQL for durable state and jobs. A separate worker handles slow media work with the API's domain logic. Splitting every capability into an independent service would add coordination and failure modes before the first product journey is proven. Stable identifiers and adapters keep a future provider change possible. Use compatible additive migrations and qualify both the worker and API against the installed schema. [Architecture](../ARCHITECTURE.md) · [worker](../../apps/api/src/worker.ts).

## M-003 · 9 December 2026 architecture record · Identity and local authority

**Established.** AccessLobby authenticates the issuer and subject. Matlao authorizes the acting account, resources, staff grants and plan on the server. Email matching could merge unrelated people. Prototype account choices could fabricate privileges. Connected mode is the default and preview remains explicit. Missing identity configuration leaves sign-in unavailable. Local sign-out, cross-application logout and provider revocation need separate evidence. [Authentication](../../apps/api/src/auth/README.md) · [API contract](../API-CONTRACT.md).

## M-004 · 9 December 2026 architecture record · Private originals and human publication

**Established.** Store private originals in B2 behind account-owned asset IDs. Publish eligible renditions only through authorized uses. Reusing a file avoids duplicating storage while preserving consent and usage checks. A public bucket or client-only visibility switch would bypass that boundary. Hair is the first enabled domain. Require collection, fine locality, separate narration and rights. Human reviewers verify grounded content until automated enrichment qualifies. This adds review time and forbids inventing content to reach a word count. [Architecture](../ARCHITECTURE.md) · [publication checks](../POST-REPAIR-ACCEPTANCE-2026-12-10.md).

## M-005 · 9 December 2026 owner clarification · v10 governs interaction design

**Supersedes the v7/v8 design baseline and the earlier prompt-specific frontend exclusion.** Preserve [v7](../PROTOTYPE-V7-INTEGRATION.md) and [v8](../PROTOTYPE-V8-INTEGRATION.md) as history. Use [v10](../PROTOTYPE-V10-INTEGRATION.md) for the social experience, including the restored mark, inclusive language and neutral media numbering. Work in bounded connected slices and add missing backend capabilities. Wholesale demo imports would replace genuine sessions, permissions and persistence. Reference adoption alone establishes neither visual acceptance nor commercial approval.

## M-006 · 9 December 2026 architecture record · Commerce remains gated

**Established.** Keep member offerings separate from the official shop and FLAIROC. Model cancellation, refund progress and paid delivery independently. Simulated payments and provisional pricing would promise benefits or dispatch without reconciliation. Leave billing, promotions, checkout and destructive cleanup disabled until their approvals and operational checks exist. [Commercial rules](../ARCHITECTURE.md#commercial-policy-retained) · [launch gates](../LAUNCH-STATUS.md).

## M-007 · 10–11 December 2026 implementation record · Recovery and concurrency

**Implemented in stages.** An open form alone cannot recover a saved draft after reload. Persist acknowledged drafts per account, reject conflicting changes and keep stale tabs from recreating discarded rows. The same-account fixes in `570ff00` and `20c6bb8` follow failures on the earlier releases. This does not promise recovery of unsent file bytes or private data across accounts. Online renewal remains off in the recorded staging configuration. [Recovery history](../SESSION-UPLOAD-RECOVERY.md) · [migration 0009](../../apps/api/migrations/0009_post_drafts.sql) · [staging checks](../STAGING-SETUP-RECORD-2026-12-09.md).

## M-008 · 11 December 2026 implementation record · Collection-first profiles

**Implemented with partial acceptance.** Present real collection covers and published posts before detail. Use initials when no portrait exists. Keep owner-only editing, handle uniqueness, eligible portraits and plan-limited biography data on the server. Invented identity fields or a browser-only editor would misrepresent public records. The added schema requires migration 0010. Owner display evidence cannot establish guest, blocked viewer or saved-edit outcomes. [Contract](../API-CONTRACT.md) · [profile migration](../../apps/api/migrations/0010_account_profiles.sql) · [portfolio](../../apps/web/src/features/connected/ProfilePortfolio.tsx).

## M-009 · 11 December 2026 · How handoffs stay consistent

**Implementation of M-001.** Tool-specific entry files point to the shared rule. The master owns navigation, the tracker owns current evidence and the log preserves decisions. Earlier runbooks retain historical detail. A lightweight repository check catches missing files, broken entry points and edited decision history. It cannot prove a person read a file or that a claimed deployment occurred. The next agent must check the evidence independently.

For a new entry use the next free ID, effective date, subject, authority and state, chosen approach, alternatives and reasons, impact and constraints, relevant paths or evidence, and any superseded ID. Append corrections instead of rewriting this record.

## M-010 · 11 December 2026 · One live handoff and a dated Cursor audit

**Continuity decision implementing M-001 and M-009.** Preserve the [nine-file Cursor audit](../../cursor-handoff/README.md) at its historical scope. Its internal directions to refresh a separate tracker or decision history conflict with the shared protocol and are retired. Rewriting the audit would obscure what was known at the time. Maintaining two current versions would recreate the drift already visible in the migration count and next steps. Use the [handoff](PROJECT_HANDOFF.md) to reconcile the two, with engineering and operating detail in supporting guides. Update only the shared memory for current work.

## M-011 · 11 December 2026 · Scope of account editing and social actions

**Implementation clarification to M-008.** “Owner” there identifies the active account whose profile is being edited. [AuthService.assertMutation](../../apps/api/src/auth/auth.service.ts) accepts owner or editor membership. [Profile PATCH](../../apps/api/src/content/content.controller.ts) also checks the target account. This distinction matters before enabling delegated access. The observed personal owner does not demonstrate delegated or organization support. Site review remains a separate grant. Neither a plan nor a profile edit may grant it.

**Existing policy, recorded for continuity.** Use the [contract](../API-CONTRACT.md) and [engagement service](../../apps/api/src/content/content.engagement.ts). The Free threshold applies to new incoming follows based on the target's 20 eligible outgoing follows. Maintain existing relationships except for explicit unfollow or block. A qualifying block at the threshold grants a 72-hour grace period. This avoids silently deleting a social network or penalizing an involuntary drop. Replies beyond level three retain the addressee at the third level. Enquiries belong to their participants and retain an offering snapshot so later listing changes cannot silently alter the terms being discussed.

## M-012 · 11 December 2026 · Priority after source comparison

**Handoff recommendation based on verification, pending engineering resolution.** The [Saved comparison](PROJECT_HANDOFF.md#saved-comparison-and-test-cases) is complete at source level. Before extending the surfaces that render posts, verify the per-post narration boundary with isolated multi-item persistence tests. The focused check in the [tracker](IMPLEMENTATION_STATUS.md) identified an unresolved privacy issue. A passing single-item test does not establish all page-level behavior. Keep live data and detailed incident evidence out of public documentation. This changes the recommended order of investigation. It preserves M-004 and M-005, existing product scope and the separate independent-person acceptance gate.

## M-014 · 11 December 2026 · Blocks hide comments for the viewer

**Implementation decision by the agent on the owner's instruction to fix review findings.** A block in either direction already hides posts and stops interaction. It now also hides that person's comments from the viewer's comment list and card preview. The viewer's own comments stay. Replies to a hidden comment stay visible without naming its author, so a conversation is not silently cut. Guests and unrelated members see the discussion unchanged, and counts are unchanged. Removing the whole reply thread was rejected because it would hide other people's words. M-013 is recorded on the branch `docs/public-cleanup`. [Engagement service](../../apps/api/src/content/content.engagement.ts) · [test](../../apps/api/test/content.persistence.test.ts).

## M-015 · 11 December 2026 · A narration belongs to one post

**Owner decision, implemented on `fix/review-findings`.** A narration and its transcript can never be reused on another post, public or private, by anyone including the owner. It appears in the owner's Library, where it can be played or deleted, but the app offers no download. This supersedes the earlier informed-consent path for public reuse of a previously private recording (`allowPublicNarrationReuse`, error `public_narration_reuse_confirmation_required`); the column stays for history and is always false for new posts.

The server refuses a recording that any earlier post holds, including a deleted one, with `narration_already_used`. Only a submission whose processing failed releases it, because it was never shown. Staff approval also refuses a post whose recording another post holds, so older shared data cannot be published again. On the owner's choice of 11 December, a narration that belongs to a live post cannot be deleted from the Library; the owner deletes the post first (new owner `DELETE /posts/:id`). The alternatives were taking the post down automatically, or leaving it up without audio, which breaks the narration rule. Deleted posts and recordings keep tombstone rows for ownership, quota and moderation history; stored files are removed and the transcript and private context are cleared. Download prevention is limited to the app's controls and inline delivery: any browser can capture audio it plays. Storage charge release for deleted recordings is not built. [Migration 0012](../../apps/api/migrations/0012_owner_deletion.sql) · [content service](../../apps/api/src/content/content.service.ts) · [media](../../apps/api/src/media.ts) · [Library](../../apps/web/src/features/connected/Library.tsx) · [tests](../../apps/api/test/content.persistence.test.ts).

## M-016 · 11 December 2026 · Preview mode leaves the web app

**Owner decision (takeover review answer, 11 December), implemented on `refactor/remove-preview-mode`. Supersedes the clause of M-003 that preview remains explicit.** The web app has one build: the connected app backed by the API. The browser-local preview mode, its route group, sample data, local stores, offline export, service worker build and their tests were deleted. Keeping two rendering paths in one package doubled the review surface, kept simulated accounts and commerce one environment variable away from a deployment, and was no longer the design reference. The approved design reference is the v10 prototype, kept unchanged in `references/prototypes/v10` and described in [the v10 map](../PROTOTYPE-V10-INTEGRATION.md). Old preview addresses still open `/unavailable/`, and the app still unregisters an old preview service worker and clears its cache. Files were removed only when no App Router entry reached them; two narration-duration checks moved to a new test. The `fake-indexeddb` development dependency is now unused but stays until the integration owner updates the root manifests and lockfile. Unused preview selectors in `globals.css` were not pruned. Git history keeps the removed code. [Web README](../../apps/web/README.md) · [next.config.ts](../../apps/web/next.config.ts).

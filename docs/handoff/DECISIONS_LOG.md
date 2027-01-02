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

## M-017 · 11 December 2026 · The owner's own 8 December rules, recorded

**Owner-specified on 8 December 2026 in the blueprint chat, recorded by the agent after reading the project files on 11 December. Not yet confirmed for production.** These rules were written by the owner but held in no decision record, so agents treated some as AI proposals. Only the prices and quotas in that chat were AI proposals; those stay unapproved. Commerce, billing and promotion stay off (M-006) until the owner confirms launch terms.

- Plans: Free, Basic, Plus, Pro, Max and Ultra appear only under an Upgrade menu for signed-in members. Everyone starts on Free, which Free members do not see; higher plans see it as a downgrade.
- Interest selection and suggested follows are optional onboarding steps.
- Free, Basic and Plus may add ten post videos a month (enforced). Every product or service needs an image; Pro and above may add video (enforced). Only Pro and above may stop others attaching services to their posts (enforced). Bios: 3,000 characters on Plus and Pro, 5,000 with links on Max and Ultra (enforced).
- Promotion: own or any post, never a product or service; top three slots on archive, tag and search pages; must target a country, a town is optional; minimum USD 1; a click adds 300% of the impression cost, an enquiry 500% with no click cost.
- Billing: monthly, quarterly or annual by choice. Reminders 7, 3 and 1 days before, on the day, and 2, 3, 5 and 7 days after; then benefits end and the account moves to Free. After 30 days without renewal the higher plan's data and additions are deleted. A late payment does not reset the billing cycle. Deletion must respect M-015: it cannot strand a post without its narration.
- Seeds: 50 to 100 staff-managed accounts with real logins and mixed plans, 5 to 20 image posts each with AI-generated images, no video, no products or services.
- Official shop, FLAIROC and delivery terms as recorded in [ARCHITECTURE](../ARCHITECTURE.md) and [LAUNCH-STATUS](../LAUNCH-STATUS.md): admin-only selling, Ghana by default, FLAIROC without prices in a new tab, no pay on delivery, declined delivery fee means cancel and refund.
- From the original voice brief: narration describes the media and must not be a song; enquiries are not live chat; post pages show related posts; wording stays role-neutral and the design must not copy another brand.

Older owner wording superseded by later owner wording: two comment levels (now three), country-level location (now a fine locality), "focus is not the socialness" (now social-first). Open owner questions from the same sources, not decided: whether the AI label is hidden from search engines and how many posts a guest sees before signing in. Three further questions were answered the same day (M-018). Sources are in the project files, which stay outside this public repository.

## M-018 · 11 December 2026 · Download scope, automatic articles and public transcripts

**Owner decisions, 11 December 2026, answering the project-file review.**

1. **"No download" covers narration only.** M-015's rule does not extend to photos, videos or an account export. Those remain allowed in principle; neither is built yet.
2. **AI articles publish automatically.** This restores the owner's 8 December instruction: once the article is ready it goes live, and the creator is notified to review and edit it in a minimal rich-text editor. It supersedes the human-publication clause of M-004 for posts the automatic writer can complete. The agent had recommended keeping staff review until an automatic writer exists and is tested; the owner chose otherwise. The existing rules still bind the writer: at least 300 grounded useful words, no invented facts, an "AI-assisted" label, and private context used as source but never shown. A post the writer cannot ground stays with staff review rather than being padded. The providers were chosen later the same day (M-019).
3. **Public narration shows its transcript to everyone; private narration never does.** This matches the API contract and the per-post projection fixed in PR 2. AGENTS.md's "source transcripts" means the transcript of a private narration.

## M-019 · 11 December 2026 · ChatGPT or Claude writes articles, chosen by an admin, with costs shown

**Owner decisions, 11 December 2026: "we will go with A and chatgpt for now. we will build B and C later", then "I said claude and chatgpt. the operator or admin of the app will choose. the cost should be include in the setting configyration point".** Implemented on `fix/audit-findings`.

- **Transcription (A):** OpenAI's cloud transcription (`gpt-transcribe`, list price USD 0.0045 a minute), English by default. Claude does not accept audio, so OpenAI transcribes whichever writer is chosen. Own-server Whisper (B) and testing on Ghanaian voices (C) are deferred; they can register as other transcribers.
- **Writer:** ChatGPT (OpenAI Responses API) or Claude (Anthropic Messages API), both with strict JSON output and the same grounded brief. A Matlao admin, not a moderator, chooses the writer and model in **Settings › Automatic articles** (`/settings/articles/`). The choice is stored in `platform_settings` and audited. Until an admin saves a choice, the operator's `MATLAO_ARTICLE_PROVIDER` (default `openai`) applies.
- **Cost at the point of choice:** the settings page lists every offered model with its price per million tokens, an estimated cost per article and per 1,000 articles, and the last 30 days of estimated spend from a new `article_runs` ledger. List prices were checked on 11 December 2026 from the providers' published pricing (Claude prices from Anthropic's model table; GPT-6.2 Sol, Terra, Luna and gpt-transcribe from OpenAI's docs; GPT-6.2 Astra from two pricing summaries, not OpenAI directly). Admins can correct any price. Estimates are not the bill.
- **Keys stay with the operator.** `OPENAI_API_KEY` and `ANTHROPIC_API_KEY` reach only the worker container. The worker reports yes/no flags for which keys are present; no key is stored in the database or shown. `MATLAO_AUTO_ARTICLES=true` is still the master switch.
- **Agent choices, open to change:** default writer ChatGPT with GPT-6.2 Sol (mid-priced); default Claude model Claude Opus 5.5; Claude Opus 5.5 and Sonnet 5.5 requests opt into Anthropic's server-side fallback so a policy decline can be retried on another Claude model, and a final decline sends the post to staff review. OpenAI requests set `store: false`. The creator's private context is sent to the chosen provider as source material, as M-018 requires, but the brief forbids quoting it.
- **Dependency:** `@anthropic-ai/sdk` added to `apps/api` (lockfile updated, frozen install passes). OpenAI is called with `fetch`, no new dependency.

[Settings](../../apps/api/src/enrichment/settings.ts) · [OpenAI](../../apps/api/src/enrichment/openai.ts) · [Claude](../../apps/api/src/enrichment/anthropic.ts) · [Migration 0014](../../apps/api/migrations/0014_article_settings.sql) · [Settings page](../../apps/web/src/features/connected/ArticleSettings.tsx).

## M-020 · 11 December 2026 · Staff AI panel, managed accounts, seeding and one moderation system

**Owner specification, 11 December 2026 (thread message at 19:37 Accra), with one card answer.** Recorded in full here because it changes several standing rules. Built in stages; only stage 1 exists so far.

- **Inputs to keyword research and articles:** narration transcript, image and video descriptions, caption, tags and hashtags, domain, categories, location and other post metadata. A post may hold any mix of one or more images and videos.
- **Staff AI panel (stage 2, not built):** a keyword list visible to staff only, editable by staff with the article, and a regenerate action. On an ordinary member's post staff may edit only the article and keywords, never the creator's own content, and once the creator edits or approves the post staff can no longer edit anything; they can only moderate. Earlier article versions are kept.
- **Moderation (stage 1, built on `feat/moderation`):** one path for posts, products and services by any account: flag, clear flag, move back to draft, hide, restore and delete, each with a reason from a fixed list ("Other" needs a note), recorded with staff member and time. Hide and draft notify the owner; flags are internal. Staff (admin or moderator) may moderate; whether delete should be admin-only is open.
- **Managed accounts (stage 3, not built):** a separate role and portal lets staff create accounts, manage them and act as them. These accounts cannot sell, buy or send enquiries; they can follow, post, comment and react; narration is optional for their posts. This is an owner-approved exception to the narration requirement in AGENTS.md for these accounts only. Staff holding the role can always edit everything on these posts; other staff can edit only the article and keywords until a role holder edits or approves, then only moderate.
- **Seeding (stage 4, not built):** 100 to 500 managed accounts with 20 to 50 posts each, created manually, in batches, by import, CLI or API through the same validation. This supersedes M-017's 50 to 100 accounts with 5 to 20 posts. **Card answer:** seeded profiles carry a visible "Curated by Matlao" label, and their posts keep backdated publication dates of 6 to 10 months. The agent recommended labels with real dates; the owner chose labels with backdates.
- **Rankings (not built):** top 100 female and top 100 male hairstyles per country for each year 2020 to 2026, West Africa first. The agent will not invent rankings; a data source is an open owner question.
- **Unchanged:** the follow-20 rule stays.
- **Open owner questions:** how staff sign in as managed accounts (recommended: audited switch-in from the portal, since AccessLobby is the only login system), the ranking data source, and the keyword source (recommended: the AI writer first).


## M-021 · 11 December 2026 · Staff AI panel built (M-020 stage 2)

**Agent implementation of the owner's M-020 specification, on `feat/staff-article-panel`.** Staff (admin or moderator) can see and edit a post's search keywords and article and queue a regeneration. Regeneration rewrites from the stored transcript, post details and keywords and never re-transcribes. Every article change is kept in `article_versions`. Keywords never reach member or public projections. The creator's "Approve article" or own edit locks the article and keywords against staff, who can then only moderate. Pending the owner's answer on keyword research, the writer itself returns 5 to 15 keywords drawn only from the post material. Image and video descriptions and hashtags are not stored inputs yet; they come with managed accounts (stage 3). [Migration 0016](../../apps/api/migrations/0016_article_keywords.sql) · [staff panel](../../apps/web/src/features/connected/StaffArticle.tsx).

## M-022 · 11 December 2026 · Curated accounts: switch-in, rankings, keyword sources and backdate window

**Owner answers, 11 December 2026 (thread messages at 19:49 and 19:54 Accra).** They answer the open questions in M-020 and change one detail of its card answer.

- **Sign-in as managed accounts:** "Staff with the right role for such accounts switch into the account from the portal, with every action logged, and no passwords to store." Built on `feat/managed-accounts` as the `account_manager` staff role, the `/curated-accounts/` portal and `POST /auth/switch-account`.
- **Rankings:** top 100 hairstyle rankings for 2020 to 2026 come from search trends, surveys and similar sources. From 2027 there are two rankings: one from Matlao's own activity and one from search trends and surveys. Not built; no ranking may be invented.
- **Keyword research:** start with keywords from the AI writer, from search trends and from DataForSEO, aimed at local SEO. The project files already ask that each keyword keep its source, geography, language, date and real metrics, and that search volumes are never manufactured. Only the AI writer's keywords exist so far (M-021).
- **Backdate window (supersedes "6 to 10 months" in M-020's card answer):** seeded posts get natural, random original dates between 10 months ago (oldest) and 2 weeks ago (newest), counted from when each is posted. A staff member posting manually as a curated account may pick any date and time within the last 10 months, including now. The server enforces the 10-month limit and refuses future dates; the seeding window lives in `naturalBackdate()` for stage 4.
- **Agent choices, open to change:** curated sessions cannot open the portal or switch onward, the curated label is shown next to the name on posts, feed cards, Explore tiles and profiles, and a banner shows on every page while a staff member is switched in.

## M-023 · 11 December 2026 · Posts go live before their article; AI work is recorded as the AI's

**Owner decision, 11 December 2026 (thread message at 20:01 Accra):** "after a creator submits their post for the first time, it goes live even while ai writer is still working on the article in the background. the article is published live to the post once its been complete and the creator is informed to go check. even if the article is generated, it should be see as AI action to the staff not as staff action." This supersedes M-018's "a post goes public once its article is ready" for automatic articles.

- With automatic articles on, a post is published once its media and narration checks pass. A separate `write-article` job transcribes and writes; the article then appears on the post and the creator is notified to check it, approve it or edit it.
- Article versions written by the writer are stored as source `ai` or `regenerated` with no staff identity, and staff screens label them "Written by the AI writer" or "Rewritten by the AI writer" (a staff request is shown as "at X's request", not as X's work).
- **Agent choices, open to change:** if the writer cannot ground 300 words, refuses or keeps failing, the post stays live without an article and staff write it from the review queue ("Live posts that need an article"); before this change such posts were held back. With automatic articles off, posts still wait for staff review before publication, because nothing would otherwise write the article. A narration that already belongs to another post still holds the post for review.

**Owner card answer, 11 December 2026 (20:03 Accra), moderation scope:** "Also reported private messages". The M-020 moderation tools (flag, hide, restore, delete with listed reasons and history) will extend to comments, place reviews, profile photos and bios, and to private enquiry messages only after someone reports one. Not built yet.

## M-024 · 11 December 2026 · Curated accounts default to the highest plan; moderation reaches comments, profiles and reported messages

**Owner decision, 11 December 2026 (thread message at 20:08 Accra):** "by default, Curated accounts should have the benefits of the highest paid user plan that does not contradict its rules. also their palns can be normal changed by the account manager role staff." New curated accounts start on Ultra; account managers change the plan from the portal (audited). The curated rules still win over any plan: no selling, buying or enquiries, and narration stays optional.

**Built for the M-023 card answer ("Also reported private messages").** The moderation tools now cover comments (hide, restore, delete, flag), profile photos and bios (hide, restore, delete clears them; the account stays), and private enquiry messages, which staff can read or act on only after a participant reports one. A hidden portrait is no longer served to others. Place reviews in this codebase are staff locality decisions, not member reviews, so there was nothing member-written to add there. Agent choices, open to change: a hidden comment or message shows a placeholder to everyone, including its author; staff may close a message report with no action.

## M-025 · 11 December 2026 · Posts always go live; admin area; creators see AI work as the AI's

**Owner decisions, 11 December 2026 (thread message at 20:23 Accra):** "creator see AI work labelled "Written by the AI writer" or "Rewritten by the AI writer", never as a staff member's work." "If automatic articles are turned off on the server, posts by Creators still go live as in other social media without waiting for a review." "also the automatic article settings, health, writers, etc should be in admin settings." This supersedes the agent choice in M-023 that kept posts in review when automatic articles are off.

- With automatic articles off, a post goes live once its media and narration checks pass and its article waits for staff (`article_status` `needs_staff`). No transcript or article is invented. A narration shared with another post is still held for review.
- The creator sees the article's history on their own post, for example "Written by the AI writer, then edited by you". The public label stays "AI-assisted article".
- A new staff area at `/admin/` links to each tool a role can use. Article settings moved to `/admin/settings/articles/` (the old address redirects) and gained a health section: article jobs by status, posts being written or waiting for staff, and a warning when the worker has not checked in for five minutes. The worker now reports every minute.

**Same message, recorded for the next steps (not built in this change):**
- "an account can be an individual or an organisation (and there are several types of organisations) as you know is done by or in AccessLobby." AccessLobby's current contract has a personal context and flat organisations with owner, administrator and member roles; its account-architecture audit lists company or business, supplier, farm, school, agency, manufacturer, retailer, logistics company, nonprofit and professional organisation as examples, and leaves legal kind and verification open (its Q-004). AccessLobby stores no organisation type yet.
- Reviews of products and services by people who enquired with the creator or bought in the shop, labelled with how they dealt with the seller, and protection against a seller deleting an offering to erase bad reviews.

## M-026 · 11 December 2026 · Verified product and service reviews that sellers cannot erase

**Built for the owner's request in M-025:** "writing Review should be available on a product or service to users who enquire about creator products and services and in the main app store. other should see that the review was left by someone who purchase in the shop or enquired with the creator. also how will a be creator/seller who want to evade consequently by deleting their service or product so that the bad reviews will also be gone?"

- Only someone who sent an enquiry about the offering can review it, and the review shows "Enquired with the seller". "Bought in the Matlao shop" is reserved for when the shop has checkout; the shop lists nothing today, so no purchase review can be verified yet.
- Against evasion: reviews belong to the seller as well as the offering. Sellers archive offerings and cannot delete them; archived and Matlao-removed offerings keep their reviews on the seller's profile, marked "no longer listed", and in the seller's overall rating. Sellers cannot edit or remove reviews; they get one public reply each. Only staff remove a review, through the moderation system with a recorded reason.
- **Agent choices, open to change:** one review per person per offering, editable by its author until moderated; an enquiry ignored by the seller still qualifies; blocked people's reviews are hidden from each other only.


## M-027 · 11 December 2026 · Articles list, generation in bulk, health suggestions and automatic resume

**Owner decisions, 11 December 2026 (thread message at 20:50 Accra), approving the PR 10 proposals:** "there should be a list so staff know which post have no article or something else wrote and so that they can bulk activate generate the articles or do so one by one." On the creator's article history: "yes never mentioning the staff". On health: "if possible, suggestions of what should be done." "I agree with everything above. they are approved. also start everything else that does not require me or have any other blockers. Also if the limit or credit runs out, restart the activities and tasks automatically when ever the limit or credit is restored."

**Owner card answer, same time, organisation type:** "Chosen in Matlao, shown as stated". The organisation owner chooses the type in Matlao, and it shows as self-described until AccessLobby can verify types.

- `/admin/articles/` lists live posts with no article, being written, written by someone other than the AI writer, or written by the AI writer. Staff generate one post or up to 100 at a time. Posts the creator approved or edited are skipped with a reason.
- The creator's article history never mentions staff. **Owner correction, 11 December 2026 (21:10 Accra):** "no it should be AI not Matlao". All article work, including staff and reviewer edits, reads as the AI writer's ("Written by the AI writer", "rewritten by the AI writer"), and creator-facing article notices name the AI writer.
- The admin health section lists suggestions worked out from counts and worker flags, for example a missing key, a stale worker, an empty credit balance or posts without an article.
- A rate limit, overload or empty credit from OpenAI or Anthropic no longer uses up an attempt or hands the article to staff. The job waits 5, 10, 20, then every 30 minutes and resumes by itself; the first success clears the notice. Jobs blocked by a missing setting are retried every five minutes.
- **Agent choices, open to change:** the backoff steps; generating for a post that already has an article rewrites it and keeps the current one if the writer cannot ground a new one; account managers see only managed accounts in the list.

## M-028 · 11 December 2026 · Organisation accounts with a type stated by their owner

**Built for the owner's M-025 request and the M-027 card answer ("Chosen in Matlao, shown as stated").**

- Organisations and roles come only from AccessLobby's read-only membership projection (`GET /v1/my-organizations`, contract `accesslobby.memberships.v0.1`). Matlao keeps a local organisation account linked by the AccessLobby organisation ID. An owner or administrator brings the organisation to Matlao; members can then act for it. Roles map owner to owner, administrator to editor, member to viewer.
- Acting for an organisation rechecks the membership with AccessLobby on every write and fresh read, and at least every 30 seconds otherwise. It fails closed when AccessLobby is unavailable. An ended membership sends the session back to the person's own account. Opening, the type and an ended membership are audited.
- The organisation's owner chooses its type from AccessLobby's examples (company or business, supplier, farm, school, agency, manufacturer, retailer, logistics company, nonprofit, professional organisation) or "other" with a short description. Profiles show it as "Farm · as stated", never as verified.
- **Off by default.** The server needs `MATLAO_ORGANIZATIONS=true`, and AccessLobby must allowlist the Matlao client for `/v1/my-organizations`; whether it does was not checked. A household or informal group is not offered as a type, following AccessLobby's account-types guidance.
- **Agent choices, open to change:** only owners set the type; administrators can bring an organisation to Matlao; new organisation accounts start on Free; organisation accounts follow the ordinary plan rules.
- **Revised the same day, superseding the type list above.** The owner approved AccessLobby's shared organisation kinds ("yes, as described above. and build it as soon as possible so that Matlao and other peer apps can start using it.", recorded as accepted in AccessLobby ADR 023). Matlao uses option A from that record: it stores the owner's answer now, using exactly AccessLobby's ten values (`business`, `sole_proprietor`, `nonprofit`, `educational_institution`, `association`, `cooperative`, `community_organization`, `government_institution`, `project_organization`, `informal_group`), plus a separate free-text business category of 2 to 80 characters (for example, "Hair salon"). Supplier, seller, agency and similar are roles inside an app, not kinds, and there is no "other". Both are shown as "Self-described", with source `self_described_in_matlao`, and grant nothing. When AccessLobby ships `accesslobby.memberships.v0.2`, Matlao offers the owner to copy its values there and never copies or overwrites silently. Migration 0021 was edited in place because it is unmerged and was never applied anywhere.

## M-029 · 11 December 2026 · Seeding curated accounts by import, API and command line

**Built for M-020 stage 4 and the M-022 backdate rules, as approved work that needed nothing more from the owner.**

- Account managers import up to 100 curated accounts per call, each with an import key so a retried batch never duplicates them. New accounts start on Ultra (M-024).
- Posts are imported up to 50 per call per curated account and go through the same validation as the Studio, then the normal publish and AI-article pipeline. Without a date, a post gets a natural one between 10 months and 2 weeks ago; a given date must be within the last 10 months. A repeated submission reference returns the existing post. Each import is audited.
- The same service runs from the command line (`node dist/seed-import.js --manager <staff identity id> manifest.json`) for the operator.
- **Not built, needs the owner:** where seeded photos come from and who holds their rights. Imports use only media already uploaded to the curated account's library and only the text the import supplies; nothing writes captions, facts or rankings.

## M-030 · 11 December 2026 · Seeded photos made with AI, with a quiet label

**Owner decisions, 11 December 2026 (thread messages at 21:12 and 21:15 Accra):** "ALL OF these below are possible and shiuld be done but primarily, staff will give a details prompt to ai on the platform or outside Matlao, and the AI will create the very human realistic image for the post." The options were staff uploads Matlao has rights to, a licensed stock service, and photos from real creators. On labelling, the owner chose "Label them \"Made with AI\"" and added: "dont call attention to it as much as possible. the ai label should be easily missed and overloaked and forgotten."

- Account managers write a detailed prompt in the curated-accounts portal and the worker has OpenAI's Image API make the photo (default `gpt-image-2.5-flare`, rates checked 11 December 2026: $30 per million image output tokens). It goes through the ordinary media pipeline into that account's library. Every prompt gets fixed guidance for a natural, realistic photo with no text, logos or identifiable real people. The prompt is staff-only.
- Staff record where other photos came from: made with AI outside Matlao, owned by Matlao, licensed (credit and licence required) or given by a creator (credit required).
- Photos made with AI carry a small, translucent "Made with AI" note in the corner of the post photo and "(made with AI)" in its description for screen readers. It stays legible so it still counts as a disclosure.
- **Agent choices, open to change:** default portrait, high quality; the note shows on the post page, not on feed tiles; a stock-service importer waits until the owner names a service.

## M-031 · 11 December 2026 · Photo sizes, quality and a working Data Saver

**Owner message, 11 December 2026 (21:18 Accra), on photo sources:** "also pay attention to quality resoulution, data saver, dimnesions of the Matlao app should been or have, etc."

- The app shows photos mostly in 4:5 portrait frames up to about 680 pixels wide, and up to 900 pixels tall on the post page. Every photo keeps its 1600-pixel WebP (quality 82) and now also gets a 720-pixel WebP (quality 72), sharp on phones at 2x density. Browsers choose between them with srcset; album covers use the small one.
- Data Saver is now a working switch in the account menu. It follows the browser's Save-Data or reduced-data hint until the person changes it, loads only the small photos, shows one album cover instead of three, and stops videos preloading. It promises smaller photos only "where one is ready", because older photos are backfilled gradually.
- AI photos default to portrait (1024×1536), and the fixed guidance asks for the subject to be centred so the 4:5 feed crop keeps it whole.
- **Agent choices, open to change:** 720 and 1600 pixel widths and the quality levels; video renditions are unchanged (1280 pixels, H.264).

## M-032 · 11 December 2026 · Admin switches, budget and price updates for every AI feature

**Built for the owner's messages: "the admin setting should be able to turn it off. in fact all ai or cost consuming things or features should be able to be calculated (regular cost structure or pricings info updated cheaply), turn off or deactivead, etc by the admin or operator of the app." and "if possible all pricing updates a should also be automatic or at least click button to fetch and update."**

- `/admin/settings/ai/` lets an admin turn off automatic articles, staff rewrites (including bulk generation) and AI photos separately, set a monthly budget for all AI features together, choose the image model and edit image prices. Spend since the 1st of the month (UTC) is shown per feature. The operator's server keys and `MATLAO_AUTO_ARTICLES` still apply; these switches can only narrow them.
- A feature that is off, or a spent budget, refuses new staff requests with the reason. Work already queued is blocked and resumes by itself when the feature is on again, the budget is raised or the month changes. With automatic articles off, posts still go live (M-025). A blocked article job now keeps the post "writing" instead of handing it to staff, which fixes a gap from M-027.
- Neither OpenAI nor Anthropic offers a pricing API, so "Check prices now" reads their public Markdown pricing pages and compares them with Matlao's prices; nothing changes until an admin applies them. An optional daily check applies changes of up to 3 times the stored price by itself and holds bigger ones for an admin. A price that is not found is reported and kept, never guessed.
- The source guidance "Keep AI costs down without losing quality: spending caps, cheaper models for routine work, the top model when it matters" (the owner's AI collaboration instructions) agrees with this.
- OpenAI's pricing page lists GPT Image 2.6 (Flare and Sunburst) at the same prices as 2.5, so both are offered; the default stays GPT Image 2.5 Flare until an admin changes it.
- **Agent choices, open to change:** one budget for all features rather than one per feature; the 3-times limit for automatic price changes; months in UTC; staff-requested articles count as rewrites.
- **Not checked:** no request to the real pricing pages was made from the app; the API and worker need outbound HTTPS to `developers.openai.com` and `platform.claude.com`.

## M-033 · 12 December 2026 · Finishing the audit items: service approvals, follow sync and paging

**Owner instruction, 11 December 2026 (21:25 Accra):** "Start everything else that does not require me or have any other blockers." These were the open audit items with no owner decision outstanding.

- Staff now decide third-party services that creators asked to add to someone else's post. They appear in the review queue with the post, the provider and the relevance note. Approval re-checks the current state (post published, service active, provider on Plus or higher, post owner still allows attachments, no block either way) so a stale request cannot go live. The provider is told the outcome, and each decision is audited.
- A Follow button now agrees with every other Follow button for the same person on the page after any of them changes.
- The people list, public collections and the media Library now page instead of stopping at a fixed number. The Library uses newest-first keyset paging in pages of 200; people and collections use pages of 40 and stop after 2000 rows.
- **Agent choices, open to change:** page sizes; the 2000-row limit; the decline note is optional and stays staff-only.
- **Not done:** the follow-count item waits for account suspension, which does not exist yet.

## M-034 · 12 December 2026 · Keyword research records and sourced hairstyle rankings

**Built for the owner's answers in M-022:** keyword research starts "with keywords from the AI writer, from search trends and from DataForSEO, aimed at local SEO", and top 100 hairstyle rankings for 2020 to 2026 "come from search trends, surveys and similar sources", with "no ranking" invented. The project files ask that each keyword keep its source, geography, language, date and real metrics, and that search volumes are never manufactured.

- Staff (admins and moderators) import keyword rows exported from search trends or DataForSEO at `/admin/research/`. Each import records the source, a description of where it came from, country, language, an optional locality, the date it was read and the period it covers. Metrics are kept exactly as reported. Search trends rows take only relative interest (0 to 100); DataForSEO rows take volume, competition and cost per click. The database refuses metrics a source does not measure, and an empty cell stays empty.
- The AI writer's keywords stay on posts and are shown grouped by country with the number of posts. They have no metrics.
- Rankings are one list per country, year and audience (female or male), each with named sources, a description of the method and evidence on every entry. A list may be shorter than 100 when the sources rank fewer. Staff prepare drafts; only an admin publishes or withdraws. Published lists are public at `GET /rankings`.
- The database already allows a separate Matlao-activity ranking for 2027 onward; it is not built and cannot be typed in.
- **Agent choices, open to change:** staff paste exports instead of Matlao calling DataForSEO directly, because that needs the owner's DataForSEO account and is a paid service that the M-032 controls would have to cover; one import is up to 2000 rows; moderators may import and draft; female and male are the two audiences, as the owner wrote them.
- **Not built:** a direct DataForSEO or trends connection, use of these keywords by the AI writer, and a public rankings page in the app.

## M-035 · 12 December 2026 · All open pull requests merged; stock photo research

**Owner message, 12 December 2026 (08:03 Accra):** "Yes, you can merge everything that you can do yourself." The owner is also considering an admin switch so that members can use stock photos ("bring their own licences, using the free options, paying for licence and use through the Matlao subscription") and asked for 5 to 10 services to compare.

- PRs 1 to 19 were merged top-down into `main` with merge commits; `main` equals the last branch's tree. Merging to `main` builds and publishes container images in CI; nothing was deployed.
- The research compares Pexels, Unsplash, Pixabay, Nappy, Wikimedia Commons, Shutterstock, Adobe Stock, Getty Images, iStock and Magnific (formerly Freepik). The recommendation is free sources first (Pexels, Unsplash, Pixabay), Shutterstock as the first paid source, a quiet "Stock photo" label, and stock never passed off as a creator's own work. Paid API prices are not published and were not guessed. Not built; the owner decides.

## M-037 · 12 December 2026 · Services attach without approval; privacy settings; public rankings page

_Numbered M-037 because M-036 was taken by the moderation-boundary proposal (PR 32). Early commit messages on this branch say M-036._

**Owner instructions, 12 December 2026 (Accra):** "users whose plan allow should be able to attach their services without further approval. However, when reported, the attachment, post, reasons, etc can be review by staff. Also collections are created default public but those in basic plan and above can make their collection private. Those in plus plan and above can also make their collection seen by one assigned users. Those in pro plan and above can also make their collection seen by anyone with the link whether they are logged or not. Also add a public rankings page". On whether a private collection hides its posts, the owner chose "The collection page and listing are hidden, but each post stays public in the feed and search", adding "Media (videos, images, audio, etc) can also have privacy settings. the all fall with the same plan rules and benefits." Asked whether that meant each photo or video, the owner answered "Yes. also each media in the library has their own privacy settings and the defualt for all kinds of privacy settings is public."

- This supersedes the staff approval step of M-033 for new requests. A third-party service goes on a post as soon as the plan, quota, geography, block and relevance-note checks pass. Requests already pending keep the M-033 review.
- A report can name the attached service. Staff see the report reasons, the post, the service, its provider and the relevance note together, and can take the service off the post. The provider is notified and the decision is audited.
- Collections, posts and library files each have their own setting with the same plan ladder: everyone (all plans), only me (Basic), one chosen account (Plus), anyone with the link (Pro). All default to everyone. A downgrade keeps a stricter setting already chosen.
- A collection's setting hides only the collection page and listing. A post is hidden from the feed, search, profiles and lists only by its own setting.
- `/rankings/` shows the published hairstyle rankings from M-034, with sources, method and evidence.
- **Agent choices, open to change:** the one chosen account is picked by pasting a profile link; a library file's link opens only the file, and a link-only file inside a post shows only to its owner; only public posts take third-party services; the owner sees who a post is shared with, others see only that it is limited; a new link retires the old one.
- **Not built:** a people picker for the one chosen account, and a share page for a single library file.

## M-038 · 12 December 2026 · Launch ownership, environment facts and the 48-hour plan

**Owner instruction, 12 December 2026 (12:06 Accra):** take technical ownership and deliver "a usable Matlao production platform within 48 hours, supported by a sustainable CI/CD ecosystem", where "Production safety takes priority over development speed" and approval is needed before destructive, irreversible, high-downtime or costly changes.

- Facts from a read-only server inventory on 12 December are in [the launch assessment](../launch/LAUNCH-ASSESSMENT-2026-12-12.md): staging and production are separate servers; only staging runs Matlao (commit `3b7a9d7`, 10 migrations); production hosts several other live applications and no Matlao deployment; production's nightly Dokploy backup failed with 403 on 12 December.
- The brief's Frappe terms (bench, DocTypes) do not apply; Matlao keeps its existing architecture (Next.js web, NestJS API and worker, PostgreSQL, B2, AccessLobby). No rewrite.
- WooCommerce is not on the launch path because commerce stays off (M-017).
- `main` is the release branch; every merge goes to staging automatically once the deployment workflow exists; production receives the same image digests only with the owner's approval.
- Public launch depends on an AccessLobby production realm with self sign-up, email verification and password reset. Until it exists, the most that can honestly ship on matlao.com is an invite-only release.
- **Agent choices, open to change:** Matlao production as an isolated Compose project on the existing production server (internal network, no host ports, Traefik route, its own volume and B2 bucket) instead of a new server; staging release before any production work; production backup fixed before anything is added to that server.
- **Migration numbering:** the moderation design (PR 32) reserved 0028 to 0032. This branch of work takes the next number on main instead, because a reservation that is not yet a file would make later migrations run out of order. M-036 stays with PR 32.

## M-039 · 12 December 2026 · Production waits for AccessLobby production; staging deploys itself

**Owner decision, 12 December 2026 (14:11 Accra):** on the question "Which sign-in should Matlao's first production release use?" the owner chose "Wait for AccessLobby production".

- Matlao production is not opened to anyone, invite-only included, until the AccessLobby production realm is live. Production preparation that exposes nothing (isolated Compose project, its own bucket, environment and backups) continues and still needs the owner's approval before it runs on the production server.
- Staging deploys every green `main` commit by itself (M-038, PR 37, installed 12 December). Because of that, merging to `main` is effectively a staging release.
- **Agent choices, open to change:** the nightly backup deletes nothing until the owner sets `MATLAO_BACKUP_KEEP_DAYS` (minimum 7); the timer never retries a commit whose release failed; the host keeps the three newest releases' build folders and image tags.

## M-040 · 12 December 2026 · Admin users screen and a separate admin account

**Owner instructions, 12 December 2026 (14:39 Accra):** "create another user for admin.. and also user management screens for admin... also i don't see any button or links to get to admin pages", and "make the admin account on the highest possible plan".

- `/admin/users/` (admin role) lists every account with its sign-ins, emails, plan, curated flag, post count and staff roles, searchable by name, username or email. Admins change any account's plan with a reason; the change is audited as `admin.plan_changed` and is not a payment.
- Staff see an Admin link in the account menu.
- The separate admin account is an AccessLobby identity the owner creates and signs in with once; the operator then grants it `admin` with `scripts/grant-review-role.mjs` and sets the Ultra plan, both audited.
- **Agent choices, open to change:** staff roles stay read-only to the running app, so roles are shown but granted by the operator command. The owner was asked whether admins should grant roles on screen instead; until they answer, that safeguard does not change.

## M-041 · 12 December 2026 · Compact admin pages in the v10 style; explained sign-in refusals

**Owner instruction, 12 December 2026 (14:57 Accra):** "Remember to maintain the UI consistency and rules from version 10 (v10 prototype) even in the admin/operator pages... also make the UI for the admin more compact since it is a management system not a normal general frontend user of a app..."

- Staff pages (`/admin/**`, `/moderation/`, `/review-queue/`, `/curated-accounts/`, `/settings/articles/`) keep the v10 mark, colours, type and components but use denser spacing, smaller headings and table rows, scoped by the shell's `data-admin` attribute so member pages are unchanged. Every staff page shows one Admin tab bar with the links the person's roles allow. New admin screens follow this.
- A sign-in that AccessLobby returns but Matlao cannot finish now lands on `/signin-problem/` with plain steps (most often: verify your email) instead of raw JSON. Found when the owner's new admin identity was refused before its email was verified.
- `scripts/restore-check.sh` now removes its throwaway container's volume (`docker rm -fv`); each check had left about 50 MB behind on staging.

## M-042 · 12 December 2026 · Owners delete photos, videos and collections; test-post findings

**Owner answers, 12 December 2026 (15:12 Accra):** "Old volumes: don't delete anything" and "Test post: yes you can".

- The staging test post showed that a person could not delete their own photos, videos or collections, and that a recording from a deleted post still read "on a post". Owners can now delete a photo or video that no live, draft or in-review post uses, and an empty collection. A deleted collection keeps its row for deleted posts and frees its name (migration `0028_owner_deletion_more.sql`, additive). Deleting a collection never deletes posts.
- Owner deletions of posts, files and collections are written to `audit_events`.
- With automatic articles off, posts say the Matlao team will add the article, as M-023 already decided, instead of promising an AI article.
- **Migration numbering:** this takes 0028 on main; `feat/share-lists-cascade` renumbers its migration to 0029 before merging.
- **Agent choices, open to change:** a file on an unfinished post is taken out of the draft when deleted; the old staging Docker volumes stay untouched as the owner decided.

## M-043 · 12 December 2026 · Chameleon governs behaviour; v10 governs appearance

**Owner instruction, 12 December 2026 (15:52 Accra):** read every file in the owner's "Chameleon UI-UX Files" folder and "for all your UI work, also remember to apply the information in this folder".

- The folder (kept on the owner's PC, not in git, because it also holds private business records) contains the Chameleon Constitution v1.0, the Execution Playbook (2 December version), the adoption record and the v1.0 adoption pack. Chameleon is an experience and engineering standard with no palette, type scale, components or mockups, and it requires each product to keep its own identity. So the v10 look stays, and Chameleon governs states, wording, confirmation, settings transparency, tables, accessibility (WCAG 2.2 AA across journeys) and performance.
- Applied first: field borders raised from 1.5:1 to at least 3:1 contrast (`#958490`), and staff-page labels, badges and table headings raised from about 10 px to a 0.75rem floor (an agent-chosen floor; Chameleon sets no number). Next: show the value in effect, its source and how to undo it on admin settings; review pending and published wording in Studio, Library and posts.
- **Missing source:** the 3 December playbook addition on menus, settings and operational work, and its archive "Menu Frappe PIM UI UX Admin and Users Principles (2).zip", are not in the folder; the owner was asked for them. Until then only the summary in the adoption record is applied.

## M-044 · 12 December 2026 · Session renewal on staging now; client secret before launch

**Owner answers, 12 December 2026 (15:35 and 15:43 Accra):** "May I test renewal and turn it on for staging? [YES YOU CAN]" and, on the choice card, "Renew on staging now; secret later".

- Staging sets `ACCESSLOBBY_SESSION_RENEWAL_ENABLED=true`; production keeps it off until AccessLobby production is live (M-039). Renewal passed on staging: repeated renewals, twelve concurrent requests renewing once, an API restart, an unchanged one-hour cap and a clean sign-out ([setup record 7f](../STAGING-SETUP-RECORD-2026-12-09.md#7f-12-december-2026-release-01e8cb2-session-renewal-on-deletion-checks)).
- This relaxes the earlier rule that renewal waits for refresh-token revocation, for staging only. Before launch, an AccessLobby admin gives Matlao a confidential client secret on the server, so an old renewal token cannot be reused.
- **Still open with the owner:** whether one hour is the right maximum sign-in for real people.
- **Chameleon correction to M-043:** every stylesheet with motion already honours reduced motion, so that is not a gap.
- **Agent choice, open to change:** Admin > Users shows "Live posts", counting posts that are not deleted, removed or failed.

## M-045 · 12 December 2026 · Members stay signed in up to 30 days; password checks for sensitive actions

**Owner answers, 12 December 2026 (16:08–16:12 Accra):** the earlier AccessLobby choice was that members stay signed in for weeks and enter their password again for sensitive actions; the owner proposed 30 days, agreed to it on Matlao's recommendation, and will set AccessLobby's idle and maximum sign-in to 30 days, staging first. Matlao's client secret and AccessLobby's rejection of reused renewal tokens are in progress on the AccessLobby side; the secret goes onto the Matlao server and is required by AccessLobby only after Matlao confirms sign-in works with it (client_secret_basic).

- `SESSION_LIFETIME_SECONDS` may now be up to 30 days. It stays 3600 until AccessLobby confirms its 30-day idle and maximum session; then staging sets 2592000 and is retested.
- Staff powers end one hour after the person last entered their password (`STAFF_SESSION_LIFETIME_SECONDS`, at most 3600). A remembered AccessLobby sign-in alone does not count: staff are sent through a password check (`prompt=login`, `max_age=0`), checked against `auth_time`. A staff role granted during a long member session ends that session.
- Deleting posts, photos, videos, recordings and collections, and admin plan changes, need a password entered in the last 15 minutes (`REAUTH_MAX_AGE_SECONDS`). Otherwise Matlao asks for the password in a window that keeps the page and its unsent work, and the person tries again. Migration `0029_auth_password_check.sql` (additive) allows the password-check sign-in.
- **Migration numbering:** this takes 0029; `feat/share-lists-cascade` renumbers its migration to 0030.
- **Agent choices, open to change:** the 15-minute window, the list of actions that ask for the password, and a staff limit measured from the last password entry. Not built yet: seeing and ending sessions on other devices.

## M-046 · 12 December 2026 · Admins set AI keys and automatic articles in Matlao

**Owner question, 12 December 2026 (16:15 Accra):** "the admin and operators cannot always be connecting to the server.. isn't there a UI for this in Matlao? if not, i think there should be one". **Owner choice (16:17, decision card):** "Yes, admin page (recommended)".

- Admin > Keys lets an admin save, replace or remove the OpenAI and Anthropic keys and set automatic articles on, off or back to the server's setting. A value saved in Matlao wins; the server environment stays as the fallback. The page shows, for each value, what is in effect, where it comes from, who changed it and when, and how to undo it (Chameleon settings transparency, M-043).
- Keys are write-only and encrypted at rest with `MATLAO_SETTINGS_ENCRYPTION_KEY`, separate from the sign-in key; only the last four characters are stored readable, returned or audited. Every change needs a recent password (M-045) and the admin role, and is written to `audit_events`. Migration `0030_platform_secrets.sql` (additive). The monthly budget and feature switches on AI and costs (M-032) still apply.
- **Migration numbering:** `feat/share-lists-cascade` now renumbers to 0031.
- **Agent choices, open to change:** the key format check is by shape only (no test call to the provider, which would cost money); there is no key history.


## M-047 · 12 December 2026 · Share lists, following settings and v10 launch slices

**Owner instruction, 12 December 2026 (17:38 Accra):** "start working on all of them immediately so that we can go live and real users can start using Matlao", covering the Saved page, full post detail, Library organisation, step-by-step creation, the audio waveform, featured members and finishing share lists. The launch checklist that splits work before and after the first users is a project doc outside this repository.

- **Share lists.** "Chosen people" replaces "one person" for collections, posts and library files: up to 100 accounts (Plus and above), found by name or username, never yourself, never across a block. The stored value stays `person` so earlier rows and rollbacks keep working; the people move to share tables (migration 0031, first drafted as 0028 on the paused `feat/share-lists-cascade` branch and renumbered because 0028 to 0030 were taken on main).
- **Following settings.** A collection's setting reaches its posts and their files only when the owner picks "Apply to everything inside"; "Let each keep its own setting" changes only the container. The owner sees counts before choosing. Changing an item directly stops it following.
- **Agent choices, open to change:** the 100-person cap; the picker searches display name and username only; Saved search covers caption, publisher, collection, place and hashtags but never narration or private context; related posts on post detail use shared hashtags, place and collection name until a style classification exists.
- Each slice ships as its own pull request and reaches staging only by merge to main (M-039).

## M-048 · 12 December 2026 · Sign out offers Matlao only or all apps, and the next sign-in asks for the password

**Owner report, 12 December 2026 (19:48 Accra):** "when i click on sing out on Matlao, the page refreshes and it looks like I have been signed out but once i go to my profile, i am still signed in to the account that i am supposed to be signout from." Staging's records confirmed it: Sign out ended only Matlao's sign-in, and AccessLobby's remembered sign-in let the next sign-in back in without a password, 6 to 15 seconds later.

- The account menu and the account page offer "Sign out of Matlao" and "Sign out of all apps". The second uses the existing `all_connected_apps` scope and opens AccessLobby's sign-out page; if AccessLobby cannot be reached, Matlao says so instead of claiming every app signed out.
- Every sign-out sets an HttpOnly marker cookie for 30 days and 1 hour (AccessLobby's longest sign-in plus its revocation margin). While it is present, the next Matlao sign-in sends `prompt=login`, so AccessLobby asks for the password and the person can choose another account. It is an ordinary sign-in, not a password check (no `max_age=0`, no `auth_time` limit). A completed sign-in clears the marker. Create an account is unchanged.
- **Agent choices, open to change:** the wording of the two buttons and the shared-computer hint; the marker lasting 30 days and 1 hour; the marker living in the browser rather than the database, so a different browser is not affected.

## M-049 · 12 December 2026 · Renewal starts earlier and background tabs check in; an expired session is not renewed

**Staging finding, 12 December 2026 (20:35 UTC):** an Admin User session in a background Matlao tab ran out within its one-hour limit. The page checked in only while visible, and the server renewed only in the last 90 seconds of a 15-minute token, so no request arrived inside that window. No renewal failed; none was attempted.

- Renewal now starts up to five minutes before a token runs out, capped at half the token's life so short tokens are not renewed on every request. A hidden tab checks in while its session is inside that window, so switching tabs or minimising the browser no longer ends the sign-in.
- Unchanged on purpose: a session whose token has already run out is not renewed. Renewal still needs the old AccessLobby receipt to be valid, so a closed browser or a sleeping computer that misses the window still ends the session, and the person uses "Continue session", which needs no password while AccessLobby remembers them. Renewing after expiry would rest on the refresh token alone; that changes the security model agreed with AccessLobby and needs the owner's and AccessLobby's decision.
- **Agent choices, open to change:** the five-minute window and the half-life cap.

## M-051 · 12 December 2026 · A session that ran out returns quietly while AccessLobby remembers the person

**Why:** with 15-minute tokens, a sleeping computer, closed browser or locked phone misses the renewal window (M-049), so the 30-day sign-in the owner chose (M-045) would still need a click every time Matlao is reopened. The owner was told on 12 December (20:49 Accra) that Matlao would fix this without changing the agreed security model.

- When a page opens and its session has run out on time (not signed out, not ended by AccessLobby, staff limits or a failed renewal, and still inside its overall limit), `/api/auth/me` answers 401 with the fixed code `session_resumable`. The page then goes once through `/api/auth/login?quiet=1`, which asks AccessLobby with `prompt=none`. If AccessLobby still has the person signed in, they are back without a page or a click; otherwise Matlao removes the ended session's cookie and shows the ordinary sign-in, so it never loops.
- Only a newly opened page does this. A page already open keeps "Continue session", so unsent work is never lost to a navigation.
- Renewal itself is unchanged: an expired session is still never renewed with its refresh token. Each quiet return is a full new sign-in with AccessLobby's own checks, a new receipt and admission. After a sign-out (M-048) it never happens. It needs `ACCESSLOBBY_SESSION_RENEWAL_ENABLED`, so production stays off until M-039.
- Migration `0032_auth_silent_return.sql` (additive) allows the `silent` flow intent.
- **Agent choices, open to change:** quiet return only inside the overall sign-in limit; only on page open.

## M-050 · 12 December 2026 · The owner approves the 8 December AI suggestions; Featured members is a Max and Ultra benefit

**Owner decision, 12 December 2026 (20:44 UTC):** "Use all the AI suggestions from that chat. also the numbers and prices and rules should be configurable by the admin. we also decided that woocommerce headless.matlao.com and staging-headless.matlao.com will handle payment providers and billing and manual momo can be permitted." This supersedes the "remain unapproved" status of the 8 December prices and quotas in M-017 and AGENTS.md. Featured members was already the owner's own rule (Max and above); the AI added the numbers below, which this decision approves.

- Featured members, defaults from the commercial design (section 11): Max 20 activations a month and 1 a day, Ultra 60 and 2. One activation puts the member in the rail for 24 hours. Only the member's own new public post qualifies, within 24 hours of publishing, and each post can fund one activation. Using another activation while in the rail extends the window from now; Ultra shows up to two posts behind one circle. Up to 10 members show in the rail, fewest counted appearances in the last 7 days first, then least recently shown. An appearance counts after the circle is half visible for a second, for signed-in viewers other than the member, at most 2 per viewer a day. A downgrade below Max hides the member's feature.
- Admins change all of these numbers at `/admin/featured/` (admin role and a recent password, audited with the previous values), stored in `commercial_settings` key `featured` (migration 0034). Staff can also feature up to 10 members for 1 to 30 days, whatever their plan.
- Plan prices, plan billing through WooCommerce and manual MoMo belong to the plans and billing work, recorded in its own decisions. Charging real customers still needs a tested payment provider and the owner's go-ahead.
- **Agent choices, open to change:** months and days counted in UTC until accounts have a usage anniversary; the viewer's locality preference is not applied yet (the rail filters by country only when asked); staff picks keep their own limit of 10 alongside member activations.

## M-053 · 12 December 2026 · Matlao offers app install everywhere until it is installed

**Owner answers, 12 December 2026 (22:00 Accra), on the [install plan](https://claude.ai/artifact/3Cu3RkUtEZaiW8J3jm4Uqr):** "yes" to the combined approach; "no plan for app or play store for now"; and on hiding the offer: "it should never stop until its install. if its not detected as installed, it should always show. it show show in 7 days cycle after a no. the user is given to option to hide it for 7 days each time." Notification events were left to the AI to suggest (suggestions in the plan; not built).

- The install offer shows on every visit while Matlao is not detected as installed. Its only close control is "Hide for 7 days"; it returns after 7 days, every time, with no permanent dismissal. The account menu entry stays until install, whatever the hide says. The offer never shows in Studio, staff pages or sign-in pages, or while offline.
- Installed means: Matlao runs as an app, the browser reported the install, or the installed app was launched in this browser within the last 30 days (so removing the app brings the offer back).
- Each browser gets what it supports: one-tap install on Chromium browsers (install event, or the Web Install API on computers with Chrome and Edge 158+); step guides on iPhone and iPad, Samsung Internet without the event, Firefox and Mac Safari; an "Open in Chrome" or "Open in Safari" step in Instagram, Facebook, TikTok and similar in-app browsers.
- No Google Play, Microsoft Store or App Store listing for now.
- The worker is `/app-sw.js`, not `/sw.js`, because the app still removes the retired preview worker at `/sw.js`. It serves no pages, so a new version takes over immediately without an update prompt; it stores only downloaded app files (capped at 150) and an offline page, never pages, API answers, photos or videos.
- **Agent choices, open to change:** moments (first post, first save, first follow) each show once per device and only while the offer is not hidden; the 30-day lapse of the installed mark; wording.
- **Known gap:** on iPhone and iPad, Safari cannot see a Home Screen app, so a signed-out visitor who installed but still uses Safari sees the offer every 7 days. An account-level installed record (and an optional "I've installed it" choice) awaits the owner.

## M-054 · 12 December 2026 · Design system standard and v10 parity baseline

**Owner request, 12 December 2026 (17:47 Accra):** an exhaustive v10 prototype-to-staging audit, discovery of Matlao's design and system architecture, official standards, and implemented improvements, with five documents in the repository.

- [docs/design/](../design/README.md) holds the prototype audit, the parity report, the design system, the architecture review and the implementation log. The design system is the standard for interface work, under M-043 (v10 governs appearance, Chameleon governs behaviour) and M-041 (compact admin).
- **Parity baseline:** staging is not at v10 parity. Of 56 in-scope items, 18 were exact, 28 present with differences, 8 missing and 2 unverified when observed (17:55 to 18:00 UTC). Commerce surfaces are excluded by decision, not counted as gaps.
- **Tokens:** `apps/web/src/app/tokens.css` adds semantic tokens (`--color-*`, `--text-*`, `--space-*`, `--radius-*`, `--shadow-*`, `--duration-*`) over the v10 primitives without changing any pixel. New and edited CSS uses semantic tokens; literals migrate file by file. Ported `v10-*.css` files stay diffable against the prototype; connected-only adaptations go in `connected.css`.
- **Agent choices, open to change:** the token names and the four standard breakpoints (1140, 900, 760, 420); the 24px minimum target with 44px for primary touch targets; keeping both neutral families until the owner compares them side by side; aligning the feed people row left until it is full.
- **Fixed:** the `.sf-sr` visually hidden utility (never ported, so hidden headings and counts were visible on staging); the unstyled Health table on Admin > Article writer.

## M-055 · 12 December 2026 · Every v10 prototype page goes on staging, with v10 typography

**Owner request, 12 December 2026 (22:10 and 22:14 Accra):** "do not turn anything in v10 prototype off. put them all in staging … also notice and replicate the various typographies and fonts", then "move everything in the prototype to staging."

- No v10 page stays behind the `/unavailable/` rewrite on staging. Built on `feat/v10-all-pages`: `/makers/` (People to follow), `/discover-people/` (Find your people), `/listings/` (the member's products and services, same as `/offerings/`), `/community/editorial/` (the staff seeding page, same as `/curated-accounts/`, M-020), `/look/<id>/` and `/maker/<id>/` (redirect to the real post and profile), and the `/views/` responsive preview with its sample files under `/review/`. Shop and Plans come with the billing work (M-052, M-056, PR 63); Promote follows in its own PR on M-056's server-side simulate switch. Until then `/plans/` and `/promote/` still open the unavailable page.
- Pages use real server data. Nothing is simulated in the browser (M-016). Interest chips on Find your people filter only for the visit.
- `/api/people` now also returns `kind`, `curated`, `followedByViewer` and up to three public collection names. This is an additive change.
- The web app allows same-origin framing (`X-Frame-Options: SAMEORIGIN`, `frame-ancestors 'self'`) so `/views/` can frame the app. Framing by other sites stays refused.
- **Typography:** page titles follow the v10 role for each page, as measured in the prototype. The tokens are `--type-title-*` in `tokens.css`.
  - DM Sans 700 for app surfaces: Library and the default.
  - DM Sans 750 for Activity and Find your people.
  - DM Sans 770 for Studio.
  - DM Sans 760 for Explore and Saved. This also fixes the Georgia fallback caused by an undefined `--serif`.
  - Cormorant 600 for Community, Collections, People to follow and Products and services.
  - Admin keeps its compact size (M-041) in DM Sans.

## M-059 · 12 December 2026 · Public photos stay on the device for a day

**Owner decision, 12 December 2026 (22:49 Accra), on a decision card:** "Keep public photos for a day", chosen over "Keep them only in Data saver" and "Never keep photos".

- Before this, `/api/media/:id/content` answered `private, no-store` and redirected to a 60-second signed link, so every view of a photo downloaded it again. That was the largest avoidable data cost, for everyone.
- Now, a photo that a signed-out visitor could open at this moment is cached. That means its own setting is public and it is in a published public post, an active offering or a visible portrait.
  - The redirect is sent with `private, max-age=86400`.
  - The signed link lives 2 days and asks storage for `private, max-age=86400, immutable`.
  - `private` keeps it out of shared caches such as Cloudflare.
- Never kept:
  - private, person-shared and link-only files
  - post-link reads
  - staff review reads
  - owner-only reads
  - video and audio
- **Accepted trade-off:** a public photo that is later made private, deleted or blocked can stay on a device that already loaded it for up to a day. A signed link copied from a browser keeps working for up to two days.
## M-052 · 12 December 2026 · Plans, prices and billing through headless WooCommerce

**Owner decision, 12 December 2026 (20:44 Accra), in the project chat:** "Use all the AI suggestions from that chat. also the numebrs and prices and rules shopuld be configuable by the admin. we also decided that woocommerce headless.matlao.com and staging-headless.matloa.com will handle payment providers and billing and manual momo can be permitted since it can auto subsubrie." Recorded with M-050 (the same approval, as it applies to Featured members). **Supersedes** the hold in M-006 and M-017 on prices, quotas and billing, and the M-038 line that WooCommerce is not on the launch path.

- **Plans and prices** (the 8 December proposals, now owner-approved): Free, Basic, Plus, Pro, Max, Ultra at GHS 0, 40, 80, 150, 300, 600 a month; quarterly 10% below three months (108, 216, 405, 810, 1,620); annual 20% below twelve (384, 768, 1,440, 2,880, 5,760). Allowances as in the v10 prototype and Product-and-Commercial-Design v2: storage, article generations, narration minutes, video publications (10/10/10/30/80/160 a month), products, services, attachments on others' posts, organisation seats, biography characters. Featured activations (20/60) and rotation are under the `featured` settings key (M-050).
- **Admin-configurable.** Prices, plan summaries, every allowance number, reminder days, grace days, cleanup days, offered intervals and a member checkout switch live in `commercial_settings` (`plans` and `billing` keys, migration `0035_plans_billing.sql`, additive) and are edited in Admin > Plans. Changes need the admin role and a recent password, are audited, and raise a terms version; an invoice already made keeps its price. Validation keeps Free at GHS 0 and each paid plan dearer than the one below.
- **Renewal rules** (owner's 8 December rules with the AI refinements): monthly, quarterly or annual; reminders 7, 3 and 1 days before, on the day, and 2, 3, 5 and 7 days after; benefits stay 7 days after the due date, then the account moves to Free; the anniversary is preserved, so a late payment restores the period that was due; a member returning after whole periods have passed pays a prorated price for the rest of the current anchored period, with no arrears; upgrades charge the prorated difference and start on payment; downgrades and interval changes wait for the period end. Only the latest reached reminder is sent, so a late worker never sends a backlog.
- **WooCommerce collects every payment; Matlao is the only scheduler.** For each invoice Matlao creates one pending WooCommerce order (a fee line, `_matlao_invoice` meta) on `WOOCOMMERCE_URL` and sends the member to WooCommerce's order-pay page. WooCommerce owns the gateways. Manual MoMo is a WooCommerce payment method: its order waits on hold until staff confirm the transfer and mark it Processing or Completed; the signed `order.updated` webhook then starts the plan here (the owner's "auto subscribe"). Webhooks are verified (HMAC-SHA256 of the raw body), de-duplicated by delivery ID, and never trusted for payment: Matlao reads the order back and checks invoice, currency and amount. The worker also checks waiting orders every five minutes and closes invoices unpaid after 14 days. A browser return proves nothing.
- **Held for a person, never applied silently:** money for a replaced or cancelled invoice, a wrong amount or currency, a membership that changed after the invoice was made, or a refund after the plan started. Admin > Plans lists them; refunds happen in WooCommerce.
- **Switches.** Checkout opens only when `MATLAO_BILLING_MODE` is `test` or `live`, the WooCommerce settings are present and an admin turns checkout on. Production keeps `MATLAO_BILLING_MODE` unset (off) until payments pass end to end on staging and the owner approves real charging.
- **30-day cleanup is recorded, not executed.** At the due date plus 30 days the term is marked ended and `billing.cleanup_due` is audited. Deleting paid-only material needs the itemised retention review in the design (never strand a post's narration, M-015); that is follow-up work, not part of this change.
- **Owner confirmations, 12 December 2026 (20:56 Accra):** mobile money members get reminders and pay each renewal themselves; cards may renew automatically once that is tested ("YES"). Automatic card renewal needs a stored gateway authorisation that WooCommerce's order-pay page does not give Matlao; it is follow-up work, and until then every renewal is paid by the member. For plans unpaid after 30 days the owner chose the AI's version ("Yes"): after a warning and a chance to export, remove only premium-only material and files over the storage limit, and keep public posts; a post can be affected only when its own media is over the storage limit, and the warning must say so plainly. This replaces the 8 December wording "delete the higher plan's data and additions". Any real deletion run still needs the owner's separate approval.
- **Agent choices, open to change:** staff plan changes (M-040) win over billing (the cycle leaves an account alone whose plan staff set by hand); only the account owner buys, and curated accounts never do (M-024); invoices unpaid for 14 days close; checkout opens in a new tab and the Membership page checks every 15 seconds; video publications are the first allowance enforced from the settings, and the others show "not yet enforced" in Admin > Plans until each is wired; renewals are paid by the member each period until automatic card renewal is built and tested.

## M-056 · 12 December 2026 · Staging simulates payments like the v10 prototype; production never does

**Owner decision, 12 December 2026 (22:15 Accra), decision card:** on "Should Plans and Shop on staging use v10's simulated payment until WooCommerce is connected?" the owner chose "Simulate on staging only". Context: the owner asked earlier that evening that nothing in the v10 prototype be switched off on staging and that its pay steps behave "exactly like the prototype". **Narrows** M-016 (no browser-local simulations) and the M-052 rule that a plan changes only on a WooCommerce order read back as paid: on staging, with `MATLAO_BILLING_MODE=simulate`, a server-recorded simulated payment may also complete it.

- The simulation runs on the server, never in the browser: an invoice or shop order is created as usual, and a labelled "Simulate payment" step completes it. It is audited with `simulated: true`, notifications say no money moved, and the page says payments are simulated on staging.
- The API refuses the mode when `APP_ORIGIN` is matlao.com or www.matlao.com, so production can only use real WooCommerce orders. Staging switches to `test` once WooCommerce is connected.
- Plans (PR 63), the official shop and Promote use the same switch (`billingMode()` in `apps/api/src/billing/woocommerce.ts`).

## M-057 · 12 December 2026 · The v10 shop on staging, backed by WooCommerce

**Owner instruction, 12 December 2026 (22:10 Accra), relayed from the design audit thread:** "do not turn anything in v10 prototype off. put them all in staging. whether are they read or not." The shop had been left out on purpose (M-006) and Shop was removed from the account menu (PR 60); this reverses both for the v10 shop. With M-056 for payments on staging.

- `/shop/` is the v10 shop (`v10-shop.css` copied unchanged from the prototype; adaptations in `connected.css`): shopping country, categories, Matlao essentials, FLAIROC cards that open FLAIROC in a new tab with no price, a bag, delivery or pickup, and orders. The feed shows v10's shop rail every 12 posts when at least five products are on sale, and Explore search shows shop results. Shop is back in the account menu and the main navigation.
- **Server authority.** Products, prices and stock come from WooCommerce (`GET /wc/v3/products`, published simple products, cached a minute). The bag is stored per account on the server (migration `0036_shop.sql`, additive). Checkout rechecks every line against WooCommerce and the market rules, then makes one WooCommerce goods order with line items, so WooCommerce prices it. Delivery follows v10 and the 8 December rules: staff quote delivery after the goods are paid; the member accepts and pays a separate WooCommerce delivery order, or declines and gets a full refund of the goods; nothing is dispatched while a payment is missing. The plan webhook (M-052) also routes shop orders; every change reads the order back first.
- **Admin > Shop** sets where the shop sells, delivery countries, pickup and its desk, domains, and the FLAIROC links (https on flairoc.com only), and lists orders needing a staff step: send a delivery quote, mark dispatched or collected; refunds are made in WooCommerce and arrive by webhook.
- **On staging with `MATLAO_BILLING_MODE=simulate` and no WooCommerce** (M-056), the API serves v10's six sample products, labelled, and the v10 simulated steps (goods payment, delivery quote, delivery payment, refund confirmation), recorded on the server. Production never offers them.
- **Agent choices, open to change:** delivery area is free text (the prototype listed sample areas); the shopping country stays a per-device preference as in v10; a WooCommerce product tagged `no-pickup` cannot be collected; only simple products are sold; staff steps need the admin role (no separate shop-operator role yet); curated accounts do not buy.

## M-060 · 12 December 2026 · Install offer switches, anonymous install counts and a phone code

**Owner instruction, 12 December 2026 (23:09–23:10 Accra):** carry on with every pending task that does not need the owner, and merge pending PRs. The install plan the owner agreed (M-053) listed admin switches, install counts and a desktop phone code as the next pieces.

- Admins switch the install bar, moments, the account menu entry and the computer phone code on or off, and set the hide period (1 to 30 days), at `/admin/install/`. The defaults are the owner's rule: everything on and 7 days. With every setting, the offer still returns after the hide period until Matlao is installed; there is no permanent dismissal.
- The app reports install steps (shown, tapped, steps opened, accepted, declined, installed, hidden, opened as an app, phone code shown) as anonymous daily totals by browser route and place. No account, device, cookie or address is stored; a hash of the address is held in memory only, for an hourly budget of 120 steps. "Shown", "opened as an app" and "phone code shown" count once a day per device and place.
- Computers get "Get it on your phone" with a QR code of the site address, drawn on the device by a small encoder in the web app (no new dependency, no network request).
- **Agent choices, open to change:** the budget of 120 steps an hour per address; staff (moderators) can see counts while only admins change settings; settings live in `commercial_settings` beside the featured settings.

## M-061 · 12 December 2026 · Notifications on phones and computers, with the AI's suggested rules

**Owner instruction, 12 December 2026:** on which events should notify, "YOU suggest" (22:00 Accra); then carry on with every pending task that does not need the owner (23:09 Accra). M-053 listed notifications as the next install piece.

- **Asked only from a button.** Matlao never asks for notification permission on arrival. Members press "Turn on notifications" on Activity; each device is separate. iPhone and iPad need Matlao on the Home Screen first, so Safari shows the install steps instead.
- **Events, in four groups members can switch off:** replies (a comment on your post, a reply to your comment); posts (your post published, article ready, review results and other account notices); featured (Matlao featured you); followers (new followers, sent as one summary at 19:00 Accra). Never for your own actions.
- **Limits:** no messages from 22:00 to 07:00 Accra (held to the morning), at most 5 a day per member (more become one summary), nothing older than 24 hours, and notifications from before this release are never sent.
- **Delivery:** standard web push (VAPID and aes128gcm) to Google, Mozilla, Apple and Microsoft push services only, with no new dependency. The push keys are made on first use and sealed with the existing settings encryption key, so no new server setting is needed. Devices the push service reports gone, or that fail 5 times, are removed; at most 10 devices per member.
- **Agent choices, open to change:** the four groups, the quiet hours, the daily limit of 5, the 19:00 follower summary and the 15-second send cycle. Not built yet: a likes summary, mentions, share-list and security or billing messages, and admin switches for these rules.

## M-062 · 12 December 2026 · Members choose which notices they get; safety, moderation and billing always show

**Owner decision, 12 December 2026 (23:32 Accra), in the project chat:** to "letting members switch off follows, likes, comments and enquiries, while safety, moderation and billing notices always stay on", the owner answered "YES DO THIS". **Refines** M-061's push groups.

- **Switches:** comments (with replies to you), likes, follows, enquiries (new enquiries and replies), and your posts and Featured (post live, article ready, featured). They apply to the Activity list, the unread badge and every device alike; one setting per account.
- **Always shown:** safety, moderation, billing, shop and report notices, and any kind not named in a switch, so a new notice is never silently hidden.
- **New notices:** a like tells the post owner once per person and post (unliking and liking again does not repeat it); an enquiry tells the recipient, and each reply tells the other side.
- **Agent choices, open to change:** keeping "your posts and Featured" as a fifth switch; likes join the 19:00 summary with followers on devices; earlier stored names carry over (replies to comments, followers to follows, posts or featured to the posts switch).
## M-063 · 12 December 2026 · Download my data, and delete my account with 30 days to change your mind

**Owner decision, 12 December 2026 (23:32 Accra), answering two questions:** build "Download my data" now; "Delete my account" comes with a 30-day window to change your mind before posts and media are removed ("YES DO THIS" to both). In the same answer the owner approved notification choices: members can switch off follows, likes, comments and enquiries, while safety, moderation and billing notices always stay on. The app-install thread built those as M-062.

- `GET /api/me/export` returns the member's own data as JSON: profile, collections, posts with their private notes and transcripts, library file list, comments, likes, saves, accounts they follow (names) and a follower count, blocks, offerings, enquiry messages they sent, reports they sent and notifications. Nothing of other members beyond names the member chose to follow or block.
- `POST /api/me/deletion` with `{confirm:"DELETE"}` and a recent password schedules deletion 30 days ahead; `DELETE /api/me/deletion` cancels. Until the date the account and its content stay as they are. Personal accounts only; organisation and curated accounts are closed with staff.
- When the date passes, the worker removes posts (caption, private notes, transcript and article cleared), comments, library files and their stored objects, collections, drafts, likes, saves, follows and notifications, archives offerings, and renames the profile to "Deleted account" with no handle, bio or photo. Kept, because others or the law rely on them: enquiry messages (shown as "Deleted account"), reports, moderation, billing and audit records.
- **Agent choices, open to change:** JSON rather than a zip with media files (files are opened from the library); content stays visible during the 30 days rather than being hidden; signing in again after deletion is not yet handled (the sign-in thread is told), and billing renewals for an account being deleted are raised with the billing thread.
- **Agreed approach, owner 12 December 2026 (23:40 Accra), with AccessLobby:** deleting deletes only the member's Matlao data and ends their Matlao sessions; their AccessLobby account and other apps are not affected, and signing in again starts a fresh Matlao profile (the sign-in thread builds that part). The delete screen says so. Removing Matlao from AccessLobby is a separate "Disconnect" in AccessLobby's connected apps. Name, email and password changes link to AccessLobby's Identity page (`ACCESSLOBBY_ACCOUNT_URL`, staging value `https://staging.accesslobby.com/identity#account-settings` once AccessLobby PR 180 is live).

## M-064 · 12 December 2026 · Signing in after a completed account deletion starts a fresh Matlao profile

**Follows the owner's agreed approach of 12 December 2026 (23:40 Accra, M-063):** deleting a Matlao account removes only Matlao data, AccessLobby and other apps are unaffected, and signing in again starts all over on Matlao.

- At sign-in, when the person's own account has an `account_deletions` row with `completed_at` set, the callback creates a new Free personal account, moves the identity to it (`identities.account_id`), removes the membership of the old account and records `account.fresh_start_after_deletion` with the previous account id.
- The old "Deleted account" row stays, with no identity attached, because enquiry messages, reports, billing and audit history still refer to it.
- While a deletion is pending or after it is cancelled, sign-in lands on the same account, so the person can still cancel.
- Organisation memberships are not changed. The decision lives in [auth.service.ts](../../apps/api/src/auth/auth.service.ts); test in `apps/api/test/auth.flow.test.ts`.

## M-066 · 13 December 2026 · Invite codes and a waitlist, switched off until the owner opens production

**Status:** built ahead of the owner's answer to "Build invite codes and scheduled release days for an invite-only pilot?" (asked 13 December, 00:10 Accra; recommended "Build both, switched off"). Nothing changes for anyone until `MATLAO_SIGNUP_MODE=invite` is set, and production stays closed under M-039 until AccessLobby production is live.

- New people need an unused invite code when invite-only; existing members, including after a fresh start (M-064), never do. A code is spent when the account is created, in the same transaction.
- Each member gets `MATLAO_INVITES_PER_MEMBER` codes (default 3), made the first time they open "Invite friends" on their account page; codes are 10 characters without look-alikes.
- `/join/` takes a code or a waitlist email. The waitlist gives the same answer for new and known emails. Admins list it and make a code per entry, which they send themselves; Matlao sends no email.
- **Agent choices, open to change:** a server environment switch rather than an admin setting, so turning sign-up mode on is an operator step; three codes per person for life, not per month; plain stored codes (they are single-use invitations, shown only to their owner and admins); a global cap of 500 waitlist sign-ups an hour.
- Scheduled release days with feature switches are not built yet.

## M-067 · 13 December 2026 · Request ids, structured logs and optional alerts before launch

**Pre-launch item assigned to this thread, 13 December 2026:** a server error logged only "Request failed (500)" with no route or id, the worker logged little, and nothing alerted anyone.

- **Request ids.** The API's first middleware keeps an incoming `X-Request-Id` only when it matches `^[A-Za-z0-9-]{8,64}$`, otherwise it makes a random UUID, and returns it on every response. A 5xx answer is `{error:"temporarily_unavailable",message:"Please try again shortly.",reference}`; 4xx answers and all existing codes are unchanged. The web app keeps a safe `reference` from 5xx answers and `errorText` adds "Reference: <id>", which the Problem box shows on its own line.
- **Logs.** Each event is one JSON line on stderr. API: `request_failed` per 5xx and `slow_request` per request over 5 seconds, with the route pattern (or path without query string), method, status, error name, a shortened message with emails and tokens removed, and `APP_REVISION`. Worker: `job_failed`, `job_blocked`, `job_failed_permanently` (job id, kind, attempts, category, short error) and `worker_crashed`; dependency waits are not logged; the Admin heartbeat is unchanged. Never bodies, cookies, headers, query strings, emails or tokens.
- **Alerts, off unless set.** `MATLAO_ALERT_WEBHOOK_URL` (https, no credentials in it) receives `{text, content}` JSON (Slack, Mattermost and Discord), or plain text for an `ntfy` host, for API 5xx, permanently failed jobs and a worker crash. At most one alert per key (route and status, or job kind and category) per 10 minutes, with a count of the ones held back; sent without awaiting in the request, 3-second timeout, failures only logged. Alerts carry route patterns, job kinds and ids, never personal data.
- **Alternatives not taken:** a hosted error tracker (Sentry and similar) needs an account and sends request data to a third party; a logging library adds a dependency for what a small function covers.
- **Agent choices, open to change:** the 5-second slow threshold, the 10-minute window, alerting on every 5xx route rather than a rate, and no alert for blocked jobs (they resume by themselves). An external uptime monitor on `/api/health/ready` still needs the owner to create an account; none was created.

## M-068 · 13 December 2026 · Shared post and profile links show a preview of public content only

**Pre-launch item, assigned in the project thread on 13 December 2026:** invites and shares go through WhatsApp, which showed no preview because the post and profile pages had fixed metadata and render in the browser.

- `/post/?id=` and `/profile/?id=` build Open Graph and Twitter card tags on the server (`generateMetadata`). The web server asks new anonymous API reads, `GET /api/share/posts/:id` and `GET /api/share/accounts/:id`, without cookies and with a 1.5-second timeout. The link key is never sent to the API or written into og:url.
- **Privacy rule:** only a published, public post, or a profile Matlao has not hidden with at least one published public post, gets specific tags. Link-only, private, chosen-people, unpublished, hidden, removed or deleted content and any failed lookup get the generic Matlao preview with the app icon as an absolute address. Blocks cannot apply to an anonymous preview reader, so the preview shows exactly what a signed-out guest sees.
- Title: the caption's first line (cut as on the post page) or "<name> on Matlao"; description: about 80 characters of the rest of the caption or the public bio, as plain text; og:url: the canonical `/post/?id=` or `/profile/?id=` address from `APP_ORIGIN` when the web server has it, otherwise the request host.
- Image: the 720-pixel rendition of the first public photo that is at least 300 px wide with an aspect ratio of at most 4:1 (a profile uses its portrait, else its newest public post's photo), through the existing public media route that redirects to a signed B2 link. Otherwise the 512 px app icon.
- Search engines stay off (launch checklist 4.8): robots noindex is kept on both pages.
- **Agent choices, open to change:** a dedicated share read instead of the full post and profile reads (smaller, and privacy is explicit and tested); WebP rather than a new JPEG rendition, because a JPEG needs a worker change and a migration. WhatsApp's WebP support is not confirmed; if pictures do not show, add a JPEG rendition. Previews can only be tested where Cloudflare Access does not cover these pages.

## M-069 · 13 December 2026 · Terms, privacy notice, community rules and help pages, as marked drafts

**Requested by the owner, 13 December 2026, in the pre-launch list:** Matlao had no terms, privacy notice, community rules or help and contact page, and nothing linked to any. Build them as clearly marked drafts.

- Four pages, `/terms/`, `/privacy/`, `/rules/` and `/help/`, each with a visible "Draft, not yet in force" notice, a version (Draft 0.1) and date, and `noindex, nofollow`. The text is adapted from AccessLobby's 12 December drafts and written from what Matlao does in code: AccessLobby sign-in, narration and transcripts, OpenAI transcription, OpenAI or Anthropic articles, "Made with AI" photos, Backblaze B2, Cloudflare, WooCommerce with manual MoMo, the one-day public photo cache (M-059), Download my data and the 30-day deletion (M-063, M-064), age 18, Ghana's Data Protection Act, 2012 (Act 843), the Data Protection Commission and a breach-notification commitment.
- Community rules: what is not allowed, how reports work, a staff target of 24 hours, hide, remove or suspend, and appeals within 7 days, including a wrong or missing "Made with AI" label. Appeals go by email until in-app appeals exist.
- The markdown in `docs/legal/matlao/` is the source. Because the web image copies only `apps/web`, `apps/web/scripts/sync-legal.mjs` copies the text into `legal-sources.ts`, and a web test fails if the two differ.
- Unknown facts are marked `[OWNER TO CONFIRM]`, listed in the folder README. The entity is given as DesignJenius, Festac Town, Lagos, Nigeria (from AccessLobby's README), marked to confirm for Matlao. A lawyer must review every text before it is published.
- **Agent choices, open to change:** a small reader for a markdown subset instead of a new dependency; the full text loads only on its own page, while the shell carries just the links; account suspension is described as staff asking AccessLobby until Matlao has its own; the help page uses the same draft notice; Studio opens the rules in a new tab so a draft is not lost.

## M-065 · 13 December 2026 · Per-account write limits, admin-editable, and a daily cap on automatic AI articles

**Pre-launch item requested through the project thread, 13 December 2026.** Only sign-in had a rate limit (`auth_login_limits`), so one account could flood comments, reports, enquiries and replies, follows, uploads, posts, offerings, likes and saves. AI article writing had a monthly budget (null by default) but no per-account cap.

- **Counting:** migration `0043_write_limits.sql` adds `write_limit_counts` (account, action, period, window start, hits, expiry). Fixed windows per minute, hour and UTC day, upserted with `ON CONFLICT` inside the write's own transaction, so a refused or failed write rolls its count back and an idempotent retry (same clientRequestId) is never counted. The worker deletes passed windows once a minute.
- **Where:** in the service methods, not controllers: create post, comment, all reports (post, attached service, comment, profile, enquiry message), new enquiry, enquiry message, new follow, upload reservation, new offering, like and save. Unfollow, unlike, unsave and block are never limited.
- **Who:** any staff role (admin, moderator, account manager, including a manager working as a curated account) is exempt. Accounts younger than 24 hours use the stricter numbers; for each window the lower of the two applies.
- **Response:** HTTP 429 `{ error: "rate_limited", message: "You’re doing that a lot. Please try again in a few minutes." }`. `errors.ts` passes this fixed code; the web app shows the same calm message. Members never see the numbers.
- **Admin:** the numbers live in `commercial_settings` key `limits`; Admin > Limits (`/admin/limits/`) shows them to staff, and admins save them with a recent password, audited as `admin.limits_settings`.
- **AI cap:** automatic AI articles are capped per account and UTC day (default 5, admin-editable, empty for no cap). Over the cap the post still goes live (M-023) and shows the usual "writing" state; the write-article job waits until the next UTC day without using an attempt. One reservation per job, so a retry after a provider error does not use another. Staff-requested articles, curated accounts and accounts with a staff identity are exempt.
- **Agent defaults, open to change** (established / new account): posts 20 a day / 5; comments 10 a minute and 200 a day / 5 and 50; reports 20 a day / 10; new enquiries 20 a day / 5; enquiry messages 10 a minute and 200 a day / 5 and 50; follows 60 an hour and 300 a day / 30 and 100; uploads 60 an hour and 300 a day / 30 and 100; new offerings 20 a day / 3; likes and saves 120 a minute and 2,000 a day / 60 and 500.
- **Not changed:** the monthly AI budget stays null (no limit). The owner should set it in Admin > AI and costs before launch.

## M-070 · 13 December 2026 · Screen-size polish: the install bar no longer moves the page, 24 px targets, 12 px text floor, query indexes

**Requested by the owner, 13 December 2026:** test Matlao on every screen size and perfect the UX, frontend, backend, database, caching, performance and PWA, merging what does not need the owner.

- **Install bar placement (agent choice, agreed with the install thread):** the bar (M-053) appeared above the page after the page had drawn, pushing everything down by about 155 px on a phone, a layout shift of 0.16 on every page (Google's good limit is 0.1). It is now fixed: on phones just above the bottom navigation (one line of text, the actions below it), on wider screens bottom-centre; pages reserve room under their last item while it shows. Wording, the 7-day hide and the never-stop rule are unchanged.
- **Targets and text:** standalone text links and text buttons are at least 24 px tall (WCAG 2.2 2.5.8, design system section 5); links inside sentences keep their line. No text below `--text-xs` (0.75 rem, M-043), including v10's 0.735 rem phone navigation labels.
- **Phones with a notch:** `viewport-fit=cover`, with safe-area padding on the body sides and the bottom navigation.
- **Caching:** the body font is preloaded; fonts and icons are cached for a week and refreshed in the background; the app worker turns on navigation preload. Media caching (M-059) is unchanged.
- **Database:** migration `0045_query_indexes.sql` adds partial indexes for public posts by publication time (overall and per account) and `post_media(asset_id)`.
- **Alternatives considered:** keeping the bar in the page but reserving its space from the first paint (would cost every visitor 155 px even when the bar is hidden or Matlao installed); a bottom sheet that covers content (rejected: covers the post buttons).


## M-072 · 13 December 2026 · Write limits also cover area requests, collections, draft saves, reviews and notification devices

- **Context:** a production-readiness audit found writes that M-065 left open: one account could flood the staff queue with area requests, or create collections, Studio draft saves, reviews, review replies and push devices without limit.
- **Decision:** add five kinds to the M-065 limits, same windows, staff exemption and 429 `rate_limited` response: `place_request`, `collection`, `draft`, `review` (writing or changing a review and the seller's reply) and `push_device`.
- **Agent defaults, open to change** (established / new account): area requests 10 a day / 3; new collections 50 a day / 10; draft saves 60 a minute and 3,000 a day / 60 and 1,500 (Studio saves 0.4 s after typing stops); reviews 20 a day / 5; notification devices 10 an hour and 20 a day / 5 and 10.
- **Compatibility:** no migration. A `limits` setting saved before this falls back to these defaults for the new kinds.
- **Not covered here:** billing checkout (billing thread).

## M-071 · 13 December 2026 · API reliability: bounded ranked feed, worker lease renewal, retried storage deletes

**Requested by the owner, 13 December 2026:** a production-readiness audit of every layer, fixing what needs no owner input.

- **Ranked feed:** ranks the newest 1,500 public posts (by publication time, served by `posts_public_published` from M-070) instead of every public post on every request. Older posts stay reachable through profiles, collections, places and search. Places and tags for the feed filters are shared by everyone and computed at most once a minute per API process.
- **Worker leases:** a running job renews its 6-minute lease every minute until it settles. Before, AI article writing could outlast the lease and run (and be paid for) twice.
- **Storage deletes:** a delete that fails is recorded in `storage_deletions` and retried by the worker (1 minute, doubling, at most a day), so deleted private files do not stay in the bucket.
- **Push delivery:** oldest waiting account first; a claim left by a stopped worker is released after 10 minutes.
- **Jobs table:** completed jobs older than 30 days are pruned hourly, except media processing history, which upload recovery reads.
- **Moderation:** a service attachment staff removed cannot be re-attached by its provider; the provider's own removal can still be undone by them.
- **Database pool:** 20 connections per process by default (`DATABASE_POOL_MAX`, 2–50) and `idle_in_transaction_session_timeout` 60 s.
- **Agent choices, open to change:** the 1,500 candidate window and the one-minute facet cache.

## M-076 · 13 December 2026 · Studio media limit and type aliases; lists and comments keep their state

**Requested by the owner, 13 December 2026:** test every flow in a real browser and fix what does not need the owner.

- **Studio media limit (agent choice):** the picker now stops at the post limit (4, or 20 for managed accounts, matching `parsePostInput`) and says how many are chosen; drafts for managed accounts accept 20. Before, a fifth choice made every draft save and the final submit fail with a technical message.
- **Media type aliases:** browsers report the same format under several names (`audio/x-m4a`, `audio/mp3`, `image/jpg`). Web and API map them to the standard type before checking, so iPhone voice memos upload. The allowed formats are unchanged.
- **Lists and comments:** a failed background refresh keeps the content on screen; loaded "Show more" pages survive a refresh; a new comment is shown immediately. Blocking from a report asks for confirmation.
- **HSTS:** one year without `includeSubDomains`, agreed with the sign-in thread so other matlao.com hosts are not forced.

## M-075 · 13 December 2026 · Shop product pages, discovery, feed product groups and post suggestions

**Requested by the owner, 13 December 2026:** the shortest path to more product sales: product pages, shop discovery, variable products if feasible, better feed product groups and contextual shopping on the post page.

- **Product page:** `/shop/product/?id=woo-123`, a query-string page like `/post/?id=`, backed by `GET /api/shop/products/:id`. It shows only what WooCommerce holds: all https images, the short and full description as plain text (scripts and tags removed, never rendered as HTML), SKU, attributes marked visible on the product page, categories and stock. Out-of-stock products have a page with a clear state; drafts, variable products and unknown ids answer 404, a closed shop 404 with its own message, an unreachable WooCommerce 503. Related products are in-stock products sharing a category, nothing else. Buy now adds to the bag and opens the bag on `/shop/`; checkout itself is unchanged.
- **Discovery:** `GET /api/shop` accepts `q`, `category`, `sort` (`featured`, `newest`, `price-asc`, `price-desc`), `stock=any` and `source` (`matlao`, `flairoc`) and adds a `categories` list. Without parameters the products and settings are as before. Official products and FLAIROC links are filtered as two separate lists and never merged, so FLAIROC never enters price ordering and never gains a price or currency.
- **Feed group:** 5 to 10 items or nothing (agent choice within the owner's request). Official products in stock and eligible FLAIROC links both count; items sharing a word with the hashtags of the twelve posts above come first, otherwise the shop's own order. Generic words (hair, style, look and the like) do not count as a match. A rendering failure in the group renders nothing.
- **Post page:** "From the Matlao shop" after comments, services and before related posts, only when an official in-stock product shares a word with the post's hashtags or caption, with the line "Suggested by Matlao for this topic. Not chosen or endorsed by the creator." Hidden when the shop is off or closed in the shopping country. Member products and services are untouched.
- **Variable products: not built.** Selling a variation needs the goods order to carry `variation_id`, which lives in billing's `WooClient` (another thread's file), and a bag id such as `woo-<parent>-<variation>`, which the 0036 check on `shop_bag_items.product_id` refuses, so migration 0048 would be needed. Variable products stay hidden, as before. 0048 is unused by this change.
- **Measurement:** product pages send `product_view` to `POST /api/commerce/events` (PR 97, M-074) and ignore any answer, so nothing breaks before PR 97 merges.
- **Alternatives considered:** client-side filtering of the cached catalogue (rejected: the owner asked for server-side where it matters, and the catalogue may grow past one page); a `/shop/product/[id]` path route (rejected: the static build would need a product list at build time); mixing FLAIROC into the price sort with no price (rejected by the FLAIROC rule).

## M-073 · 13 December 2026 · FLAIROC is a measured outbound channel with a pluggable product source

- **Context:** requested through the project thread, 13 December 2026: make FLAIROC a measurable commercial channel. FLAIROC products were an admin-entered list (M-057) linking straight to flairoc.com, with no measurement. No FLAIROC API or feed is known, and flairoc.com was not reachable from the build environment, so nothing scrapes or calls it.
- **Decision:** FLAIROC products come from a `FlairocSource`. The default `manual` source is the Admin › Shop list, which gains optional `image` (https), `active` and `updatedAt` (set by the server when a product changes); older settings still parse. An optional `feed` source reads JSON at `FLAIROC_FEED_URL` (https on flairoc.com only, 5 s timeout, 512 KB cap, redirects refused, refreshed at most every 15 minutes, last good copy kept, manual list until the first good read). Only id, category, title, url, image, active and updatedAt are read: price, currency and every other field are dropped at ingest and never appear in any API payload.
- **Outbound:** every FLAIROC link goes through `GET /api/out/flairoc/:id?src=&market=`, which redirects (302) only to the exact stored address of a product that is eligible now (FLAIROC on, country and category offered, active) and records a `flairoc_outbound` event (M-074); anything else answers 404 "This FLAIROC product is no longer listed on Matlao." The route takes an id, never an address. Links keep a new tab, `rel="noopener noreferrer"` and the FLAIROC label. FLAIROC never enters the bag; Matlao is not the merchant of record.
- **Agent choices, open to change:** the shopping country travels as `market` because it is a device preference (M-057); without it, any FLAIROC country is accepted. Admin › Shop keeps a link's id while its address is unchanged, so clicks stay attached to the right product. The feed shape is Matlao's proposal (docs/commerce/FLAIROC.md) until FLAIROC offers one. Images are carried but not yet shown.

## M-074 · 13 December 2026 · Commerce events and a revenue report of verified money only

- **Context:** same request: give admins a truthful revenue report.
- **Events:** migration `0047_commerce_events.sql` adds append-only `commerce_events` (kinds `flairoc_outbound`, `product_view`, `product_impression`, `bag_add`, `checkout_start`; surfaces `shop`, `feed`, `explore`, `post`; product ref; nullable account; nullable visitor hash). A trigger refuses changes and deletions, except clearing `account_id`, which account deletion (M-063) now does. A guest's visitor hash is address plus browser with a daily salt held only in memory. The same visitor, kind and product within 30 minutes counts once. Browsers may report only impressions and views, through public `POST /api/commerce/events`, 300 an hour per address (the install budget pattern, M-060). The shop records `bag_add` and `checkout_start` itself.
- **Report:** Admin › Revenue (`/admin/revenue/`, admin role) counts plan invoices read back as paid, shop goods and delivery payments recorded on orders, less refunds recorded on shop orders, by UTC day and per currency, never adding currencies. Simulated rows, staff and curated accounts' money, and plan money held for a person are listed apart and never counted. The funnel counts impressions, views, bag adds, checkout starts and paid orders. FLAIROC shows outbound clicks by product and surface, labelled "clicks, not sales; FLAIROC sales and any commission are not reported to Matlao". Campaigns show only a note until promotions are built. "Costs not recorded": no margins.
- **Agent choices, open to change:** staff and curated accounts are excluded from money totals too (shown separately) rather than only from the funnel; shop refunds are dated by the order's last update; plan refunds are not amounts in Matlao (made in WooCommerce); in `test` billing mode the page says amounts are test payments; events are kept indefinitely.
- **Owner decisions needed:** whether staff purchases should count as revenue; how long commerce events are kept; whether commerce events belong in "Download my data"; whether FLAIROC will publish a feed (and its address), or any sales or commission reporting.

## M-058 · 13 December 2026 · Promote: paid post promotion as one campaign system, simulated on staging, real charging off until the owner approves the GHS price

**Authority:** the owner's 8 December promotion rules (M-017: own or any post, never a product or service; top three slots on archive, tag and search pages; country required, town optional; minimum USD 1; a click adds 300% of the impression cost, an enquiry 500% with no click cost) and the 12 December approval of all of the blueprint's AI suggestions with every number admin-configurable (M-050). Payments follow M-052, M-056 and M-057. Built on `feat/promote`; details in [PROMOTIONS.md](../commerce/PROMOTIONS.md).

- **Pricing:** impression b, click total 4b, enquiry total 6b; an enquiry after a charged click adds 2b, never 9b in all. Spend = b(I + 3C + 5Q). Each admitted impression reserves 6b (with an enquiry beneficiary) or 4b until its 24-hour window closes; an impression is refused when the rest of the prepaid budget cannot fund that maximum. Guarantee floor(budget / 6b or 4b) in 7 days from approval; below it the full payment is refunded, otherwise the unspent budget; one extension instead of a refund. All amounts are integers (pesewas, and micro-GHS for charges).
- **Placeholder, not approved:** b is stored in GHS as 15000 micro-GHS (GHS 0.015, the blueprint's USD 0.001 at an assumed rate) with `basePriceApproved:false`, and the minimum budget is GHS 15 for the owner's "USD 1". Real (non-simulated) checkout is refused until an admin records the owner's approved price. Simulated staging checkout works with the placeholder.
- **Placement:** Explore search and its place and domain filters (hashtags through the search text). A campaign shows only when its post matches that same search for that viewer; organic copies on the page are removed; "Promoted by" appears when the payer is not the creator.
- **Measurement:** impressions only from a viewability beacon (50% for 1 s in a foreground tab) carrying an HMAC-signed, viewer-bound, single-use token per served slot (`PROMOTION_TOKEN_SECRET`); one per viewer per campaign per day; the payer, the creator, staff, curated accounts, signed-out requests without a user agent and hidden tabs never count. Clicks open the post from the slot; enquiries count only to the declared beneficiary's offering attached to the post, within 24 hours.
- **Payments:** a WooCommerce fee-line order with `_matlao_campaign`, read back on the shared webhook and a worker poll; wrong meta, amount or currency goes to staff. Refunds are obligations staff make in WooCommerce; Matlao marks them done when the order reads back refunded.
- **Agent choices, open to change:** "Let others promote my posts" defaults on and lives on the Promote page; no member pause in v1 (staff can suspend); staff with the moderator or admin role review and suspend, admins settle, check refunds and change settings; the viewer's country comes from Cloudflare's country header only behind the trusted edge, then the searched place, then an admin fallback country (GH); slots appear only on searched or filtered Explore views, not the unfiltered default view, the home feed or profiles; the audience check refuses campaigns when fewer than 20 distinct people searched the target in 7 days or the guarantee exceeds last week's viewer-days (admins can lower it or turn it off, and the page then says "best effort" with the full refund still applying); a click must follow a counted impression; guests count for impressions and clicks (keyed by an HMAC of address and user agent); drafts priced under old terms cannot be paid; maximum budget GHS 10,000; settlement runs automatically when the last attribution window closes.
- **Not decided here:** the GHS base price and minimum budget (owner), the guarantee wording shown to members, and campaign totals on Admin › Revenue (waiting for PR #98).

## M-077 · 13 December 2026 · WooCommerce variable products in the official shop

**Requested through the project thread, 13 December 2026:** sell WooCommerce variable products (hair length, colour, texture, density, cap size) in the official Matlao shop; M-075 had left them hidden. Built on `feat/shop-variations`; operator notes in [BILLING-WOOCOMMERCE.md](../BILLING-WOOCOMMERCE.md#variable-products-m-077).

- **Model:** a variable product is one product with `variations`; each variation's id is `woo-<parent>-<variation>` and is what the bag holds. The parent id is never purchasable. Migration `0049_shop_variations.sql` drops and re-adds the `shop_bag_items.product_id` and `commerce_events.product_ref` checks with the wider pattern (0036 and 0047 untouched); everything the old checks accepted is still accepted, so the previous API release keeps working. 0048 was left unused for another thread.
- **What is offered:** only published, purchasable variations with a positive price that name an option for every "Used for variations" attribute. "Any …" variations are left out because selling one would need the chosen value sent as order metadata. Out-of-stock variations are listed so the page can say so; they cannot be added. A failed variations read leaves out only that product until the next one-minute refresh; a variable product is never offered from its parent's price.
- **Price and stock:** the card price is the lowest price of a variation in stock (any variation if all are sold out), always labelled "From GHS x"; the price sort uses it. FLAIROC stays a separate list with no price (M-073, M-075). Stock is the sum over variations, a parent-managed count once.
- **Checkout:** bag changes and checkout check the exact variation's price and stock from the catalogue (cached one minute, as for simple products); a vanished, sold-out or re-priced variation refuses checkout with a message. Goods order lines carry `variation_id`; WooCommerce still prices the order and a different total is shown. Pickup follows the parent's `no-pickup` tag. Order lines store the chosen options.
- **Page:** one radio group per attribute; options sold with no current combination are disabled, sold-out ones marked; price, stock, photo and SKU follow the choice; Add to bag and Buy now stay disabled with a plain reason until a whole in-stock combination is chosen. A link to a variation id opens its parent with that variation chosen. Cards, the feed group and post suggestions link to the page instead of adding to the bag.
- **Agent choices, open to change:** at most 40 variable products and 300 variations per product per refresh, read four at a time; "From" shows even when every variation costs the same; the staging sample "Sample braiding hair pack" uses the existing braids photos in `/media/`, not `/media/shop/`, which has no hair photos; bag-add events record the variation id.
- **Alternatives considered:** one bag line per parent with options in a separate column (rejected: needs a new table and the bag key would no longer name what is bought); expanding each variation into its own catalogue card (rejected: floods the shelf and the feed group); reading variations only on the product page (rejected: the card's "From" price, the price sort and checkout would then rely on the parent's price).
- **Owner decisions needed:** whether "From" should be hidden when all variations cost the same; whether variable products above the 40-product limit are expected.

## M-078 · 13 December 2026 · Share to Matlao from other apps

**Owner instruction, 13 December 2026 (15:08 Accra):** start the follow-ups that do not need the owner and merge them. Share to Matlao was listed as not built in M-053's install plan.

- The installed app accepts photos, clips and audio from the phone's share sheet. Shared text or links alone are not used; Studio says Matlao takes photos, clips and audio.
- The app worker hands the files to Studio through a short-lived on-device handoff: at most 10 files, removed when Studio reads them or after an hour. This is the only media the worker ever holds, and only the member's own shared files. Nothing is uploaded until the member presses Upload in Studio.
- **Agent choices, open to change:** the 10-file and one-hour limits; files are uploaded one at a time through the existing upload panel (Data Saver shrink and resumable uploads apply).

## M-079 · 13 December 2026 · Commerce follow-ups: product impressions, shop and campaign data in the download, purge of shop and Promote records, revenue by day and CSV

**Requested through the project thread, 13 December 2026:** the follow-ups to M-058, M-063/M-064, M-073/M-074, M-075 and M-077 that need no owner decision. Built on `feat/commerce-followups`; no migration.

- **Impressions:** official product cards on `/shop/`, the feed group, Explore shop results and post suggestions send `product_impression` when at least half visible for one second in a foreground tab, once per product and surface per page view (page = path and query), through one shared IntersectionObserver ([product-impressions.ts](../../apps/web/src/features/connected/product-impressions.ts)). They are gathered for 2 s (or until 20) and sent as `{events:[…]}`, fire and forget. `POST /api/commerce/events` accepts that batch (1 to 20, one unit of the 300-an-hour budget, any malformed event refuses the batch) and now refuses `flairoc:` refs from browsers: FLAIROC is counted only by its redirect. The single-event shape is unchanged. Data Saver does not stop impressions (tiny requests). Server deduplication (30 minutes per visitor, kind and product, across surfaces) is unchanged.
- **Download my data:** adds `shopOrders` (lines, totals, stages, dates, area, note and the WooCommerce order number on the receipt; never payment links or order keys) and `promotionCampaigns` the account paid for (post id, whether it is the member's own post, country, place, promoted offering name, budget, guarantee, status, dates, impressions, clicks, enquiries, spend, refund outcome). The export note says commerce events are counts only and not exported (M-074 left this to the owner; this keeps today's behaviour and only explains it).
- **Purge:** the account row stays (M-064), so no foreign key is at risk. The bag is deleted; unpaid `awaiting-payment` orders are cancelled (a late payment goes to staff review as for any cancelled order); paid orders and their money stay untouched for fulfilment, refunds and accounting; the free-text delivery area of finished delivery orders (dispatched, collected, refunded, cancelled) is cleared. Campaigns the account paid for and campaigns promoting its posts stop: draft and awaiting payment → cancelled; in review → declined with the full payment owed (simulated on staging), as a staff decline; active → ended now and settled automatically by the worker under the normal refund rules (below the guarantee the full payment). `needs_review` campaigns stay with staff. Audited `promotion.stopped_account_deleted`; another payer is notified. Ledger, impression and settled rows stay; `promotion_impressions.viewer_account_id` is cleared for the account; `allow_promotion` is switched off.
- **Revenue:** `campaigns.byDay` for members (budgets on the paid day, refunds on the refunded day; simulated, staff and curated left out) with a table on Admin › Revenue, and "Download CSV" built in the browser from the report shown (formula-like text is prefixed with `'`).
- **Agent choices, open to change:** ending running campaigns rather than suspending them, so they settle without a staff step; clearing only finished delivery areas; a 2 s / 20-event batch; page view keyed by path and query.
- **Alternatives considered:** detaching `shop_orders.account_id` (rejected: NOT NULL, and the kept "Deleted account" row already carries no personal data); one request per impression (rejected: a shop page could exhaust the shared 300-an-hour budget and stop product views and FLAIROC counts); server-side CSV (rejected: the page already holds the report).

## M-080 · 13 December 2026 · Comments, reports and enquiries open in place; post page matched to v10

**Authority:** the owner in the project thread, 13 December 2026 15:13 UTC: the post page "is still not perfect as in v10", popups and their contents are not refined, and "the comments on the feed and some other places are pop ups and modals: make them not pop up".

- **Comments never open in a popup.** On a feed card, "Add a comment…" or "Reply…" opens a composer in the card under the latest comment; "View all N comments" goes to the post page. This differs from v10, whose feed opened a comments panel dialog; the owner's instruction wins. On the post page the thread is v10's Discussion layout in the Comments tab.
- **Reports and enquiries open in place**, as v10's ReportButton and EnquiryButton already did: post Report or block (••• in the action row), comment, profile and service reports, and Enquire. Blocking still asks for confirmation. An enquiry no longer jumps to Activity; it confirms with an "Open enquiry" link.
- **Kept as dialogs, as in v10:** the full-photo viewer, feed filters, the people filter and Explore filters (now v10's dialog styling). The install guide (M-053) also stays a dialog.
- **Services tab:** v10's layout with real offerings. Offerings have no price or duration fields, so the card shows the description and photo instead of v10's From / Approx. time. The area filter uses the offerings' own place and service areas.
- **Alternatives considered:** a bottom sheet for feed comments (rejected: still a popup); sending feed comment taps straight to the post page (rejected: loses quick replies in the feed).

## M-081 · 13 December 2026 · Products and services on profiles; optional offering price and time

**Authority:** the owner in the project, 13 December 2026 15:29 UTC: "I should be able to access these (Find accounts to follow, Your products & services) from my profile and users should be able to see other users' Your products & services when they visit their profile." The coordinator asked for v10's price and duration fields at the same time.

- **Own profile:** v10's account links under the profile header: Find accounts to follow, Your products and services, Activity and enquiries, Your library, Saved posts.
- **Every profile** lists the member's active offerings (the same rules as `GET /offerings?accountId=`: services only for Basic and above) with an in-place Enquire. An enquiry from a profile carries no post. Other people's profiles link to the list from the place line, as v10 does with "Products and services". The section is hidden on someone else's profile when they have none.
- **Price and time (migration 0050):** optional. Price is whole minor units with a currency (GHS by default); time is for services only, 5 minutes to 48 hours. Cards show v10's "From" and "Approx. time" only when one is given; an offering without either shows its description as before. Enquiries keep their own snapshot of the terms, as before.
- **Alternatives considered:** a separate `/listings/?profile=` page like v10 (rejected: one more tap for visitors; the anchor link gives the same entry point); a required price (rejected: many stylists quote per head and would be blocked).

## M-082 · 13 December 2026 · Staging test data for every feature, loaded and removed from Admin › Test data

**Owner request, 13 December 2026 (15:16 and 15:23 Accra):** add 20 sample accounts of different types and plans and 30 varied posts, then at least three examples of every Matlao function, so every page can be tested on staging; no AI-made photos or videos, real ones from the internet; private testing that never goes to production.

- **Route:** a staff-only API (`GET`/`POST`/`DELETE /api/admin/test-data`, admin role) and page `/admin/test-data/`, not a script on the server (staging SSH was unavailable on 13 December) and not a migration. Refused unless `APP_ORIGIN` is plainly staging or local (`isStagingOrigin`, as M-056), so it cannot run on matlao.com.
- **Marking:** test accounts are Matlao-managed with import keys `test-data:*`; test identities use issuer `urn:matlao:test-data`, which no sign-in can produce; extra places have source `matlao-test-data`; waitlist e-mails `matlao-test-data+*@example.com`; notification keys `test-data:*`. Removal deletes everything that belongs to or hangs off those rows (including real members' activity on test posts) and the stored files; `commerce_events` rows are only detached (append-only, M-074). No new migration.
- **Media:** 55 photos, 6 videos and 4 recordings from Wikimedia Commons, fetched by the API when loading, stored as `licensed` media with author and licence read from Commons; list in [STAGING-TEST-DATA.md](../testing/STAGING-TEST-DATA.md). Commons has no free recordings of people talking about hair, so narrations are real market and music recordings; their AI transcripts and articles will be thin.
- **Agent choices, open to change:** managed accounts (so account managers can switch in and see each member's own pages); the loading admin's own account gets test follows, shares and notifications, removed with the rest; posts are queued for the normal worker pipeline only after their files are stored, so automatic articles run as for any post within the daily caps; moderation examples are applied after the posts go live; visibility and attachment examples respect each plan's limits.
- **Not covered:** AI-made photos (refused by the owner), keyword research and ranking lists, push subscriptions and install counts (device-specific), staff-written articles (they appear where the AI writer hands a post to staff).

## M-086 · 13 December 2026 · Admins set the device notification rules; sharing with someone tells them

**Owner instruction, 13 December 2026 (15:08 Accra):** start and merge the follow-ups that do not need the owner. The notifications work (M-061, M-062) listed admin switches for the rules and share-list notices as not built.

- **Admin > Notifications:** admins switch device notifications on or off and set quiet hours, the hour of the followers-and-likes summary, the daily limit (1 to 50) and the oldest notice to send (1 to 72 hours). Defaults stay M-061's. Moderators see the rules and two totals (devices with notifications on, messages sent in 7 days). Changes are audited and need a recent password. Switching off drops waiting messages rather than saving them up; Activity still shows everything.
- **Shared with you:** a person newly added to a post, collection or library file shared with chosen people is told once per item. A post that is not published yet tells nobody. Members can switch this off ("Posts, collections and files shared with you").
- **Not built:** mentions, because Matlao has no @mentions yet; a notice when a shared draft is published later.
- **Agent choices, open to change:** the ranges above; equal quiet start and end means no quiet hours.

## M-084 · 13 December 2026 · Closing an in-place panel returns focus to its button; review decisions are announced

**Requested by the owner, 13 December 2026:** start and merge the follow-ups that do not need the owner.

- **Focus return (agent choice):** report, enquiry, comment and reply panels open in place under a button and are removed when closed. Without help, focus fell to the top of the page, so keyboard and screen reader users lost their place. `useFocusReturn` closes the panel and focuses the button that opened it. A sent report focuses its receipt instead. Native `<dialog>` elements keep the browser's own focus return.
- **Review decisions:** a resolved report, service or place request leaves the list. The page now says what was recorded and moves focus to that message.
- **Alternative considered:** turning every panel into a modal dialog. Rejected: v10 opens these in place, and a modal would cover the post being reported.

## M-085 · 13 December 2026 · Enforce the browser security policy, and give link previews a JPEG picture

- **Context:** the pre-launch review left two follow-ups: the Content-Security-Policy was report-only with nowhere to send reports, and link previews used the 720-pixel WebP, which not every app that unfurls links shows. The owner asked for every follow-up that does not need them to be done and merged.
- **Decision:** send the policy as `Content-Security-Policy`. Add `https://*.matlao.com` to img-src for shop photos from the headless WooCommerce site, and `report-uri /api/csp-report`. The API answers 204 and logs one `csp_violation` line per report with the directive, the blocked origin and the page path only, at most 30 a minute.
- **Link previews:** migration 0053 adds `media_assets.share_key`. The worker writes a JPEG copy of the small rendition for each photo and backfills older ones. `?size=share` serves it with `image/jpeg`. Share reads use it when present and fall back to the WebP.
- **Risk:** enforcement was not observed on staging first. Watch `csp_violation` logs after deploy; widen a directive only for a real, named host.

### Addendum to M-082 (13 December 2026, 16:10 UTC): Ranking and keyword samples in the staging test data

**Owner request, 13 December 2026 (16:01 UTC):** "I hope the ranking sample data were also included. if not do so."

- Admin › Test data also loads five hairstyle ranking lists (topic `Hairstyles (test data)`, method `external`; published, withdrawn and draft) and three keyword batches (search trends and DataForSEO shapes). Every position and number is invented and each list names its source as "Matlao test data (not real research)", so nothing passes as real research (M-034).
- They are created by test staff identities and removed with the rest. A ranking computed from Matlao activity is still not built (planned from 2027), so the sample likes and follows do not produce a ranking.

## M-087 · 13 December 2026 · Delivery quotes expire; WooCommerce shows the dispatch hold; commerce audit

**Requested by the owner through the coordinator, 13 December 2026:** a commerce audit, research and order-lifecycle check (brief §15), with a quote validity and a WooCommerce-side dispatch hold if missing. Agent choices below, open to change.

- **Quote validity:** an admin setting `quoteValidityHours` in the `shop` settings (1–720, default 72). The quote must be accepted and paid within it. After it the order moves to the new stage `quote-expired` (migration `0054_shop_quote_expiry.sql`, additive): the member asks for a new quote, switches to pickup or cancels for a full refund; staff can re-quote. A delivery payment already made when the worker notices the expiry is honoured (the member paid the quoted amount); a delivery order On hold (manual MoMo being checked) is left for staff; an unpaid one is cancelled. Default 72 hours keeps a quoted order inside Act 772 s.48's 14-day execution period if staff quote promptly.
- **WooCommerce dispatch hold:** Matlao's stage stays the only dispatch gate. Because a paid goods order is Processing in WooCommerce, Matlao also marks delivery goods orders `_matlao_dispatch_hold=yes`, adds private notes, sets them On hold with "Do not ship: delivery not yet paid (Matlao)" after goods payment, and back to Processing with "Ready to dispatch" after delivery payment. Pickup orders get "Ready for pickup". Only Processing or On hold orders are moved. Writes are best effort and retried by the worker (`woo_synced_stage`). Alternatives rejected: a custom WooCommerce status (needs a WordPress plugin Matlao cannot install) and leaving WooCommerce unmarked (staff could ship unpaid delivery).
- **Also:** a paid goods order cancelled in WooCommerce goes to `needs-review` instead of continuing to dispatch; switching to pickup refuses `no-pickup` items; a delivery order created while the member declined is cancelled at once.
- **Feed group spacing:** `feedGroupEvery` in the `shop` settings (0 = off, 4–50, default 12, the previous constant), for before/after experiments (EXPERIMENTS.md). No per-person A/B split. A settings save without the new fields keeps the stored values.
- **Not decided here (owner and advisers):** the delivery-price disclosure under Act 772 s.47(1)(h), VAT at the 2026 rates (VAT 15%, NHIL 2.5%, GETFund 2.5%, COVID levy abolished) and services registration, Data Protection Commission registration, any creator or FLAIROC commission. See [research](../commerce/RESEARCH-2026-12.md) and [commerce audit](../commerce/COMMERCE-AUDIT.md).


## M-088 · 13 December 2026 · A real place catalogue, forgiving search, and provisional places so posting is never blocked

**Requested by the owner, 13 December 2026 (18:32 UTC):** "finalize the locations". Studio said "No approved places matched that search" and, after a place request, still refused to continue ("Choose a collection and a place…"). Built from the owner-approved design of 8 December (§7, "participation-friendly approach"; approved with all AI suggestions on 12 December).

- **Catalogue (migration `0055_places_catalogue.sql`):** about 1,740 approved places, source `matlao-catalogue`. Ghana: the 16 regions, Accra, Kumasi, Tema, Sekondi-Takoradi and Tamale as broad places, and 511 towns and neighbourhoods (Accra, Tema, Kumasi, Takoradi, Tamale, Cape Coast, Ho, Koforidua and Sunyani areas, every regional capital and many district towns). Nigeria: 1,027 (Lagos, Abuja, Port Harcourt and Ibadan areas plus GeoNames towns). United States: 104 neighbourhoods in New York, Atlanta, Houston, Washington, Chicago and Los Angeles. Sources: a Matlao-reviewed list (`apps/api/data/places/curated.json`) and GeoNames settlements (CC BY 4.0, credited on the Help page). Neighbourhoods point at their city (`parent_id`), towns at their region. Later changes go through `apps/api/scripts/build-places-seed.mjs` into a new migration.
- **Search:** case, accents (including ɛ, ɔ, ŋ, ẹ, ọ, ṣ), punctuation and spacing are ignored; aliases count (Labadi → La, Kumase → Kumasi); every typed word must start a word of the place, its parent or region ("osu accra"); exact, then starts-with matches come first. A near miss (one edit up to 5 letters, two above) comes back as "Did you mean", never chosen silently. A typed broad place ("Accra") is not selectable; the picker says to choose an area within it and lists them. Keys are made by a trigger into `places.name_keys` and `places.search_words`, and by `placeKey()` in the API, because the runtime database role may not execute Matlao functions.
- **Provisional places:** "Can’t find your place?" opens by itself when nothing matches. Adding a place refuses a broad name, offers places we already have under that name ("No, mine is a different place" continues), then creates a pending place (`source='member_request'`, `place_requests.provisional_place_id`) that is selected at once. Only that member's own posts and drafts may use it, and editorial review accepts it. Products, services, service attachments and promotions still need approved places (design §7 and §8: unresolved geography never qualifies attachments or paid targeting).
- **Staff review:** approve keeps the same place id, so posts keep it; "Same as a place we have" moves posts, drafts and offerings to the existing place and marks the provisional one merged; "Turn down" (new `POST /admin/place-requests/:id/reject`, reason required) retires it so nobody can choose it again, and posts already on it keep the typed name. The queue shows how many posts use each request.
- **Staging sample data (M-082):** test places that duplicate a catalogue place are merged into it by the migration, and the next load reuses catalogue places.
- **Agent choices, open to change:** US GeoNames towns (17,000 rows) were left out; Ghana is the launch market and missing places can be added. A turned-down place stays on posts already using it, and the member is not yet told; a notification and a "change place" action on published posts are follow-ups. Provisional places appear in Explore's place filter when used by a public post.

## M-089 · 13 December 2026 · Anyone can promote, from any public post (amends M-058)

**Authority:** the owner, 13 December 2026: "anyone should be able to promote", restating M-017's "own or any post".

- Every member can promote on any plan: their own public posts or anyone else's. That includes staff and curated (managed) accounts. Curated accounts were refused before; their campaign money stays apart on Admin › Revenue and is never counted (M-074). Within an account, owners and editors can promote with it; viewers cannot spend its money.
- A visible "Promote this post" button shows on every public, published post, for everyone. The v10 link inside Post details stays. "Promote a post" is also in the account menu, Account and settings and the membership page links.
- Unchanged: only public, published, unflagged posts, never products or services (M-017). A creator can still turn off "Let others promote my posts" (an agent choice under M-058, default on). Blocks still apply. That opt-out goes to the owner as a question.

## M-091 · 13 December 2026 · "Let others promote my posts" is off by default

**Authority:** the owner, 13 December 2026, asked whether the creator's switch should stay: "Keep it but it should be off by default". Supersedes M-058's agent choice (default on).

- `accounts.allow_promotion` now defaults to false (migration `0057_promotion_opt_in.sql`), and every existing account was set to false. No one had chosen it before launch; only staging data exists.
- Others can promote a creator's public posts only after the creator turns the switch on, on the Promote page. Creators can always promote their own posts.
- The post page asks `GET /api/promotions/posts/:id` before it shows "Promote this post" on someone else's post. The button appears only when that answer allows it, and signed-out visitors do not see it.

## M-095 · 13 December 2026 · More plan and shop surfaces, no new prices

**Authority:** the owner's 13 December audit brief, section 4: "too few product and monetization surfaces", without clutter. Agent choices, open to change. Prices, quotas and terms are unchanged (M-050, M-052).

- **Plans page:** a "Compare plans" table puts every plan side by side, with the price for the chosen interval, every allowance from Admin › Plans, and what each plan unlocks. The unlocks (`features` on `GET /api/billing/plans` and `/me`) are read from the rules that enforce them: collection and post privacy levels, private narration, 30-second narration, service attachments and their control, and Featured members (from the `featured` settings). The page cannot promise more than the server allows.
- **Plan-limit errors:** when the server refuses an action because of the plan ("… or above is required", "choose a larger plan in Membership", "allowance is full", "part of the Max and Ultra plans"), the message carries a quiet "See plans" link. Error boxes (`Problem`) show it as a button.
- **Library:** a storage meter (`GET /api/media/usage`, the same sum and allowance the upload check uses). It reads "Get more space" from 80% used, otherwise "Compare storage on each plan". It is hidden for Ultra and curated accounts.
- **Own profile:** "Upgrade" or "Manage membership" and "Promote a post" join the profile's account links, as in v10's own-profile menu.
- **Saved:** the feed's shop group (5 to 10 items or none, M-075) follows the saved posts, matched to their hashtags. It is not shown while searching.
- **Plan set by staff:** when an account's plan was set by Matlao (no paid period) and the member pays for a lower plan, the page says it replaces the current plan straight away. Found on staging: the admin account on Ultra was offered "Pay GHS 40" for Basic with no warning.
- **Featured members:** the line "A Max and Ultra benefit · 24-hour rotation" is removed under the label (owner, 13 December).

## M-096 · 13 December 2026 · Rankings redesign: a ranked list on arrival, tabs per ranking, pictures for every place

**Requested by the owner, 13 December 2026 (19:02 UTC):** the Rankings page "is not exciting, engaging, or visually captivating enough"; visitors must see ranked items at once rather than a list of categories, switch groups with tabs or dropdowns, and see images, clear positions and metadata. "Do not simply add filters to the existing design."

- **Page:** `/rankings/` opens on the newest published ranking. Each published ranking is a tab (country code, audience, country, and the year when years differ); Country and Year dropdowns narrow the tabs when there is more than one choice. The selected ranking is in the address (`?list=<id>`; the old `?id=` links still open it). Places 1 to 3 are photo cards with gold, silver and bronze markers (#1 large); places 4 and below are rows with a large number, a thumbnail, the evidence and a post count. "How this ranking was made" (method and sources) and "More rankings" (other lists with their top three) follow. Every place links to Explore search for that style. Test-data lists carry a "Test data" badge.
- **Pictures (agent choice, open to change):** a ranking entry has no photo, and none is invented. The API borrows the first image of a public, published post in the list's domain whose caption or hashtags clearly name the style (`apps/api/src/admin/ranking-images.ts`: whole name in the caption, the name as one hashtag, or every meaningful word present; bracketed alternatives count). The most liked match wins and a photo is used once per list. Without a match the place shows a lettered tile. The method box says pictures come from Matlao posts and are not the source's data. Positions and evidence are unchanged.
- **API:** `GET /rankings` adds `domainId`, `topic` and `leaders` (top three names) and accepts `audience=everyone`; `GET /rankings/:id` adds `postCount` and, when matched, `image {url, smallUrl?, width?, height?, postId}` per entry. No migration (0062 was offered and not used).
- **Follow-ups not built:** staff choosing a photo for an entry (would need a column on `ranking_entries` and a picker in Admin › Research); movement since last year (needs two published years of the same list).

## M-093 · 13 December 2026 · Header Feed · Explore · Shop · Rankings; phone bar scrolls under a fixed More; feed photos open the post

**Authority:** the owner in the project thread, 13 December 2026 19:02 UTC (audit brief, sections 7 and 8) and 19:05 UTC (how to open a post from the feed).

- **Header:** exactly Feed, Explore, Shop, Rankings, in that order. This replaces the 15:57 request (Rankings and Saved). Saved stays reachable from the account menu, the member's own profile links and the bookmark in the phone masthead. Community stays in Explore's links and the account menu.
- **Phone bottom bar (agent choice, open to change):** a hybrid. Feed, Explore, Create, Shop and Rankings fit a 390 px screen; Activity, Saved and Profile scroll in from the right under a More button that stays fixed with a higher z-index. More opens Community, Collections, People, Fields of inspiration, Media library, Your products and services, Account and settings, and Help in place above the bar. It closes on a tap outside, Escape or navigation. The current destination scrolls into view.
- **Alternatives considered:** a fixed five-item bar with More (rejected: Shop and Rankings, now primary, would sit behind More); a scrolling bar alone (rejected: no reliable way to everything else).
- **Feed into the post page (owner, 19:12 UTC):** a tap on the card's own space (header, caption area, gaps) or on the caption opens the post page at the photo shown. Photos stay viewable in the card: a photo tap opens the in-card viewer, as before. Links, buttons, media, the comment box and ••• keep their own actions; selecting text does not navigate; Ctrl/⌘-click is left alone. The comment icon already opened the post's comments. Only a true tap opens the post: a press that moved more than 10 px (a scroll, swipe or drag) never does; no touch-action limits or tap delay were added. Desktop shows a soft hover on the card. Keyboard users reach the post through the caption and the date link. No new button.

## M-083 · 13 December 2026 · Members ask once for another review of a reviewed report

**Authority:** v10 prototype Activity > Reports ("Request another review", `references/prototypes/v10/src/app/activity/page.tsx`), parity item 58 in docs/design/06, and the owner's 13 December instruction to finish the follow-ups that don't need them. The 7-day limit comes from the draft community rules (section 5, Appeals).

- A reporter can ask for another review of any report they made once it is reviewed: post, service, comment, profile or private message. One request per report, within 7 days of the review (a message report has no review time, so its 7 days count from the report). The reason is 1 to 800 characters, as in v10.
- Staff see requests under Moderation with the original report and a link to the item. They change the item with the usual moderation actions (M-020), then record "kept" or "changed" with a note to the member. The member sees the outcome on the receipt and gets a notification. Decisions are audited.
- Requests live in a separate table, `report_appeals` (migration 0052), so the three report tables and their staff flows stay unchanged.
- **Not covered:** appeals by the owner of hidden or removed content, and of account limits. Those still go by email as the draft community rules say.
- **Alternatives considered:** reopening the original report (rejected: loses the first decision and mixes it with new reports from other members); unlimited requests as in the v10 prototype (rejected: one request per report keeps the staff queue bounded).

## M-092 · 13 December 2026 · Places imported from GeoNames and CountryStateCity each week, with staff review; "Use my location" and a map pin in Studio (builds on M-088)

**Owner decision, 13 December 2026 (19:01 UTC), on a decision card:** "Full import + Use my location": the server imports GeoNames and CountryStateCity, refreshes weekly with staff review, and Studio gets Use my location and an optional map pin. The owner added: "use my location map should be the best one possible and it should be free. i dont want to pay for this now". This follows the owner's earlier rule in the revised blueprint (host GeoNames and CountryStateCity ourselves and update them in the background; no country, region or big city on its own) and the v10 prototype's `UseMyLocation`.

- **Import (migration `0058_places_import.sql`, additive):** places gain `latitude`, `longitude`, `population` and `staff_locked`; `place_sources` maps each source record to a place; `place_import_runs` and `place_import_changes` hold each run's proposed adds, updates and retirements; `place_requests` gain `pin_latitude` and `pin_longitude`.
- **Sources:** GeoNames country files (`download.geonames.org/export/dump/{CC}.zip` plus `admin1CodesASCII.txt`, CC BY 4.0) and the CountryStateCity cities file (GitHub release `csv-cities.csv.gz`, ODbL 1.0). Populated places only; a place under the "broad population" setting (default 1,000,000) is fine enough to post with; each is attached to the nearest town of 50,000+ people within 30 km, else its region. Duplicates across sources (same name within 8 km) become one place with both mappings.
- **Weekly with staff review:** the worker queues a run each week (a day later after a failure), downloads and stages the changes, and marks the run ready. Nothing changes for members until a staff admin presses **Activate** in Admin › Places; they can also **Discard** it or **Roll back** an activated run. Places the team reviewed (catalogue, member-added, staff) only gain coordinates and spellings; a staff-locked place is never changed by an import. A source that suddenly returns under half its previous records is refused.
- **Settings (Admin › Places, `commercial_settings` key `places`):** countries to import (default Ghana and Nigeria; the US file is large), the broad-population threshold, and weekly updates on or off. "Check for updates now" runs one at once.
- **Use my location:** Studio asks the device once, sends the position in a POST body to `POST /api/places/nearby` (so it never appears in an address or log), and shows the six nearest fine places on a map and in a list to choose from. The position is not stored. When nothing is near, the "Can’t find your place?" form opens with a pin where the member is.
- **Map pin:** optional on a new place, dragged or tapped; stored rounded to 3 decimals (about 100 m). Editorial review shows it as an OpenStreetMap link.
- **Free map:** OpenFreeMap (`tiles.openfreemap.org/styles/liberty`, OpenStreetMap data, no key, no account, no usage limits) drawn with MapLibre GL JS 6.22 (BSD-3). The MapLibre worker is copied to `public/maplibre/` at build time (`apps/web/scripts/copy-map-worker.mjs`, not committed). CSP adds `tiles.openfreemap.org` to `img-src` and `connect-src` and `worker-src 'self' blob:`; Permissions-Policy now allows `geolocation=(self)`. The map loads only when a member opens it, and Studio works without it.
- **Agent choices, open to change:** OpenFreeMap has no uptime guarantee; if it becomes a problem, self-host its tiles (PMTiles) on our own storage. Activation runs inside the staff request, which is why the US is off by default. Help and privacy drafts mention the sources, the map and that the position is not stored.
- **Not verified:** the real GeoNames and CountryStateCity downloads (blocked in the agent's sandbox; tested with fixture files) and the real OpenFreeMap tiles in a browser (host blocked; the MapLibre worker was checked with a local style). Both need a staging check after deploy.

## M-090 · 13 December 2026 · Invites made prominent; member invite links and where each new member came from

**Owner request, 13 December 2026 (18:53 UTC):** the "Invite friends" section on the account page "is not obvious enough and is not noticed... solve that", and "have you addressed everything" the project files say about affiliate and referral marketing. The marketing thread had an open recommendation to track invite codes and sources (recommended yes); this builds it ahead of the owner's answer, as the owner asked for everything that does not need them.

- **Prominence:** the invite panel is now the first thing on the account page (`/account/#invite`), with invites left, people joined, a WhatsApp button, Share (where the device offers it) and Copy link, and one row per code (the old "Not used yetCopy invite link" run-together text is gone). Also: an Invite button with the count in the desktop header (hidden under 991 px), "Invite friends" with the count in the account menu and on your own profile's links, an invite card in the feed after the third post and on your own profile (each hidden for 14 days on that device when dismissed), and a card on your post right after Studio publishes it that sends the post with your invite.
- **WhatsApp:** every send button opens `wa.me/?text=` with a short message that ends with the link, so WhatsApp shows the preview. `/join/` now has its own link preview: "Ama invited you to Matlao" (the inviter's display name, only for an unused code from a member, never staff or curated accounts), with the app icon; noindex as everywhere.
- **Member links:** each non-curated account gets an 8-character key (`referral_keys`, made on first use). Shared post links from a signed-in member carry `?ref=KEY`. With sign-up open the invite is `/join/?ref=KEY`, which names the member and offers Create an account. While invite-only, codes stay the way in (M-066 unchanged).
- **Sources:** the web app keeps the last tagged link a visitor opened (member key, invite code on /join/, or `utm_source`/`utm_medium`/`utm_campaign`) in a first-party cookie `matlao_src` for 30 days. When that visitor creates an account, the API records one `signup_sources` row in the same transaction (`via` = invite, member_link, campaign or direct; spent invite wins, then a member key, then a campaign tag; your own key never credits you) and clears the cookie. Existing members signing in are not touched. Migration `0056_referrals.sql`, additive.
- **Admin › Invites** (`/admin/invites/`, admin role): sign-ups by source for 7/30/90/365 days, who brought people in (codes, codes used, joined, joined by link, have posted), tagged campaigns, a tagged-link maker for posters, WhatsApp Status and QR codes, and the latest new members.
- **Privacy:** the member who invited someone sees only a count, in the app and in Download my data (`peopleInvited`); the new member's export shows how they joined. Deleting an account removes its key and clears its landing page. The privacy notice draft names the `matlao_src` cookie and the "How you joined" data (lawyer review still pending, M-069).
- **Not built, waiting for the owner:** any reward for inviter or invitee, creator or affiliate commission on shop sales, payouts, FLAIROC commission (needs an agreement), ambassador programmes or leaderboards, and any reward. Agent choices open to change: last tagged link wins, 30-day cookie, 14-day hide for cards, header button desktop only.

### Addendum to M-090 (13 December 2026, 19:24 UTC): owner decisions on invites and referrals

**Owner, 13 December 2026:** "i agree with everything and 3 a month invite."

- **Invites per member: 3 a month** (supersedes M-066's 3 for life). `MATLAO_INVITES_PER_MEMBER` is now a monthly allowance; months are UTC calendar months (Accra time). New codes are made when the member looks; unused codes from earlier months stay valid. The panel says when the next invites arrive.
- **Agreed with the recommendations:** no reward for inviting during the pilot; no creator or affiliate commission on shop sales until the shop takes real payments; ask FLAIROC for an affiliate agreement with sales reporting before any commission is counted (Matlao keeps counting clicks only); invite and source tracking stays on as built.
- The owner also approved merging PR 131.

## M-097 · 13 December 2026 · Staff sessions up to 8 hours on staging only

**Chosen by the owner, 13 December 2026 (19:24 UTC), on a decision card:** "Staging only: 8 hours". Several testers were signed out of the owner's admin account every hour by the one-hour staff limit (M-045).

- `STAFF_SESSION_LIFETIME_SECONDS` may be up to 28800 when `APP_ORIGIN` is a staging origin (`isStagingOrigin()`, the same rule that gates simulated payments, M-056). On matlao.com and every other origin the maximum stays 3600, and a larger value stops the API from starting.
- The staff password check now also follows the staging value there: staff on staging enter their password at most once per 8 hours. Members are unaffected.
- Staging sets `STAFF_SESSION_LIFETIME_SECONDS=28800` in its environment file (operator step). Supersedes M-045's one-hour maximum for staging only.

## M-094 · 13 December 2026 · Photo-led Community pages and a refined Studio

**Authority:** the owner's 13 December staging audit brief, sections 5 and 9. Layout and wording are agent choices, open to change.

- Community, Makers, Discover people and Collections use one card grid: three columns on desktop, two on tablets, one on phones. Each card leads with a mosaic of up to three recent public photos (people) or four (collections). Only public, published posts and ready images supply covers; a hidden profile shows initials, not its portrait.
- Community keeps v10's purpose (find people to follow) but uses the photo grid instead of v10's two-column list, as the owner asked for three columns and rich imagery.
- Studio: choosing or dropping a file starts its upload straight away (Studio and Library). A paused or failed upload still waits for "Resume upload". Data saver shrinking (M-059) and the media cap (M-076) are unchanged.
- Every Studio step ends in the same action bar: Back, the draft status and Continue, or Submit post on Review. Review shows the chosen photos and an Edit link per row. Desktop adds a "Your post" summary beside the steps.


## M-098 · 13 December 2026 · Monetization follow-ups: interval savings, follow nudge, promotable samples

**Authority:** the owner, 13 December 2026, asked to complete everything still open. These are the defaults from the plans and monetization audit (`/mnt` monetization-audit.md, decisions 4 and 5), which the owner had not overruled. Agent choices, open to change. No price, quota or term changes.

- **Interval savings:** plan cards show "Save N%" for quarterly and annual prices, worked out from the admin prices against paying monthly (rounded down; hidden at 0). On phones the Compare plans table says it can be swiped, and its label column is narrower.
- **Free follow nudge:** M-017's rule is unchanged: a Free account receives new follows only after it follows 20 eligible accounts. When someone is refused for that reason, the Free account now gets an Activity notice, "Someone wants to follow you", at most once a day. It explains both ways forward: follow more people, or choose a plan. The refused follow still changes nothing else.
- **Promotable samples:** Admin › Test data now loads paid sample accounts with "Let others promote my posts" on, so Promote on someone else's post can be tested (M-091 made the switch opt-in). Samples loaded before this keep the switch off until they are reloaded.
- **Fixes from the staging checkout test (22:10 UTC):**
  - The audience message no longer suggests "Try the whole country" when the whole country is already chosen.
  - Explore's screen-reader count includes sponsored posts.
  - A 502, 503 or 504 without a JSON body, as during a release's short API restart, reads "Matlao is updating. Please try again in a moment."

## M-099 · 13 December 2026 · Promote: no refund after delivery; extend to use the rest of the budget

**Owner, 13 December 2026 (22:21 UTC):** "Refuse campaigns where too few people search … Remove the refund rule. rather ask them to extend the time to consume the budget."

- Supersedes M-058's settlement rule (full refund below the guarantee, otherwise the unspent budget). Settlement now records what was delivered and charged and refunds nothing. Unspent budget stays on the campaign; the payer is notified and can extend it for another delivery period at the same budget, before or after settlement, until the budget is used (`extensionsAllowed`, now default 52, admin-set 0–104).
- The figure on the Promote page is now "expected impressions, at least" rather than a money-back guarantee. The audience check (`requireMeasuredAudience`) stays on by default: campaigns where too few people searched are refused before payment.
- Still refunded in full: a campaign staff decline before it runs (nothing was delivered), and payment errors (wrong amount, paid after cancelling). A campaign staff suspend settles with what it delivered and cannot be extended. If a promoted post disappears because its creator deleted their account, the payer is told staff will contact them about the unspent budget (agent choice; a wallet credit would fit here if the owner approves a wallet).
- No real campaign has been paid (production checkout is off; staging is simulated), so no campaign was sold on the old terms. Lawyer review of "no refund" under Ghana's consumer and electronic transactions law is still pending, with the other legal drafts (M-069).
- Not decided: a Matlao wallet (non-withdrawable credit for plans and Promote). Recommendation given to the owner; nothing built.

### Addendum to M-052 (13 December 2026, 22:3x UTC): no paid "downgrade" from a staff-set plan; simulation obeys the checkout switch

Found in the owner's staging click-through (V10-AUDIT, "Plans offers downgrades with a Pay button" and "checkout opens while the admin commerce switch is off"). Agent fixes, no owner choice involved.

- A member whose plan staff set (no paid term) is no longer quoted a payment for a lower plan: that charged them to lose features. Quote and choose now answer "Your Ultra plan was set by Matlao staff … ask Matlao staff; there is no charge." Higher plans are bought normally and Free still works. Replaces M-095's staff-set-plan warning on the Plans page.
- `MATLAO_BILLING_MODE=simulate` no longer skips the Admin › Plans checkout switch: with the switch off, staging shows "Plan purchases are paused by an admin." Staging testers turn the switch on to test simulated payments.


### Amendment to M-096 · 13 December 2026 · "Similar look" photos

**Reason:** the staging retest (19:53 UTC) found only 2 of 10 places in the Ghana women's test list with a photo; the owner asked for images on ranked items. Agent choice, open to change.

- When no public post names a style, a post of the same style family may lend its photo, marked "Similar look" on the card and in the image description (families in `ranking-images.ts`: braids, cornrows, locs, twists, fade, wig, weave, afro, cut, waves, knots, threading). One shared ordinary word ("Ghana") never counts, and #afrocomb is not an afro.
- Exact matches choose photos first; similar looks take what is left, and no photo repeats within a list. The post count still counts only posts that name the style. The API marks such pictures `image.match = "similar"`.
- With the staging test data this covers about 7 of 10 places per list (was 2 to 5). #1's photo now loads with high priority over a coloured card background.

### Addendum to M-090 (13 December 2026, 22:37 UTC): invite settings on an admin page

**Owner, 13 December 2026:** "make the invite setting a admin page." The owner also noted that seeded content and accounts already answer the empty-app concern.

- Admin › Invites now opens with **Who can join**: By invitation or Open to everyone, and invites per member each month (0–50). Saved in `commercial_settings` key `invites` `{ inviteOnly, perMonth }`; no migration. Saving needs an admin and a recent password check, and is audited (`admin.invite_settings`). The new setting applies at the next sign-up; existing members are never affected.
- `MATLAO_SIGNUP_MODE` and `MATLAO_INVITES_PER_MEMBER` are now only the defaults used until an admin saves (`AuthService.currentSignupSettings`). Member links and source tracking work in both modes.

## M-102 · 13 December 2026 · Staff merge duplicate places in Admin › Places (builds on M-088 and M-092)

**Owner request, 13 December 2026 (22:47 UTC):** "yes build", answering the offer to add a way for staff to merge two approved places. Staging showed two "Osu" places in Ghana: the catalogue's Osu (Accra, Greater Accra) and an earlier staff-approved Osu with the parent "Accra, Greater Accra" and no map position.

- **Possible duplicates:** Admin › Places lists approved fine places in one country with the same main name that are within about 10 km of each other or, when one has no map position, share the first part of their parent name. Pairs involving a place people added come first. `GET /admin/places/duplicates?countryCode=`.
- **Keep this one:** `POST /admin/places/:id/merge {intoPlaceId}` moves posts, drafts, products and services, service areas, promotions and import mappings to the kept place, points child places at it, adds the old name as another name for it, and marks the other place merged. Same country only; a town cannot merge into a whole city or region. Admin role, audited (`places.merge`). The M-088 review merge uses the same code (`apps/api/src/places/place-merge.ts`).
- **These are different places:** `POST /admin/places/duplicates/dismiss` remembers the pair (migration `0060_place_duplicates.sql`, table `place_duplicate_dismissals`), audited (`places.not_duplicate`).
- **Agent choices, open to change:** no automatic merging; staff decide each pair. A merge is not undone from the page; the merged row keeps `replaced_by_id`, so it can be restored by hand.

## M-104 · 13 December 2026 · Waitlist invites by email at a random time, and "invite only" wording

**Owner, 13 December 2026 (23:08 UTC):** change "Matlao is opening by invitation" to "Matlao is invite only for now"; after the waitlist line add "Can be as early as a few days or some hours from now"; "for those who provide their emails for waitlist, randomly send email within 2 - 72 hours. admin page should have switch and settings for this." **23:14 UTC:** the invite panel should say "invite only at this moment", the monthly number is an admin setting, and admins may turn invite-only on several times a year as a marketing and scarcity feature.

- Matlao had no email sending of its own (sign-in mail is AccessLobby's). Added a small SMTP mailer (`apps/api/src/mailer.ts`, `nodemailer`), configured only on the worker with `MATLAO_SMTP_URL` (smtp:// or smtps://, any provider) and `MATLAO_MAIL_FROM`. Agent choice: SMTP rather than one provider's HTTP API, so the owner can use any provider. Which provider and sender address is an open owner decision.
- Settings in `commercial_settings` key `waitlist` `{ autoInvite, minHours, maxHours }` (default on, 2 and 72; 0–720, min ≤ max), saved with the rest of Admin › Invites "Who can join" (recent password, audited `admin.waitlist_settings`). Migration `0061_waitlist_invites.sql` adds `invite_due_at`, `invite_sent_at`, `send_attempts`, `last_error` to `waitlist_entries`.
- Each person gets their own random time when they join (or, for people already waiting, when an admin turns the switch on). Changing the range does not move times already given. The worker checks every minute; it sends nothing while the switch is off or mail is not set up, so people are held rather than skipped. A code is made with no inviter; a failed send is retried every 15 × attempt minutes, at most 5 times; an email that already belongs to a member is marked done without mail. A crash between sending and recording could send one invite twice (accepted).
- Admin › Invites lists the waitlist (newest 500) with each invite's status, **Send now** (`POST /api/admin/waitlist/:id/send-now`) and **Make code** (unchanged). Worker writes `platform_settings.mailer` `{ ready }` so the page can warn when mail is not set up.
- Wording: Join headline "Matlao is invite only for now."; the account invite panel says "Matlao is invite only at the moment…" and uses the admin's monthly number (`invitePanelText`). Admin help text notes invite-only can be switched on and off, for example several times a year. Privacy notice draft adds the waitlist email row (provider to confirm).

## M-100 · 13 December 2026 · Matlao wallet: closed credit for plans and Promote

**Owner, 13 December 2026 (22:31 UTC):** "build the wallet now and activate it fully even before launch", after asking for a wallet that pays for plans and promotions with no withdrawal and no refund, and whether the shop should accept it.

- Built and on by default (`commercial_settings` key `wallet`, migration `0059_wallet.sql`): top-ups through WooCommerce (simulated on staging), spending on plans and Promote, history, Admin › Wallet with corrections and settings. See docs/commerce/WALLET.md.
- No withdrawal, no transfer to members, no refund. Members accept this before each top-up. The **shop does not accept the wallet** (agent choice from the owner's own question: it closes the "pay from wallet, return for a cash refund" route).
- Supersedes M-099's remaining cash refund: a campaign staff decline is credited to the payer's wallet. Budget a payer can no longer use (post removed, creator left or stopped allowing promotion) is credited at settlement. An account holding a wallet balance can't be deleted (owner, 13 December 2026, 22:59 UTC: "an account with balance can not be deleted but can be deactivated from public. user can still login and can contact support. and the balance can be used to promote others posts."): it can be deactivated instead (`POST /api/me/deactivation`; profile hidden, public posts made private, reversible with `DELETE /api/me/deactivation`). The member can still sign in, contact support and spend the balance promoting other members' posts. If money reaches the wallet after a deletion request, the purge deactivates the account instead and tells the member.
- Limits (agent defaults, admin-editable): top-up GHS 5 to 2,000, balance up to GHS 5,000, quick amounts 20/50/100/200.
- Real top-ups in production follow the plan payment switches; production payments stay off until launch. Bank of Ghana e-money licensing and consumer-law review are still open (docs/commerce/WALLET.md).


### Addendum to M-102 (13 December 2026, 23:50 UTC): the import no longer copies our own places, and a one-click cleanup

**Found on staging, 13 December 2026:** the new "Possible duplicates" list showed that the first import (M-092) added GeoNames copies of places already on Matlao's own list (for example Abraka and Agbor in Nigeria; at least 40 in Nigeria and about 10 in Ghana). Cause: a place without a map position could be matched by only one source record, so when GeoNames listed the same place twice, the second record was added as a new place.

- **Import fix:** a place that a record already matched in this run takes that record's position, and any other record of the same name within 8 km joins it (as another source mapping) instead of becoming a new place. Two records of a new place within 8 km of each other also become one place.
- **Cleanup:** Admin › Places › Possible duplicates has "Merge every imported copy of our own places" (`POST /admin/places/duplicates/merge-imported {countryCode}`, admin role, audited `places.merge_imported_copies`). It merges each GeoNames or CountryStateCity copy listed against a place Matlao reviewed into ours. Pairs of two imported places stay for staff to judge. No migration.

## M-105 · 13 December 2026 · v10 Studio details on posts; only the name is bold on feed cards

**Authority:** the owner, 13 December 2026, 23:35 UTC: "on the feed's post card, only the name should be bold, not the title" and "some of the studio text fields and their uses and behaviors in posts on the v10 prototype are not present in staging". The details below are agent choices, open to change.

- Studio gains v10's optional fields: post title (up to 100 characters), style category (v10's eight categories), credit (this account or a named person, public), transcript ("Add or correct the transcript", up to 16,000 characters) and a description for each photo or clip. All are optional. Descriptions were limited to curated accounts before and are now open to every member. The caption moves to the Details step, as in v10. The content domain shows Hair as fixed.
- On posts: the title becomes the post heading and the tile title. The caption stays as written. "Credit · Name" sits under the caption; the post still says "Posted by" the account. Style and Credit appear in Post details. A description becomes that photo's text alternative.
- A creator's transcript is shown with a public recording in place of the automatic transcript (M-018 still holds: public audio has a transcript). The article writer still works from the audio.
- "Use my location" already exists on main (PR 134) and is not repeated. v10's separate "transcript edition" is not built.
- The feed card's caption link uses normal weight; only the account name is bold.


## M-106 · 13 December 2026 · Invite allowance per day, week, month or year; waitlist range in any unit

**Owner, 13 December 2026 (23:26 and 23:28 UTC):** "allow the invite duration to be set by admin too: day, week, month"; asked what the account page shows with 5, 10, 30 or more codes; for the waitlist range, 2 and 72 hours stay the default but "admin should be able to change the figures and duration: day, week, month, year."

- Admin › Invites "Who can join" adds **How often**: each day, week (Monday start), month or year, in UTC (`commercial_settings.invites.period`, default month). `perMonth` keeps its name for compatibility but now counts per period. `GET /api/invites` returns `period`.
- Supersedes M-090's carry-over rule (agent choice, so daily or large allowances can't pile up): each period a member gets new codes up to the allowance, but never holds more unused codes than the allowance. Unused codes stay valid and count towards it.
- Account invite panel: codes are listed unused first and only the first 3 are shown, with "Show all N codes" / "Show fewer codes". The text follows the period ("every week").
- Waitlist range: earliest and latest each take a number and a unit (hours, days, weeks, months of 30 days, years of 365 days), up to 1 year. Still kept as hours (`minHours`, `maxHours`), plus `minUnit`/`maxUnit` for display. No migration.

## M-108 · 14 December 2026 · Spending a wallet down: blocked-delete explanation and promoting several at once

**Owner, 14 December 2026 (00:09 UTC), on the wallet blocking deletion (M-100):** "they should be informed why they can deleted and what do to be able to delete and how to spend the credit. also meaning the promotes using the credit must all consume it first, so they some promote multiply post from several locations at same time at others accounts."

- Account › Your data, the refused deletion request and the wallet rules now say why deletion is blocked (wallet money can't be withdrawn or refunded, so deleting would lose it), that the account can be deleted once the balance is spent to zero, and how: pay for a plan, or promote posts, with links to Plans, Promote › several at once and the wallet. Deactivation stays the alternative.
- **Promote several at once** (Promote page, `#several`; Wallet links to it): choose up to 10 posts (your own, the one opened with "Promote this post", or another member's post by pasted link) and up to 5 places (whole countries or towns), one budget each; at most 20 campaigns. `POST /api/promotions/bundle/quote` prices each campaign and names any that can't run; `POST /api/promotions/bundle/wallet` pays them all from the wallet in one transaction, all or nothing. Each is a normal campaign (same eligibility, creator permission, audience check, review, decline credits the wallet), noted with its bundle id. No migration.
- **Owner, 14 December 2026 (00:15 UTC):** "this should be possible for any user at anything as long as they pay. every thing on Matlao is prepaid. no post-paid." So "several at once" is open to every member on any plan and payable from the wallet or by card or mobile money in **one WooCommerce checkout** (`POST /api/promotions/bundle/checkout`; staging simulates it with `POST /api/promotions/bundle/:id/simulate`). Migration `0065_promotion_bundles.sql`: table `promotion_bundles` (one order, `_matlao_promotion_bundle` meta, total read back before anything moves) and `promotion_campaigns.bundle_id`. Campaigns wait in "Awaiting payment" until the order is paid; a short or mismatched payment sends them to needs review; cancelling one unpaid campaign cancels the bundle and its order.
- **Prepaid check (agent, 14 December):** no Matlao flow bills after delivery. Plans are paid before the period starts (M-052; MoMo renewals are paid by the member before renewal, card auto-renew is not built). Promote budgets are paid before review and spend never exceeds them (M-058, M-099). Shop delivery that is quoted after checkout is paid before dispatch (M-087). The wallet is prepaid credit (M-100).
- Agent choices, open to change: the same budget for every campaign of a bundle; the limits 10 / 5 / 20.

## M-107 · 14 December 2026 · Sponsored cards in the Feed's right-hand column

**Owner, 13 December 2026 (23:39 UTC):** "in the feed, the space under here in the image should be used for promotions and ads. i think similar to how youtube does it." The image showed the empty column under "More to explore". **14 December 2026 (00:04 UTC):** "yes" to one or two "Sponsored" cards there from Promote campaigns, with Matlao's own offers when none is running.

- Up to `feedRailSlots` cards (Admin › Promotions, default 2, 0 to 2; 0 turns them off) under "More to explore", sticky while the feed scrolls, hidden below 900 px. Phones never request them.
- `GET /api/feed/sponsored` serves running campaigns that target the viewer's country, with the same signed tokens, viewability rule, charges, blocks and exclusions as Explore slots (M-058), and no search match. Feed views are not counted as searchers for the audience check.
- When no campaign is running, the column shows Matlao's own offers labelled "From Matlao" (agent choice of order): an invite if the member has one, a shop pick, Promote, plans.
- Agent choices, open to change: sponsored cards take the whole column when present (no mix with house offers); a campaign bought before this change can also show here.

## M-101 · 13 December 2026 · Admin doctrine and job-based admin navigation

**Owner request, 13 December 2026 (22:41 UTC):** "Try to consolidate the admin page where possible without making the ux bad. research effective and best admin ui, ux, principles, mindset, best practises, industry standards, etc. let improve our admin as much as possible and also create an mindset, ethos, doctrine, etc moving forward." Earlier the same evening the owner asked how to use the long sideways admin tab row on desktop (answered by the arrows of PR 145).

- **Doctrine:** [docs/design/07-ADMIN-DOCTRINE.md](../design/07-ADMIN-DOCTRINE.md) sets the mindset, 14 principles, the groups and a checklist for every staff page. AGENTS.md points to it.
- **Navigation:** the 21-tab sideways row is replaced by six job-based groups (Review and safety, People, Money, Content, App, AI and system; Wallet, M-100, joined Money on 14 December) declared once in `apps/web/src/features/connected/admin-sections.ts`. From 1100 px a sticky sidebar shows every group; narrower screens show the current group's pages in one row (ScrollRow, PR 145) and an "All admin pages" panel. Every URL is unchanged; no page was removed or merged.
- **Overview:** leads with "Needs a decision" counts that link to the queues, then lists every admin page in the same groups (before, it listed 9 of 21). Counts come from new staff-only `GET /api/admin/summary` (counts only, no migration); Editorial review and Moderation links carry the same counts.
- **Alternatives considered:** keep the single row with arrows only (PR 145; still hides 2/3 of the tools); two rows of tabs (groups, then pages; less scannable than a sidebar and still sideways on phones); merging page bodies now (the AI, install/notification and plan/featured merges are listed as next candidates because their pages are owned by other work).
- **Agent choices open to change:** group names and membership, the 1100 px breakpoint, the moderation count definition (flagged or pending report; merely hidden items are not counted).

### Addendum to M-101 (14 December 2026, 00:38 UTC): first page merges

**Owner, on a decision card, 14 December 2026:** "Both" (merge PRs 145 and 154, then build the suggested page merges).

- **AI:** AI and costs, Article writer and Keys are now one page titled "AI" with three tabs (Features and costs, Automatic articles, Keys) at their old URLs. The automatic-articles switch moved from Keys to Automatic articles. The API is unchanged and still returns the switch from `/admin/settings/keys`.
- **Install and notifications:** App install and Notifications are one page with two tabs at their old URLs.
- The admin navigation drops from 22 entries to 19. Every old URL still opens its part. Shared pattern: `AdminHub.tsx`, with `embedded` part pages and `also` paths in `admin-sections.ts`.

## M-109 · 14 December 2026 · Member names, handles and staff approvals

**Authority:** the owner, 14 December 2026, 00:13 UTC, choosing from the agent's proposals: display name "editable in Matlao"; re-copy email and organisation names at sign-in (sign-in thread, PR 164); staff Rename and Clear handle, logged; a freed handle held 30 days and more reserved words; a billing name at checkout, no legal name for now; real members' plans by approval; curated accounts "approval for both" (creation and plan); a switch "Staff can create curated accounts", on, with approval; Rename and Clear handle through the same queue when an account manager asks.

- Members set their Matlao name in Edit profile: 2–60 characters, one line, at least one letter or number, nothing containing "Matlao" except on curated accounts, once every 14 days. Organisation names come from AccessLobby; curated names change from Admin. `accounts.display_name_source` (accesslobby/member/staff): a sign-in refresh may only overwrite `accesslobby`.
- A freed @handle (changed, account deleted, cleared by staff) is held 30 days. Only the account or person that held it may take it back; a handle staff cleared is held for nobody. Reserved: account, admin(s), administrator, api, explore, help, helpdesk, matlao, me, moderator(s), official, root, security, staff, support, system, team; handles starting with "matlao" only on curated accounts.
- Staff rename an account or clear its handle with a reason the member sees, audited (`staff.account_renamed`, `staff.handle_cleared`). Admins and moderators act at once; account managers only on curated accounts, through approval.
- Admin › Requests: a real member's plan change is asked by an admin and approved by a different admin; with one admin, that admin confirms twice. Still not a payment (M-040). An account manager's new curated account, curated plan change, rename or handle clear waits for any admin; an admin's own applies at once. Declining needs a note.
- "Staff can create curated accounts" (`commercial_settings` key `curated`, default on). Off: account managers cannot ask for new curated accounts; admins still can.
- Agent choices: new curated accounts start on Basic (supersedes M-024's Ultra default); bulk import of curated accounts is admin-only because it would skip approval; a pending curated account is not created until approved, so it cannot post.
- Receipts use a billing name the member gives at plan, shop and Promote checkout (`accounts.billing_name`), prefilled with the last one or the display name, sent to WooCommerce as first and last name. No legal or official name is collected.

## M-110 · 14 December 2026 · Content domains are switched in Admin › Content domains

**Authority:** the owner, 14 December 2026, 00:46 UTC, agreed to build the page and asked for this explanation on it: nothing in admin controlled the domain; a domain only works once it has its own style categories and rankings, so today only Hair can be switched on. The details below are agent choices, open to change.

- `/admin/content-domains/` (Content group) reads and writes the `content_domains` table from migration 0031. Moderators and admins read it; only admins switch, after a recent password check, and each change is audited.
- A domain is open for posts only when it is switched on and ready. Ready means it has its own style categories and rankings; the code list `READY_DOMAINS` holds only `hair`. Not-ready domains cannot be switched on, and the last open domain cannot be switched off.
- Studio offers the open domains from `GET /api/content-domains`: one is shown as fixed, several as a choice. The server refuses posts in any other domain. Posts already in a domain stay up if it is switched off.

## M-103 · 13 December 2026 · Rankings scale to many countries

**Owner, 13 December 2026 (22:44 and 22:46 UTC):** asked whether Rankings works with 120 countries, then "yes build it" to the proposal below.

- The page shows one country at a time. It opens on the country named in the link; otherwise the visitor's last choice on Rankings, their shopping country if set, the Cloudflare edge country, the browser language's region, Ghana, then the country with most lists (first that has a ranking wins). Tabs hold only that country's lists (audience, plus topic and year when they differ).
- The Country dropdown is replaced by a searchable picker (name, word, code and everyday names such as UK or Ivory Coast), recent choices first, then grouped by region with the current region first.
- `?country=all` is an overview of every country with a ranking, grouped by region, with a search box. Below a ranking, "More in <region>" shows up to six nearby countries and links to the overview.
- New GET /api/rankings/countries; the page no longer loads every ranking. The unfiltered GET /api/rankings cap rises from 200 to 500 (it silently cut lists before).
- Regions follow the UN geoscheme with the Caribbean and Middle East split out (agent choice). Country badges use the two-letter code, not flag emoji, because Windows does not draw flag emoji.

## M-111 · 14 December 2026 · Pages load with fewer, earlier API requests

**Authority:** the owner, 14 December 2026, 15:16 UTC, answered "yes" to checking the API for pages that need many round trips, after agreeing to stay with REST and not add GraphQL. The measures below are agent choices.

- Matlao's API stays REST only. When a page needs many requests, it gets one combined REST endpoint or parallel requests, not GraphQL.
- Measured on staging (signed in, 14 Dec 15:20 UTC, data reads only, photos not counted): Feed 15 reads in 3 rounds, post page 14 in 4 rounds, profile 7 in 3, Explore 7 in 2 plus 4 Featured counting posts, Rankings 6 with 3 in a chain. Shop 6, Studio 6 and Admin 4 were fine.
- Main cause: every viewer-keyed read ran twice, once while /api/auth/me was answering and again when the viewer was known. Those first reads already carry the session cookie, so `useResource` now keeps them once auth/me confirms the session (`createScopeCarry` in resource-cache.ts). A read that failed during that moment is asked again. Sign-out or another account still loads afresh.
- Identical reads in flight together share one request (the Feed asked for /api/shop from several rails). A reload always asks afresh.
- GET /api/posts/:id/page brings the post, its first 50 comments, attachments and related posts in one request; each part is handed to its component (`primeResource`, used once, same session generation, 15 s). The post page reloads that combined answer after a like or follow, a little more server work than reloading the post alone.
- GET /api/rankings?country=&open= adds one list's detail, so Rankings needs two requests in a row instead of three.
- Featured circles seen together are counted in one POST (up to 20 ids) instead of one per circle.

## M-116 · 14 December 2026 · Capacity fixes for 20,000 daily members

**Authority:** the owner asked on 14 December 2026 (18:01 UTC) whether Matlao and its shop can handle 20,000 daily members, 5,000 orders and 10,000 new posts a day and 100,000 products and services. Routine fixes are merged under the owner's standing go-ahead of 14 December 01:07 UTC. The measures below are agent choices. The capacity report and the server plan are a separate owner decision (M-114).

- Measured on a local copy (PostgreSQL 16, 4 CPUs, 1 GB shared buffers like the pilot plan) seeded with 100,000 members, 1 million posts, 3 million media files, 8 million likes, 4 million comments, 2.2 million follows and 100,000 offerings. Before: opening the Feed managed 4 a second (People list grouped every post on each open), the Following feed 2 a second (walked every public post), search hit the 15 s statement limit, Community lists took 0.4–2 s.
- People and public collections are ordered from the newest public posts (`recentOwners`), exact by construction; the old grouping is the fallback. The Following feed reads each followed person's newest posts through their own index. Results were compared byte for byte with the old code on the seeded copy.
- Search (migration 0067): a word index on caption, article and public transcript (expression index, `simple` configuration, so no English stemming), word indexes on collection, place and people names, and place/collection indexes for newest-first lists. Each way a post can match is read separately and merged. Words now match whole words or their start ("knot" finds "knotless"), not any substring ("less" no longer finds "knotless"); names match by word too. The places list comes from the newest 100 matching posts. A private narration transcript is still never searched.
- The worker runs jobs in two lanes, AI (write-article, regenerate-article, generate-image) and everything else, several at once (`WORKER_AI_CONCURRENCY` default 4, `WORKER_MEDIA_CONCURRENCY` default 1). Before, one AI article (up to minutes) held up every photo and recording.
- `API_PROCESSES` runs several API processes on one server (Node cluster; default 1). Without `PROMOTION_TOKEN_SECRET`, the first process generates one and shares it, so Promote tokens verify in every process.
- After: Feed opens 72 a second (115 with 3 API processes), Following 72, People 119, Community 124, search 17 a second (10 ms for rare words, about 0.4–0.5 s for very common ones), a mixed member load about 260 requests a second without search on the same 4-CPU machine that also ran the load generator.
- Not changed, noted for later: the shop reads only the first 100 WooCommerce products (the M-113 rebuild replaces this), every write and every 30 s of a session checks AccessLobby, each photo view is an API request with 3–5 database reads, and very common search words still cost about 0.4 s.

## M-117 · 14 December 2026 · CETECH's Medusa shop backend, first slice

**Authority:** the owner [redacted M-141] on 14 December 2026, 20:21 UTC: "start building this now as soon as possible. do everything that do not need me and merge asap. do the medusa and matlao tasks that have to do with the shop. we will do the marketplace medusa later." Architecture as in M-113 (revised) and the omnichannel report of the same evening. The defaults below are agent choices where the owner has not answered.

- Medusa v2.24.0 lives in `services/commerce`, its own pnpm project outside the `apps/*` workspace, with its own CI job (`.github/workflows/commerce.yml`). Telemetry off.
- Payments: Paystack through the community plugin `medusa-payment-paystack` 2.1.1 (MIT, reviewed), extended by Matlao: charged amount and currency must match the cart, Mobile Money and card only, https return address. Test keys only until the owner gives live ones. The manual provider is allowed only outside production with `MEDUSA_ALLOW_MANUAL_PAYMENT=true`.
- Ghana region in cedis, tax-inclusive prices, one 20% tax line (VAT, NHIL, GETFund); delivery GHS 30 flat as a placeholder and free pickup at the CETECH store, both priced before payment; one stock location tagged with a placeholder ERPNext warehouse.
- Two ERPNext companies, CETECH and Consolidated Businesses (owner, 14 Dec 20:31 UTC), in one Medusa: products tagged `metadata.company`, one stock location per company carrying its ERPNext warehouse and cost centre (owner 20:36: each company uses cost centres), channel "CETECH Next.js shop" sells CETECH only, channel "Matlao shop" sells either or both by the setting in the store's `metadata.channel_companies` (default both). Any company added to ERPNext later can be added and sold on Matlao (owner 20:34) with `add-company.ts`; the CETECH Next.js channel refuses other companies. A mixed Matlao basket becomes one order per company. Recommended, waiting for the owner: one Paystack payment split to each company's subaccount.
- The Matlao shop will switch from WooCommerce to Medusa behind a setting; WooCommerce stays the default until the owner switches. The marketplace Medusa is later.
- Still the owner's: live payment keys, delivery zones and prices, store address, warehouse names, tax advice, production and the live ERPNext.

### M-117 addendum · 14 December 2026 · Connected stores, one catalogue

**Authority:** the owner [redacted M-141], 14 December 2026, 20:43 UTC: Matlao should sell from many WooCommerce and Medusa instances, stores and channels at once, all products appearing as one, and any WooCommerce or Medusa store can be connected FLAIROC-style and send buyers to itself. 20:52: FLAIROC and any store can be either kind.

- Not a WooCommerce-or-Medusa switch: a list of connected stores (`MATLAO_SHOP_STORES`, up to 20), each `sell` (checkout in Matlao) or `redirect` (listed in Matlao, bought on the store), all feeding one catalogue with a label per product. The original WooCommerce store stays as store `woo`.
- Agent choices: a WooCommerce store other than the original is `redirect` only for now (sell is the next slice); each store is read in parallel and cached for a minute, and a store that fails keeps its last good list; one checkout per seller (store and company), the rest stays in the bag; a Medusa order is priced with delivery before payment and paid in one Paystack payment; redirect clicks are counted as `store_outbound` commerce events (migration 0068).
- Owner, 20:51 UTC: each connected store pays a monthly integration fee and a commission per product sold, set per store. Not built yet; proposed that Matlao bills the fee itself (prepaid) and takes sell-here commission as a Paystack split at payment. How to charge send-out stores is asked of the owner.
- FLAIROC keeps its current feed until it is moved into the list as an ordinary entry.

### M-117 addendum · 14 December 2026 · What connected stores pay Matlao (migrations 0069, 0070)

**Authority:** the owner [redacted M-141], 14 December 2026. 20:51 UTC: every connection, company or store selling on Matlao pays a monthly integration fee and a commission per product sold, set per store; Matlao may run this itself or through Medusa. 21:00 UTC: a send-out store chooses (1) a prepaid fee per click from its wallet, (2) commission on sales its WooCommerce or Medusa reports back from Matlao clicks (affiliate-style tracking), or (3) both, each with its own rate, a percentage of the sale or a fixed amount. 21:05 UTC: build and merge everything that does not need the owner. Standing rule (14 Dec 00:15): everything on Matlao is prepaid.

- Terms per store in `shop_store_terms` (0069): owner account, monthly fee, sale-here commission, send-out model `none|click|tracked|both`, click rate, tracked rate. Rates are `{kind: percent|fixed, value}`; percent in basis points (100 = 1%), fixed in pesewas. A store with no terms is free.
- Agent choices: Matlao bills these itself, from the store owner's Matlao wallet (wallet kinds `store_fee`, `store_fee_refund`), not through Medusa, so one rule covers WooCommerce and Medusa stores and nothing is post-paid. A charge the wallet cannot cover is recorded as owed, and a store that owes, has no owner while it has charges, has this month's fee unpaid, or cannot pay its next click is not listed until settled. The monthly fee renews by the worker on the paid-until date; a short wallet notifies the owner once. A percent click fee is a percentage of the product's listed price; clicks are counted once per visitor and product in 30 minutes. Sell-here commission is charged when a Medusa order is confirmed paid (a Paystack split to subaccounts needs real subaccounts and is left for the owner).
- Tracked sales (0070): when a store tracks, the "Buy on" link carries `matlao_click`; the store reports `POST /api/shop/stores/:key/conversions` with a per-store token (shown once, stored as a SHA-256 fingerprint) within 30 days of the click; a refund report credits the commission back or waives it if still owed. Admin › Shop › Connected stores sets the terms and makes the token.

## M-036 · 12 December 2026 · Moderation platform contract, accepted in part

**Owner request, 12 December 2026:** "Also setup all that is needed for all types of account moderation (and every other types of Moderations on Matlao app) and all kinds of moderations on Matlao; ensure they also dont conflict with AccessLobby and ownership or features and fuctions is not breached or duplicated or confused between AccessLobby and Matlao."

**Owner decisions, 12 December 2026, 09:08 Accra (accepted):**

- **Scope:** "This should be designed and built for AccessLobby and all apps that connects to it. Especially for our ecosystem of peer apps." The rules are one platform contract in AccessLobby ADR 024 and its peer moderation guide. [Matlao's implementation](../MODERATION-BOUNDARY.md) follows it.
- **Verification:** "Individual and organisation verifications are handled by ZeroTrust Verify. Even other peer app send the task or the individuals and organisations to ZeroTrust Verify for verification and background checks." Matlao sends tasks to ZeroTrust Verify. It never verifies anyone or runs background checks itself.
- **"Yes hide."** When AccessLobby suspends a person, Matlao hides that person's public content and restores it when the suspension is lifted. On closure, the content is hidden permanently, then Matlao's retention rules apply.
- **"Yes that split."** Matlao staff hear appeals about Matlao's own actions. AccessLobby operators hear appeals about platform-wide actions.
- **"Yes."** Matlao staff may refer a person to AccessLobby. Only an AccessLobby operator decides.

**Companion records:** AccessLobby [ADR 024](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/adr/024-moderation-boundary.md), [peer moderation guide](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/peers/moderation.md) and AccessLobby decision MOD-001, all in PR 160.

**Proposed, not accepted:**

- **Ownership.** AccessLobby owns platform standing, ZeroTrust Verify owns verification, and Matlao owns Matlao standing and everything else in Matlao. No status with the same meaning exists in two places.
- **Extend, don't duplicate:**
  - Account history goes in `moderation_actions` (new target `account`).
  - Current sanctions go in a new `account_sanctions` table.
  - `content_reports` is extended to every target, keeping `attachment_id` from M-037.
  - `message_reports` stays separate.
  - The member and staff reason lists merge.
  - Notices reuse `notifications`.
  - Signal holds and a labelled copy of AccessLobby standing go in `accesslobby_standing`.
- **Signals:** Matlao reads the AccessLobby `error` codes. It uses `organizationStatus` in `accesslobby.memberships.v0.2` (being added in AccessLobby PR 158) and, when built, `accesslobby.standing.v0.1`.
- **Referrals:** `accesslobby.moderation-referral.v0.1` carries IDs, a category and a summary, never content, message text or the reporter's identity.

**Open:** Thirteen Matlao decisions (design section 10) and the open AccessLobby decisions in ADR 024 section 9. Phases M1 to M6 take 22–37 engineering days. M1, hiding content on an AccessLobby suspension, comes first because the owner's decision applies now.

**Alternatives considered:**

- Keeping a suspended person's content visible. This was the earlier recommendation; the owner chose to hide it.
- Using AccessLobby admission grants as Matlao's ban tool. Rejected because admission is broad entry, not moderation.
- Mirroring AccessLobby suspension as a Matlao sanction. Rejected because it would duplicate a status.
- Sending reported content to AccessLobby. Rejected because AccessLobby never holds app content.
- Verifying in Matlao. Rejected by the owner's ZeroTrust Verify decision.

_Numbering:_ M-036 was reserved for this proposal in draft PR 32 (12 December). The entry was brought onto main unchanged on 18 December 2026 in the housekeeping pull request, so it follows later numbers in the file.

## M-013 · 18 December 2026 · Operational identifiers stay out of the public repository

**Authority:** the owner approved this housekeeping on 18 December 2026. The number M-013 was used for the same rule by the unmerged branch `docs/public-cleanup` (11 December), which never reached main; it is recorded here so the number keeps one meaning.

- The repository stays public. Server IP addresses, SSH key file names, Cloudflare tunnel, Access, team, policy and DNS record identifiers, the AccessLobby staging application ID and the old staging issuer host, B2 key and bucket IDs, container IDs and workstation paths stay out of Git. Documents say "the staging server", "the production server", use placeholders such as `<staging-host>` and `<staging-key>`, or say the value is kept in the private operator record or the server's environment file.
- Test fixtures keep documentation-range addresses (`203.0.113.x`, `198.51.100.x`) and private test addresses such as `172.18.x` in tests.
- Git history still holds the earlier values. A history rewrite is out of scope: no password or private key was ever committed, these identifiers map the infrastructure but do not grant access, and a rewrite would disrupt open branches.
- Alternative not chosen: making the repository private.

## M-120 · 18 December 2026 · Forward Email sends Matlao's own mail

**Authority:** the owner's decision of 18 December 2026.

- Matlao's outgoing mail (waitlist invites and other invites, M-104) goes through [Forward Email](https://forwardemail.net). Sign-in, verification and recovery mail stay with AccessLobby.
- Worker settings: `MATLAO_SMTP_URL=smtps://<alias>%40matlao.com:<generated password>@smtp.forwardemail.net:465` and `MATLAO_MAIL_FROM="Matlao <...@matlao.com>"`. Host and port checked against Forward Email's SMTP guide and FAQ on 18 December 2026 (port 465 SSL/TLS, the recommended one). Nodemailer decodes `%40` in the user name; checked locally.
- Before it works the domain needs Forward Email's DNS records (MX and TXT verification, SPF, DKIM, Return-Path, DMARC), outbound SMTP approved for the domain on a paid plan, and an alias with SMTP enabled and a generated password. Steps are in [the auth README](../../apps/api/src/auth/README.md#mail-provider-forward-email-m-120).
- Nothing is sent until both variables are set on the worker and it restarts; invites wait in Admin › Invites until then. The password lives only in the server's environment file. No code change was needed: `apps/api/src/mailer.ts` already takes any SMTP URL.

## M-121 · 18 December 2026 · Matlao production on the shared production server; pilot areas

**Authority:** the owner's decisions of 18 December 2026. Builds on M-039 and the server plan question (M-114).

- Matlao production runs on the existing shared production server [redacted M-141], as an isolated Compose project `matlao-prod`: no published ports (traffic through the existing proxy or tunnel only), memory limits on every service, its own environment file, its own bucket, and working backups (with a restore check) before any real data.
- AccessLobby production must be live first (M-039 stands). Neighbouring apps on that server are not changed.
- No server address, key name or dashboard link goes in the repository (M-013).
- **Pilot areas:** all three, from the start: Madina–Adenta–Haatso–Legon, Spintex–Tema, and East Legon–Labone–Cantonments.
- Related decisions recorded in their own pull requests: Paystack live from day one is M-119; Cloudflare R2 for media is M-118.

## M-122 · 18 December 2026 · The shop uses CETECH's separately run Medusa

**Authority:** the owner's decision of 18 December 2026. Changes where the Medusa backend of M-117 lives; the Matlao side of M-117 stays.

- The Medusa backend is owned and run by CETECH in its own repository, `WB-DevWorld/CETECH_Medusa`. Its storefront contract for Matlao is `docs/handover/MATLAO-STOREFRONT-CONTRACT.md` in that repository.
- Matlao's staging `MATLAO_SHOP_STORES` entry for Medusa points at that service's https address with its "Matlao API" publishable key. Matlao keeps its client (`apps/api/src/shop/medusa.ts`, `stores.ts`), migration 0068, connected-store fees and tracking (0069, 0070) and the WooCommerce tracking plugin.
- The in-repo copy (`services/commerce`, `ops/Dockerfile.commerce`, `ops/compose.commerce.yml`, `.github/workflows/commerce.yml`) is removed in a separate draft pull request, which merges only after Matlao's staging shop is switched to CETECH_Medusa and a test order passes.
- Waits on CETECH deploying their staging.

## M-118 · 18 December 2026 · Public media from Cloudflare R2 at a fixed address

**Authority:** the owner, 18 December 2026: "merge PR 189 now and build R2 + Cloudflare (M-118) before the pilot", choosing option A of the media design (public renditions copied to R2 behind a fixed media host; private files stay on B2). Routine merge under the standing go-ahead once CI is green.

- **Why.** Every view was an API request that checked access and signed a fresh, private B2 link (M-059), so nothing could be shared-cached and B2 download caps broke staging (PR 189 added a disk copy as a stopgap). Rendered files already have unique, never-reused names, so a public copy can be cached for a year.
- **What.** The worker copies the renditions (full, small, clip poster, link-preview JPEG; clips and voice notes too) of files a signed-out visitor may open now into R2 with `Cache-Control: public, max-age=31536000, immutable`, under the same key, and records each in `media_placements` (migration 0071). Storage sits behind a provider-neutral `PlacementStore` (`apps/api/src/media-edge.ts`) so a future control plane can place copies elsewhere.
- **API.** A global GET interceptor rewrites `/api/media/:id/content` addresses in answers to the fixed address when that rendition has an active copy and no pending check; link-key, staff-review and `/api/share` addresses are never rewritten. `/api/media/:id/content` 302s public reads with a copy to it. Agent choice: one interceptor instead of changing each projection, so feed, post, profile, shop, Explore and page bundles all follow one rule and shapes stay the same.
- **Removal.** Triggers in 0071 on posts, post and offering media, media files, offerings and accounts queue a check for every change that can make a file non-public (privacy, delete, moderation, account deletion, profile hidden, plan). While queued, the API stops embedding; the worker removes the copy, retries failures through `storage_deletions` (new `provider`/`purge_url` columns) and purges the address via the Cloudflare API (skipped with a log line without `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ZONE_ID`). Agent choice: triggers rather than calls in each code path, so a new path cannot forget the removal; they queue only while the worker reports the feature on, or for files that still have copies.
- **Backfill.** A resumable worker sweep (cursor in `platform_settings.media_edge_backfill`) queues existing public files in batches.
- **Off by default.** Without the five R2 settings nothing is queued and B2 + disk copy behave exactly as before.
- **Not done:** responsive `srcset` sizes 360/720/1080/1600 (next step); nothing is configured on Cloudflare or staging yet.

## M-119 · 18 December 2026 · Paystack for plan payments, live from day one (supersedes the WooCommerce-only route of M-052 for plans)

**Authority:** the owner decided on 18 December 2026: "Paystack live from day one" for the invite-only pilot. Recorded by the agent that built it. Choices below are the agent's unless marked as the owner's.

- **Decision (owner).** Plan payments can go straight to Paystack. This supersedes M-052's rule that plan payments go only through headless WooCommerce. WooCommerce stays available as a provider and is still the default (`MATLAO_BILLING_PROVIDER` empty or `woocommerce`), so nothing changes until the setting and keys are set. Manual MoMo stays allowed: through WooCommerce, or by staff giving the plan by hand once they have confirmed a transfer. Matlao stays the only subscription scheduler.
- **How (agent).**
  - Checkout uses Paystack's hosted checkout (`POST /transaction/initialize`, pesewas, GHS, card and mobile_money), one transaction per invoice with reference `mtl-plan-<invoice id>` (migration 0072: `paystack_transactions`, `billing_invoices.provider`, `billing_events.reference`).
  - The return (`GET /api/billing/paystack/callback`) and the webhook (`POST /api/billing/paystack/webhook`, hex HMAC-SHA512 of the raw body with the secret key) both verify with `GET /transaction/verify/:reference`. The plan changes only when Paystack says `success` and the amount, currency and key mode match the invoice, the same rule as the WooCommerce read-back. Anything else goes to staff review and is never applied.
  - Each delivery is recorded in `billing_events`. A repeat of a delivery that reached a final outcome is a duplicate.
- **Keys and modes (agent, from the owner's brief).** The secret key stays on the server. `MATLAO_BILLING_MODE` keeps its meaning. `test` needs `sk_test_` keys and `live` needs `sk_live_` only; a mismatch is refused with a startup log line, and plan checkout stays closed. `simulate` stays staging-only, is refused on matlao.com and never calls Paystack (M-056).
- **Not built.**
  - Card auto-renew. Members pay each renewal themselves after reminders (M-052).
  - Paystack for wallet top-ups (M-100) and Promote's direct checkout (M-058). Those use their own WooCommerce order paths, so they stay on WooCommerce or simulation for now. `paystack_transactions.purpose` allows them later.
  - Paystack splits and subaccounts.
- **Unchanged.** The shop's Medusa Paystack flow (M-117). Refund and cancellation progress stay separate from plan progress; refunds are made in the Paystack dashboard.
- **Consequence.** Real charging in production needs the owner to set live keys after the test-mode steps in `docs/BILLING-PAYSTACK.md` pass on staging. If the Medusa shop uses the same Paystack business, the dashboard's single webhook URL per mode must be agreed with CETECH first.
- **Evidence.** `apps/api/test/paystack.test.ts` (fake Paystack). Not yet run against Paystack.

### M-121 addendum · 18 December 2026 · How production is installed (agent choices)

**Authority:** M-121 (owner) and the owner's standing go-ahead for routine pull requests; the choices below are the agent's.

- **Override, not a fork.** `ops/compose.production.yml` is layered on `ops/compose.yml`, so staging and production run the same service definitions. The env file is read with `--env-file` for interpolation only, not `env_file:`, keeping the existing rule that no container receives the whole file (it holds the admin and migration passwords and backup keys).
- **No traffic until cutover.** Traefik labels ship with `traefik.enable=false` by default (`MATLAO_TRAEFIK_ENABLE`); the install, restore drill and smoke run first, and routing is switched on by recreating web only. Router, network, certificate resolver and entrypoint names come from the env file, since they are per-server.
- **Same images as CI.** `deploy-production.sh` deploys only a commit on main whose verify, container and publish jobs passed, pulling CI's published `ghcr.io/wb-devworld/matlao-{api,web}:<sha>` images and pinning their digests; production does not build images on the shared server. Every change needs `--yes-production`; `--dry-run` runs every check.
- **Backups.** Every 6 hours a dump is encrypted with gpg (AES256, passphrase in a root-only file) and copied with rclone (throwaway container) to an S3-compatible bucket separate from staging and from media; at 02:30 UTC the same run also reads the copy back and restores it into a disposable, memory-capped database. Local retention defaults to 7 days on production; bucket retention is a lifecycle rule the owner sets.
- **Swap.** A 4 GB swap file with `vm.swappiness=10`, added by an idempotent script, because the shared server has none and Matlao adds up to about 3.8 GB of limits.
- Supersedes nothing. Rejected: a separate production compose file (drift from staging), building on the production host (CPU and memory spikes next to 45 live containers).

## M-123 · 18 December 2026 · Checkout tax display is an admin setting (planned after launch)

**Authority:** the owner, 18 December 2026: admins and operators should be able to choose how checkout shows tax.

- **Decision (owner).** Admin › Shop gets one setting with three modes: (1) the tax-included price only; (2) the price plus the total tax; (3) the price plus a VAT, NHIL and GETFund breakdown.
- **Dependency.** Modes 2 and 3 need CETECH_Medusa to return separate `tax_lines` (rates to be set from ERPNext through the Bridge). Until then Matlao falls back to mode 1, which matches today's tax-included Medusa prices.
- **Status.** Planned, not built. Not needed for the pilot.

### M-121 addendum · 19 December 2026 · Production go-live record

**Authority:** the owner's typed approvals in the planning thread (install on 18 December, cutover 21:40 UTC, "release 202" on 19 December).

- Installed on the shared production server with the runbook; not public until the restore drill passed. Cutover about 21:45 UTC on 18 December: Cloudflare proxied to the server, Let's Encrypt certificate, invite-only.
- Sign-in uses AccessLobby production (client `matlao`, public PKCE for now; a confidential client with a secret is planned by the AccessLobby project).
- Media renditions in R2 behind the media hostname (M-118); originals and encrypted backups in separate Backblaze buckets.
- Billing and the shop stay off until the owner's shop GO. The connected store points at CETECH_Medusa production (M-122); the publishable key lives only in the server env file.
- 19 December 14:06 UTC: `84a21e7` (PR 202, `/shop/return/`) released after a backup with a passing restore drill.
- Lesson: never change server-wide settings on the shared host (a registry logout there was harmless only because Dokploy keeps its own credentials).

## M-124 · 20 December 2026 · One checkout per shop: the shop company sells every online order (changes M-117's one checkout per company)

**Authority:** the owner's yes on 20 December 2026 to moving Matlao's shop to one checkout, following the ERPNext team's ADR-0011 of the same day ("the shop company sells"). Choices marked agent are the agent's.

- **Decision (owner, from ADR-0011).** Consolidated Businesses (ERPNext `CB`, Medusa company `cb`) sells every online order, including baskets with goods supplied by several businesses. One Paystack account in the shop's name; no Paystack subaccount split per company. Each Medusa order becomes one draft Sales Order for the shop in ERPNext, with the sales channel, platform "Medusa" and `display_id` as "Store order number". Who supplied what is settled weekly inside ERPNext.
- **What changes in Matlao.** M-117 made one checkout, one payment and one Medusa order per ERPNext company, so a mixed basket needed several checkouts. Now every item of one connected Medusa store is one checkout: one cart, one Paystack payment, one Medusa order. The bag groups by store only (`sellerGroup`), the order's `company` is the store's seller company, lines no longer carry a company, and the delivery or pickup option is the seller company's (`<seller>-delivery`, `<seller>-pickup`). Different connected stores (and the original WooCommerce store) are still paid separately, because they are different systems.
- **Dropped.** The planned per-company Paystack split (M-113, M-117 "who collects money is the owner's call"). Nothing for it was built in Matlao.
- **Agent choices.** The seller is a per-store setting (`seller` in `MATLAO_SHOP_STORES`, default `cb`), so another storefront with a different seller needs no code change. Product cards and bag lines name the store, not the supplying company, because customers buy from the shop. Medusa's `display_id` is stored (migration 0073, `shop_orders.medusa_display_id`) and shown as the order number, so a member, Matlao staff and ERPNext quote the same number. `sales_channel_id` keeps coming from the Matlao channel's publishable key; Matlao sends nothing else for it.
- **Needs the Medusa team (not changed here).** Matlao's channel should hold only `cb` products with `cb-delivery` and `cb-pickup` options, as ADR-0011 says. Until then a mixed basket is delivered under `cb`'s option even if some products still carry `cetech`.
- **Evidence.** `apps/api/test/shop-stores.test.ts` (mixed basket: one cart with both items, `cb-delivery`, one payment session, order number from `display_id`; per-store seller setting) and `store-fees.test.ts`, against a fake Medusa. Not yet run against CETECH_Medusa staging.
- **Status.** Built, in review. Staging only; production waits for the owner.

## M-125 · 21 December 2026 · Matlao owns its analytics; Umami, Grafana, GlitchTip and Metabase around it; Promote becomes Matlao Ads (no Revive)

**Authority:** the owner, 21 December 2026, in the thread "Design Matlao's data, analytics and ads stack": "Use the default answer and your recommendations" for the eight decisions in the [stack doc](https://claude.ai/artifact/G4bzxshKD85JxmNYp9Qi9u); 11:40 the same day the owner changed (7) and (8). Choices marked agent are the agent's.

- **Decision (owner).** (1) No Revive Adserver: Promote grows into Matlao Ads (advertiser reports, targeting by category and search words, frequency caps and pacing, business display slots, conversions, self-serve). (2) Umami for site analytics, not Matomo. (3) The existing Prometheus and Grafana read exporters on the Matlao servers (which server runs them is not recorded yet). (4) Metabase for internal reports from phase 2, not Superset. (5) Member, seller and advertiser dashboards are built inside Matlao, not embedded BI. (6) No outside pixels (Meta, Google, TikTok) during the pilot; a consent banner comes first. (7) Raw events kept at least 5 years and 3 months, for year-on-year comparison. (8) Insights are paid: the Free plan has none, and each higher plan gets deeper insights (summaries, then trends and comparisons, then the full history). A separate range of Data & Intelligence plans will sell aggregated market insight, reports and exports to marketers, agencies, researchers, sales teams, investors and analysts.
- **Rejected.** PostHog self-hosted (officially unsupported, single machine), RudderStack (Elastic License 2.0, hosted control plane), Snowplow (no production use without a paid licence), Sentry self-hosted (16 GB minimum), Plausible CE (no funnels or revenue goals). ClickHouse, dbt, GrowthBook and Jitsu wait for a volume or need trigger.
- **Built (phase 1, part 1).** Migration 0074 `analytics_events`; `apps/api/src/analytics/` (dictionary, `POST /api/events` for post and profile views, `search_performed` from `GET /api/search`, `GET /api/insights`, `GET /api/admin/insights`, 63-month prune in the worker); plan tiers for member Insights (Free locked; Basic 7 days and totals; Plus 28 days, change, day by day; Pro 90 days, viewers, enquiries, best posts; Max a year, monthly bars, where seen; Ultra all 1,918 days), stored defaults overridable in `commercial_settings` key `insights` and shown as four rows on the plans page; deletion and Download my data cover it; web `view-beacon.ts`, `/insights/` for members (link on the account page) and Admin › Insights (People group). Dictionary: [docs/analytics/EVENTS.md](../analytics/EVENTS.md).
- **Agent choices.** Likes, saves, comments, follows, enquiries, sign-ups and payments are read from their own tables, not copied into events. Owners' own views never count; one view per person per subject in 30 minutes, as commerce events (M-074). Search words reach staff only when at least 3 different people searched them; members never see who viewed them. Admin › Insights sits in the People group beside Invites (growth), because the doctrine caps groups at seven. "Paying since" joins `signup_sources` to verified plan invoices, paid shop orders and paid Promote campaigns, so no source column was added to purchases (migration 0075 stays unused).
- **Planned, not built.** Data & Intelligence plans: prices, what each sells, groups of at least 50 people, Act 843 and contract review before any sale. More storage at 5+ years makes ClickHouse (phase 4) likely sooner.
- **Status.** Built, in review. Phase 1 still to do: `/metrics` for Prometheus, GlitchTip error reporting, the Umami tag and their staging containers.

## M-126 · 21 December 2026 · Analytics phase 1, part 2 (M-125): metrics, error reports, site analytics

**Authority:** the owner's acceptance of the stack doc's recommendations on 21 December 2026 (M-125 above). Choices below are the agent's.

- **Built.** `GET /api/metrics` (`apps/api/src/metrics.ts`): Prometheus text, only with `MATLAO_METRICS_TOKEN` (24+ characters) as a bearer token, 404 when unset; route-pattern and status-class labels, 400-series cap, jobs by status from Postgres. GlitchTip reporting (`apps/api/src/error-reporting.ts`) with no new dependency: Sentry store format, `MATLAO_ERROR_DSN`, from the API's 5xx filter and the worker's permanent failures and crash, once a minute per error and place, scrubbed message, no request data. Umami: `/stats-loader/` adds the tracker only when `UMAMI_WEBSITE_ID` is set at run time; `next.config.ts` rewrites only `/stats/script.js` and `/stats/api/send` to `matlao-umami:3000`, so the CSP is unchanged and the dashboard has no public route. `ops/compose.analytics.yml` runs Umami and GlitchTip with their own Postgres on Matlao's internal network. Runbook: docs/OPERATIONS.md "Metrics, error tracking and site analytics".
- **Agent choices.** Hand-written Prometheus text instead of prom-client (one file, no dependency). The browser does not report errors yet (needs a consent-free relay design). GlitchTip events kept 90 days. Umami excludes search strings and hashes and honours Do Not Track.
- **Status.** Built, in review. Not deployed: staging needs the analytics env file, images pinned by digest, the GlitchTip project and the Umami website, done from the owner's PC or Remote Control.

## M-127 · 21 December 2026 · Browser errors go to GlitchTip through the API

**Authority:** agent choice within the owner's acceptance of the analytics stack (M-125) on 21 December 2026. This replaces M-126's note that the browser does not report errors yet.

- **Decision.** The app posts uncaught browser errors to `POST /api/client-errors`; the API passes them to GlitchTip as `source: web`. Sent: error type, message (scrubbed again on the server), stack lines, the page path with ids replaced. Not sent: query strings, page content, cookies (the request omits credentials), addresses or accounts. Limits: 5 a page load in the browser, each message once, no errors from extensions or other sites' scripts; 30 a minute from everyone on the server. No consent banner is needed because nothing identifies a person.
- **Status.** Built, in review. Off in effect until `MATLAO_ERROR_DSN` is set.

### M-124 addendum · 21 December 2026 · Matlao is a marketplace: one checkout for every owner, owner tags kept

**Authority:** the owner, 21 December 2026: Consolidated Businesses is the shop today, but any business must be able to sell on Matlao at any time, through Medusa, ERPNext or other means. When checkout happens in Matlao, the whole basket is one cart and one checkout whoever owns the goods. Every product keeps tags naming its owner and source, so the platform can still tell the businesses apart. Matlao is a unified marketplace, not a shop limited to CB.

- **Corrects M-124.** M-124 dropped the supplying company from order lines and asked the Medusa team for "cb products only". Ownership tags stay instead: products carry `owner` (from Medusa `metadata.owner`/`owner_name`, else the selling company), order lines carry `owner`, `ownerName` and `source`, and each Medusa cart line is sent with `metadata {matlao_source, owner, owner_name}` so the order, the Bridge and ERPNext see who owns each line. The selling company (`seller`, default `cb`) stays the seller of record and picks delivery, as ADR-0011 says.
- **Unchanged.** Checkout outside Matlao stays the redirect mode of connected stores (M-117). Inside one Medusa, goods of any owner share one cart, one payment and one order.
- **Decided (owner, 21 December 2026, on a card).** Every business that sells with checkout in Matlao sells through the one Medusa (CETECH_Medusa), so every basket is one cart and one payment whoever owns the goods. Businesses on other systems are listed with checkout on their own site (redirect). Matlao does not collect one payment for several backends. The legacy WooCommerce store and any second sell-mode store keep checking out separately until they are retired or moved into Medusa.
- **Evidence.** `shop-stores.test.ts` (owner tags on products, lines and cart line metadata), `shop-variations.test.ts`.

## M-128 · 21 December 2026 · Matlao uses the owner's existing monitoring stack and GlitchTip

**Authority:** the owner, 21 December 2026, in the thread "Design Matlao's data, analytics and ads stack". Grafana and Prometheus already run on the owner's monitoring server, and GlitchTip runs there too; addresses are in the private ops record [redacted M-141]. The owner asked for a review of that stack and a plan, with no changes to it.

- **Decision.** Matlao's `/api/metrics` reaches that stack through its push agent: one relay per Matlao environment, following its README section "Adding another app". Matlao's errors go to that shared GlitchTip as the projects `matlao-staging` and `matlao-production`. This supersedes M-126's own GlitchTip containers: `ops/compose.analytics.yml` now runs Umami only. Umami stays beside the app, because pages load it from Matlao's own address.
- **Waiting for the owner.** A Monitoring-Stack pull request for Matlao: relays, scrape file, targets, alert rules, the probe and a dashboard. Staging also needs its own agent.

## M-129 · 21 December 2026 · Ready for members and payments from any country by February 2027 (step 1: countries)

**Authority:** owner decision 21 December 2026 ("Second country: Be ready for Global users and payments by Feb 2027"). The plan and its options are agent proposals in the owner's [plan doc](https://claude.ai/artifact/WswXMp6A3kv1Hk4km5CFNm); the processor choice, dollar prices and which countries open are still the owner's.

- **Facts behind the plan (checked 21 December 2026).** Paystack Ghana businesses cannot take US dollars; only Nigerian and Kenyan Paystack businesses can. Paystack Ghana does take foreign Visa and Mastercard, charged and settled in GHS at 1.95%. Paddle (merchant of record, 5% + 50 cents) accepts sellers based in Ghana and handles the buyer country's sales tax; Lemon Squeezy is closing on 31 March 2027 and was ruled out. Whether Ghana zero-rates services sold abroad under Act 1151 is unclear: the owner's tax and legal review decides.
- **Proposed route (awaiting the owner).** Keep Paystack Ghana for everyone, show hand-set USD prices and charge their GHS equivalent; add Paddle for plans and Ads bought from outside Ghana once the owner opens an account. The shop stays Ghana delivery only for February.
- **Built in step 1 (agent choices).** Migration 0076 adds `accounts.country`, `country_source` (`network`, `member`, `staff`), `currency` (empty follows the country) and `time_zone`. `commercial_settings` key `countries` holds the currencies Matlao prices in (GHS always), the default currency, a rule for unknown countries and per-country rules (`default` follows the M-066 invite switch, `open`, `invite`, `closed`; optional currency). A new profile's country comes from Cloudflare's `CF-IPCountry` only when `AUTH_TRUST_CF_CONNECTING_IP=true`; an existing account without a country learns it once at sign-in; a member's own choice is never overwritten. A closed country takes no new profile, even with an invite code, and sends the person to `/join/?closed=1`. Existing members are never locked out.
- **Not yet:** prices in more currencies (step 2), Paystack charging USD prices (step 3), Paddle (step 4), tax per country, worldwide places and legal sections (step 5).

### M-129 addendum · 21 December 2026 · Plan prices in other currencies, charged in cedis (steps 2 and 3)

**Authority:** agent choices under M-129. The owner's default for open question 2 in the plan doc (hand-set dollar prices, not a straight conversion) is used until the owner answers.

- **Decision.** Invoices, wallets and providers stay in GHS: Paystack Ghana charges only cedis and accepts foreign cards. `commercial_settings.plans.localPrices` holds hand-set prices per other currency (proposed USD: Basic 4/11/38, Plus 7/19/67, Pro 12/32/115, Max 24/65/230, Ultra 48/130/460 monthly/quarterly/annual, owner to confirm). Admin › Countries sets a rate (cedis for one unit). A member sees a currency's book only when it has both a book and a rate; the GHS charged is the shown price times the rate, rounded to the pesewa, and proration runs on those GHS amounts. Migration 0079 records `shown_currency`, `shown_amount` and `fx_rate` on each such invoice. A member with no known country sees GHS, so existing members see no change. `GET /api/plans` uses the visitor's trusted network country.
- **Not changed.** Wallet top-ups, Promote and the shop stay in GHS. No automatic rate feed: an admin updates the rate.
- **Evidence.** `billing.test.ts` (a London member sees USD 4 and is charged GHS 62 at 15.5; the invoice keeps both; a Ghana member is unchanged), `countries.test.ts` (rates).

### M-129 addendum · 21 December 2026 · Towns worldwide in the place list (step 5, places)

**Authority:** agent choice under M-129. It extends the owner's place approach (M-092: host GeoNames and CountryStateCity, weekly refresh with staff review).

- **Decision.** Admin › Places gains "Also add towns of 1,000 people or more in every other country" (`worldwide`, off by default). When on, the weekly run also reads GeoNames `cities1000.zip` (about 150,000 places) for every country not imported in full; detailed countries keep both sources and every village. The run's scope is every country it found, so later runs match those towns instead of adding them again. Big cities stay broad, as before. Staff still review and activate every run.
- **Why.** Every post needs a town or neighbourhood (M-088), so members outside GH and NG could not post. Per-country GeoNames files for every country would be millions of rows; cities1000 gives each country its towns at a size staging and production can hold.
- **Evidence.** `places-import.test.ts` (a London neighbourhood is added and searchable, London stays broad, a Ghana row in the world file is left to the detailed import, a second run adds nothing).

## M-130 · 21 December 2026 · Who decides what Matlao sells: upstream says yes, Matlao can only hide

**Authority:** the owner's question of 21 December 2026 on where product visibility belongs, the agent's recommended split, and the ERPNext team's agreement passed on by the owner the same day ("go ahead with the hide switch on staging … make each hide show up in a list we can read"). The Medusa team's CM-025 (PR 18 in CETECH_Medusa) for the seller rule.

- **Rule.** Only the upstream systems make a product sellable on Matlao: the PIM decides per channel, the Commerce Bridge publishes, Medusa's Matlao sales channel holds it and enforces it at checkout. Matlao can only say no. Long-term and business exclusions belong upstream.
- **Matlao's switch (built).** Admins hide one product, or every product of one owner in one store, with a reason (migration 0077, `shop_hides`). A hide applies at once to listings, product pages, search, the bag and checkout; staff still see hidden products, marked. Hides are lifted, never deleted, and both steps are audited. Agent choices: admin only (as the rest of Admin › Shop); a hide must name something in the catalogue now; the catalogue reads the active hides on each request so nothing waits for a cache.
- **Readable list (built).** `GET /api/shop/hides` with a bearer token (`MATLAO_SHOP_HIDES_TOKEN`) returns the active hides with Medusa ids and no staff names, so the ERPNext team can move long-standing hides upstream. Off while the token is unset.
- **Seller rule (built).** Medusa CM-025: everything sold through Matlao must carry `cb` as the seller until the owner decides otherwise, because a product sent under another company would split an order into two Sales Orders. A sell-mode store therefore lists only products whose `metadata.company` equals its `seller`, and each cart line's metadata names the seller. Consequence: products the Bridge still sends under another company are not listed in Matlao until they come as `cb`.
- **Medusa's cart guard (CM-026, CETECH_Medusa PR 18).** Medusa now refuses to add a product that is not in the Matlao channel ("Not sold in this shop"). Matlao answers 409 "An item in your bag is no longer sold here. Nothing was charged…", puts the items back in the bag, cancels the unpaid order and drops that store's cached list. Medusa does not re-check at completion (the member may have paid), so a product removed upstream stays buyable for a few minutes after Pay; Matlao's hide covers that window.
- **Upstream gap (ERPNext team, not built here).** The PIM has no per-channel "allowed on Matlao" setting yet; the ERPNext team offered to build it.
- **Evidence.** `apps/api/test/shop-hides.test.ts`, `shop-stores.test.ts`. The admin section was typechecked but not seen in a browser.

## M-131 · 21 December 2026 · Business ladder: Free services, Promote credit, seat price, creators/businesses switch

**Authority:** the owner, 21 December 2026, in the thread "Rank Matlao's ways to make money", approving the recommendation ("ok, go ahead"): keep one six-plan ladder; Free allows up to 3 services; Pro, Max and Ultra include monthly Promote credit of GHS 30, 100 and 250; extra team seats about GHS 20 a month each, once seats are enforced; the plans page gets a "For creators / For businesses" switch. The owner was told the credit is a separate monthly pool, not wallet money.

- **Decision.** Free `activeServices` default 3 (admin-set). A Free owner's services are shown only up to that number, oldest active first, so a member who drops to Free keeps their first services visible and the rest wait. Monthly Promote credit per plan is admin-set under commercial_settings `business`; it is granted per calendar month (UTC, Ghana time) to accounts whose plan is paid (active or grace subscription on that plan), pays Promote only and only in full, cannot pay plans, is never cashed out and does not carry over. After an upgrade the month's credit rises; after a downgrade it is capped at the new plan's amount. Budget of a credit-paid campaign that staff decline, or that cannot continue, goes back to that month's credit, never to the wallet. The extra-seat price is shown on the plans page with "nothing is charged for seats yet".
- **Promote price (owner, 21 December 2026: "GHS 0.025 a view (GHS 25 per 1,000)", then "if not, do it").** Migration 0078 sets the stored `promotion` setting to `baseImpressionMicros` 25000 with `basePriceApproved` true, and the code default matches. Click (4b) and enquiry (6b) multiples are unchanged. Applies on staging at merge and on production at its next release.
- **Agent choices.** Plans given by staff without payment get no credit. The plans-page switch only filters rows of one ladder; the server returns every row.
- **Supersedes.** M-052's "services need Basic+" for Free (the "Basic or above" error in `content.policy.ts` is now unreachable).
- **Also recorded (owner, 21 December 2026, same thread; not built).** Bookings go with services, so creators who list services take bookings too. Matlao's new-client fee: each seller's first 50 new-client bookings are free, then 5 more free each month, then 10% of the first booking with a new client (minimum GHS 5, maximum GHS 30), from whenever bookings are ready. Each seller sets their own booking fee; it is non-refundable. A home-service booking fee must be higher than that seller's salon fee unless they offer no salon service. Agent reading, told to the owner and for the tax and legal review: the fee is kept when the client cancels late or does not show, and refunded when the seller cancels or does not show.
- **Evidence.** `promotions.test.ts` (plan credit), `billing.test.ts` (business settings), `content.persistence.test.ts` (3 Free services then refusal), `media.integration.test.ts` (fourth Free service hidden).
- **Status.** Built, in review.

## M-134 · 21 December 2026 · Quick questions across Matlao (light in-product surveys)

**Authority:** owner, 21 December 2026, 12:30 UTC (gather data through light, engaging in-product questions for buyers and members, to guide early decisions) and 14:35 UTC ("start working on everything now except the actual research and posting"). Placements and rules follow section 11 of the owner's [monetisation doc](https://claude.ai/artifact/EaUowEJd6W66QRnE42VPdP), "Surveys and questions across Matlao". Thresholds, wording and the starting bank are agent choices.

- **Decision.** One question bank (`survey_questions`, migration 0095), answers (`survey_answers`, 0096) and member settings (`accounts.survey_prompted_at`, `survey_opt_out`, `survey_sensitive_opt_in`, 0097, which also seeds 12 starting questions). One card component (`QuickQuestion.tsx`) on the Plans page, Promote, organisation settings (business), Rankings, a post page after its owner publishes it or after someone saves it, and the shop's orders once an order is dispatched or collected. The `data` (Data & Intelligence) and `after_booking` placements exist but their pages are not built, so their seeded questions start off.
- **Rules.** Tap answers, always a "Not now"; at most one question per person every 7 days (server for members, browser for visitors) and never twice in one visit; the card asks the API only when the browser has not already ruled a question out, and only once the page is idle, so first-screen reads are unchanged (M-111). Members see shares once 20 people answered (`/questions/` lists them); staff see counts at any size in Admin › Questions and switch questions on and off without code. Answers count only in totals; sensitive questions need the member's opt-in on `/questions/`; reports use groups of at least 50. Answers are kept 63 months like analytics events (M-125), are in the data download and are deleted with the account.
- **Why a separate table, not `analytics_events`.** One answer per person and question with a uniqueness rule, skips, and the member's plan, kind and country at the time do not fit the event row's 600-byte props; the visitor hash, retention and deletion rules are reused.
- **Not built.** Area breakdowns in shown results ("64% of Accra members"), the Data & Intelligence page and bookings. Answer volume will be small during the invite-only pilot.
- **Evidence.** `apps/api/test/surveys.test.ts` (weekly limit, skip, visitors, business audience, floor, switch off, locked answer keys, sensitive opt-in, prune), `apps/web/tests/quick-questions.test.ts`.

## M-132 · 21 December 2026 · Matlao Ads: sponsor spots, native ads and reach from real traffic

**Authority:** owner, 21 December 2026: "yes start building. also the feeds and other listing or directory pages should have native ads in them. ads that looks almost exactly like the organic items with just a simple label to tell them apart. also when targeting ads or anything, buyer should be given realistic numbers based on our site traffic not just account owners." Later the same day: "start working on everything now except the actual research and posting" (Rankings rules shown to readers). The launch price GHS 0.025 a view was confirmed by the owner under M-131. The spec is section 9 ("Flexible sponsorships") of the owner's monetisation plan. Everything below that the owner did not say is an agent choice.

- **Decision.** Promote grows into Matlao Ads on the same engine: prepaid from the wallet, signed view tokens, staff and the payer's own views never charged, unspent money credited back to the wallet (never cash). Every number lives in `commercial_settings` key `ads` and the `ad_spots` table, editable in Admin › Ads.
- **Sponsor spots (built).** Spots on the Rankings page, the Hair hub and eight style category pages (migration 0080, floor GHS 37.50 per 1,000 expected views). A buyer picks days (a range, weekdays, or single days, 1–366), and exclusive (200%), co-sponsor (60%, at most the spot's 1–3 sponsors) or share of voice (10–90% of views). Day rate = floor × season × sell-through (120% once a day is 67% booked) × mode, rounded up. Seasons: December 130%, January back-to-school 110%, Valentine 120%, Easter 120%, September 110%. Guaranteed runs that fall short of 90% of forecast views are extended for free up to twice; best-effort runs return what they did not spend.
- **Bidding (built, off per spot).** When an admin turns bidding on for a spot, best-effort bookings fill spare room by bid, each paying just above the next bid (second price), never below the floor. A weekly sealed-bid auction for exclusive days is not built.
- **Targeting (built).** Country and area, Women/Men tab (Rankings only), up to 8 style interests (from posts a viewer looked at in 30 days or saved in 90), times of day, and a weekly frequency cap. Promote campaigns gain the same interests, hours and cap, plus placements: search, feed and (own posts only) People.
- **Reach from real traffic (built).** `ad_traffic` counts views per day, hour, surface, scope, country, area, tab and viewer, signed-in and signed-out alike (a signed-out visitor is a salted hash of address and browser, never stored raw), kept 35 days. Quotes show measured visitors and views a day over the last 28 days, the signed-out share and the interest match; with no traffic yet they fall back to the spot's set figure and say so.
- **Native ads (built).** Sponsored posts sit inside the Feed (every 6 posts), Explore results (after the first result, then every 6) and People lists (2 slots, the payer's own profile), looking like the organic item with a "Sponsored" label. A paid item is never first, never shown with no organic results, and never repeated as an organic item on the same page.
- **Rankings stay unbought (built).** A sponsor band sits above a list, never in it. Every list carries "Rankings can't be bought. How Rankings work"; the Sponsored label opens a panel on who paid and the rules; paid search results never take first place; `/help/rankings/` explains the rules and is linked in the footer. Ranking edits are audited (M-103); a role split between ad staff and Rankings editors is not built.
- **Links stay inside Matlao for now.** A sponsor links to its own public post. Outside links, their price and approval wait for the owner's decision on the external-ads research (asked 21 December).
- **Price.** Migration 0078 (M-131) already stores the owner-approved GHS 0.025 a view, so sponsor checkout follows Promote's approval. 0080 only moves the base from the old 0.015 where 0078 has not run first, and never changes the approval.
- **Evidence.** `apps/api/test/ads.test.ts` (11 tests), updated `promotions.test.ts`; full API suite 424/424; web tests 237/237; web build passes. Not seen in a browser; staging request counts not measured.

## M-135 · 21 December 2026 · Data & Intelligence plans and the business pilot offer

**Authority:** owner decisions 21 December 2026: insights are paid, plus "a separate range of dedicated Data & Intelligence Plans" for marketers, researchers, sales teams, consultants and investors; self-serve first; "start working on everything now except the actual research and posting". The business pilot (one free month of Pro for the first 100 businesses) is from the business-ladder recommendation the owner approved the same day (M-131). Prices are the strategy doc's estimates, to test with the first buyers. The rest are agent choices.

- **Separate range, separate tables.** Migration 0098: `intel_subscriptions` (one per account: `reports`, `pro`, `enterprise`; `active`/`lapsed`) and `intel_invoices` (numbered `MDI-<year>-<000001>`, bill-to and seller block frozen on the invoice). It never touches `accounts.plan`, so an account can hold a member plan and an insight plan. Paystack data lives on the invoice (reference `mtl-intel-<id>`), so `paystack_transactions` and its purpose list are untouched; `BillingService.onPaystackReference` passes those webhooks on.
- **Prepaid, self-serve.** 1, 3 or 12 months (defaults GHS 1,500 / 4,500 / 15,000 Insight Reports; 5,000 / 15,000 / 50,000 Insight Pro; 15,000 / 45,000 / 150,000 Insight Enterprise, shown as "from"). Nothing renews by itself: reminders 7 and 1 days before, then lapsed. Renewal adds after the paid date; an upgrade starts now and carries the days left at the two plans' monthly price ratio; a downgrade waits until the plan ends. Payment only after Paystack verification (M-119 rules: amount, currency, key mode; mismatch → staff review).
- **Real money guard.** On the live server, checkout stays closed while Admin › Data & Intelligence "Test prices" is ticked (default on). The owner unticks it after confirming prices. Staging uses `simulate` (M-056) or Paystack test mode.
- **No tax yet.** Invoices say no VAT or levies are charged, until the Ghana tax and legal review decides.
- **Not built (owner excluded or later).** Report research and content, the reports library and dashboards, seats/users sign-in, custom Enterprise quotes. The page says reports and dashboards appear as they are published.
- **Business pilot.** Migration 0099 `business_pilot_claims`; settings key `pilot` (`enabled`, plan Pro, 1 month, cap 100, optional last day, who counts: business accounts and anyone who has listed a service, or business accounts only). A claim starts an ordinary monthly term with the free months covered, so after it the usual reminders, grace and move to Free apply. Once per account; not for accounts already on a paid term. The pilot-areas restriction is not enforced in code: the invite-only pilot already limits who joins.
- **Evidence.** `apps/api/test/intelligence.test.ts` (9 tests: settings and live guard, quotes, Paystack checkout → webhook → active once, mismatch to review, renewal/reminders/lapse, staging simulation, admin audit, pilot claim/cap/end date, pilot term lapses to Free).

## M-136 · 21 December 2026 · Product Experience and Quality Standard is permanent

**Owner instruction, 21 December 2026 (15:09 UTC):** "make this part of chameleon and implement it", with the full Matlao Product Experience and Quality Standard (ten sections) and three recommended practices: a Matlao Design System, a Matlao Experience Audit and a Matlao Quality Gate. "Treat this as Matlao's permanent product constitution, not simply a design brief."

- **Decision.** The standard is recorded in [docs/quality/README.md](../quality/README.md) as Matlao's addition to Chameleon. It sits above M-043 (v10 governs appearance, Chameleon governs behaviour) as the bar both must meet. It applies to everything that exists and everything added later; it is never optional, temporary or complete. Removing things counts as improvement; it does not mean endless polishing.
- **The three practices.** Design system: the existing [03-DESIGN-SYSTEM.md](../design/03-DESIGN-SYSTEM.md) and tokens stay the one source of truth (no second system). Experience audit: [EXPERIENCE-AUDIT.md](../quality/EXPERIENCE-AUDIT.md), the central register with an area scorecard and severities S1 to S4. Quality gate: [QUALITY-GATE.md](../quality/QUALITY-GATE.md), the pull request template section and CI.
- **Enforcement.** CI job "Quality gate" refuses a pull request that changes `apps/` unless every gate question is ticked or marked `N/A: <reason>` and evidence is given. `scripts/quality/check-experience.mjs` (in `verify.yml`) parses every `.tsx` and stylesheet for nine mechanical problems (image alt, button type, click without keyboard, native dialogs, field labels, positive tabindex, removed focus, raw colours, text under 12px) as a ratchet: no file may get worse; findings are accepted only with a written `experience-ok` reason. The ratchet was chosen over a zero-tolerance rule so that 500 legacy raw colours do not block all work, while new work starts clean.
- **First fixes.** EA-001 to EA-005: 27 buttons without a type (some inside forms, so they submitted by accident), invisible focus on three search fields, 23 text styles under the M-043 0.75rem floor, Promote's member-facing formula replaced with words, a camera input label.
- **Alternatives.** A separate design-system document (rejected: duplicates 03); a blocking lint for all legacy findings (rejected: blocks unrelated work); documentation only (rejected: the owner asked for it to be implemented and mandatory).
- **Limits.** The owner's Chameleon folder is on their PC and was not reachable; the adoption pack there is not yet updated. CI checks presence of answers, not their truth: reviewers do. The first whole-product journey pass is still to run.


### M-131 addendum · 21 December 2026 · The runtime role may run the service-visibility helpers

**Authority:** agent fix of a staging outage under M-131.

- **Problem.** `ops/migrate-and-grant.mjs` revokes EXECUTE on every function from the runtime role. Migration 0078 added `matlao_service_shown` and `matlao_free_service_slots`, which post, profile, offer and media queries call, so on staging every list with posts (Feed discover, Featured) answered 500 "permission denied for function matlao_service_shown". CI's smoke had no posts, so it did not see it.
- **Decision.** The grant step now grants EXECUTE on exactly those two read-only helpers to `matlao_runtime`; every other function stays revoked. `scripts/database-acceptance.mjs` calls both as the runtime role, so CI fails if a future grant change drops them.
- **Evidence.** Local PostgreSQL 16 with `ops/init-database.sh` roles: before the fix the runtime call failed with that error; after it, `database-acceptance.mjs` and `check-database-roles.mjs` pass.

## M-133 · 21 December 2026 · Bookings with a seller-set booking fee and Matlao's new-client fee

- **Owner rules (21 Dec 2026, project chat).** Any member who lists a service, creators included, can take bookings. Each seller sets their own booking fee, non-refundable, paid by the client at booking. If a seller offers both salon and home service, the home-service fee must be higher. Matlao's fee: each seller's first 50 new-client bookings are free, then 5 more free each month, then 10% of the first booking with a new client, minimum GHS 5, maximum GHS 30. Returning clients and clients from the seller's own link are never charged (strategy doc, owner decision 4). Everything is prepaid via Paystack and admin-editable.
- **Owner change (21 Dec 2026, 14:53, monetisation thread).** "After maximum 100 ghc, its become 5%", every number admin-editable. Built as the monetisation thread's reading (put to the owner to confirm): 10% of the first booking until Matlao's fee reaches GHS 100 (a GHS 1,000 booking), then 5% on the part above; minimum GHS 5; the GHS 30 cap is gone (`newClientMaximumMinor` 0 = no cap; an admin can set one). Settings `newClientTierThresholdMinor` (100000) and `newClientUpperRateBps` (500). Consequence: Matlao's fee is still taken from the booking fee and never exceeds it, so on large first bookings with a small booking fee the seller's share of that fee can be zero; open question for the owner.
- **Decision (agent's reading, told to the owner; tax/legal review covers it).** The fee is refunded in full only when the seller declines, cancels, does not confirm in time or does not show (a client's no-show report goes to staff). A client cancel or no-show keeps the fee.
- **How money moves.** Each seller adds a payout account once (Paystack subaccount on a Ghana bank or Mobile Money, `percentage_charge` 0; only the last four digits are kept). A booking is one Paystack transaction to that subaccount with Matlao's fee as the flat `transaction_charge`, so Matlao never holds seller money (BoG notice, M-115). Paystack's own charge is paid by the seller's subaccount by default (`paystackFeeBearer`, admin-set). A booking counts as paid only after `GET /transaction/verify` matches amount, currency and subaccount; on staging a labelled simulated payment (M-056).
- **Engineering choices.** Matlao's fee is worked out from the service's listed price only, never from the booking fee (owner, 21 Dec 2026: "a free service cannot be booked"); a service needs a price above zero before it can take bookings. Matlao's share is taken from the prepaid booking fee (the only money that passes through Matlao), so it is never more than the booking fee paid. "New client" = no earlier paid, unrefunded booking with that seller. Allowances count bookings still being paid (30 minutes) so two clients cannot take the same free slot; a refunded booking gives its slot back. Months are calendar months in UTC (Accra time). Unpaid bookings lapse after 30 minutes (Paystack is checked first); a seller who does not confirm within 24 hours, or before the time, is treated as declining and the client is refunded. Refunds go through Paystack `POST /refund`; failures go to Admin › Bookings.
- **Built.** Migration `0090_bookings.sql` (`booking_payouts`, `offering_booking_fees`, `bookings`); `apps/api/src/bookings/`; the shared Paystack webhook hands non-plan references to bookings (`BillingService.onPaystackReference`); worker `BookingService.tick()`. Web: Book on service cards (one batched read per list), `/book/`, `/bookings/` (my bookings, clients' bookings, take bookings: payout, fees, own link, allowance left), Admin › Bookings. Settings key `bookings`.
- **Open.** Paystack refunds on split transactions: whether the seller's share is pulled back or Matlao's balance pays it is unconfirmed; ask Paystack before live. Mobile Money settlement for subaccounts in Ghana is unconfirmed (M-115). Production and live keys need the owner.
- **Evidence.** API `bookings.test.ts` (8 tests: fee rules, home > salon, set-up, staging flow, allowances incl. new month, refunds and no-show decisions, worker, Paystack split/verify/webhook/mismatch/refund with a fake Paystack); API 416/416, web 239/239.
- **Booking fee must cover Matlao's fee (21 Dec 2026, engineering default pending the owner's card).** The owner asked how Matlao collects its 10% when the service price itself is paid to the seller outside Matlao. Answer built: a seller cannot set a booking fee below Matlao's new-client fee for that service's price (with the GHS 5 minimum), so the full fee is always taken from the booking payment by the Paystack split; no seller debt or wallet billing. Admin switch `feeMustCoverMatlaoFee` (default on). Alternatives offered to the owner: bill the gap to the seller's prepaid wallet, or take the full service price through Matlao. If a seller later raises the price above what the fee covers, the fee-paid cap still applies until they update the fee.

### M-133 addendum · 21 December 2026 · Booking fee as a share of the price, and what sellers owe Matlao

- **Owner decision (21 Dec 2026, in the bookings thread).** The booking fee is not the service fee. It is set when the service is created, as a percentage of the service price, and clients see both the percentage and the amount before they book. A free service cannot be booked and a service cannot be listed without a price. Matlao's 10% is always worked out from the service price, never from the booking fee, and is recorded as owed by the seller when a booking is made. When the booking is paid, Matlao takes what it is owed from the booking fee; if the booking fee is smaller, the balance stays on the seller's record as owed to Matlao.
- **Supersedes** the earlier engineering default that a booking fee must cover Matlao's fee (`feeMustCoverMatlaoFee`, never merged as a rule the owner chose) and fixed-amount booking fees.
- **Engineering choices.** Percentages in basis points per service (`offering_booking_fees.salon_fee_bps`/`home_fee_bps`, migration `0091_booking_deposits.sql`); amount = percentage of price, at least GHS 5, never more than the price; admin range 5%–100% to start. Home must still be the higher share. The booking fee comes off the price at the appointment (owner's words: it "can be considered part of" the service fee). Ledger `booking_seller_ledger` (shortfall, recovered, reversals, paid, staff adjusted; one entry per kind per booking). Recovery is automatic: later booking splits take earlier debt (returning-client bookings carry no Matlao fee, so they pay it off); debt already held by an unpaid booking is not taken twice. When the seller bears Paystack's charge, 3% of the booking fee is left to the seller so Paystack can take its charge (admin `paystackChargeRoomBps`). A refunded booking reverses its shortfall and gives back debt it paid off. The seller can pay off by Paystack (`booking_debt_payments`, reference `mtl-bdebt-…`, no split). New bookings pause when a seller owes more than GHS 200 or has owed for over 30 days (admin `debtPauseMinor`, `debtPauseDays`), as Fresha pauses partners who fall behind. Staff can adjust a balance with a reason. Services now need a price (`content.policy.ts`); existing priceless services keep working for enquiries but must add a price when next edited.
- **Open (owner cards).** Who funds a seller-fault refund: Matlao today; recommended recovering the seller's share through the same ledger.
- **Evidence.** API 454/454 (`bookings.test.ts` 10 tests: split, owed summary, percentages, shortfall and recovery, refund reversals, pause, pay-off by Paystack webhook, staff adjust), web 244/244, typechecks, `next build`, `check-experience` pass. Not verified on staging.

### M-137 · Contact Matlao: an in-app form first, email kept (21 December 2026)

- **Question.** The owner asked (21 Dec, thread "Make Matlao's quality standard permanent"): "must it be an email? … what does google, facebook, instagram, jiji, etc and the rest do?"
- **Finding.** Google, Facebook and Instagram lead with a help centre, in-app reporting and forms; Meta offers live chat only to Meta Verified subscribers. Jiji leads with in-app chat, keeps support@ for non-urgent issues and calls back Premium sellers. Ghana's Electronic Transactions Act 2008 (Act 772) s.47 still expects a supplier to publish an email, telephone and physical address, and the Data Protection Act 2012 (Act 843) needs a contact for data requests.
- **Decision (engineering default, built while the owner's card is open).** Help leads with an in-app Contact Matlao form; every message gets a reference; members are answered in Matlao, visitors by email; staff answer from Admin > Contact. support@matlao.com and privacy@matlao.com stay published as the legal addresses (to be confirmed by the owner). A WhatsApp Business number is optional and waits for the owner.
- **Built.** Migration 0100 (`contact_messages`), `apps/api/src/contact/`, `/help/contact/`, `/admin/contact/`; messages kept 24 months after handling and deleted with the account.
- **Open.** Owner confirms the addresses, business name, address and phone; Matlao sending visitor answers by email waits for outgoing email (M-120).

- **M-137 follow-up (21 Dec 2026, owner).** "we can not always answer in 24 hours … we answer when we can as soon as possible": no answer-time promise on Contact Matlao. Help must push the form and discourage email (WhatsApp second, email last). Staff see more about a signed-in member (profile, plan, account details). "the higher the plans the faster the response should be": Admin › Contact sorts by plan (highest first, visitors last) by default, or by date, filters waiting/answered/closed/all and first message/returning; every sort is oldest first within its group.

- **M-136 and the Chameleon Master Knowledge Base (21 Dec 2026).** The owner asked Claude to read the owner's private Chameleon folder [redacted M-141]. Engineering decision: Matlao keeps one standard. The quality gate is Matlao's copy of Chameleon; each question names the Chameleon requirements it covers, and Chameleon's hard stops are S1. The kit's actions ACT-01 to ACT-13 are treated as proposals (the kit says so); Matlao's own (ACT-02, ACT-09) and findings M03 to M06 are audit entries EA-043 to EA-047. The kit holds private conversations, so it is referenced by name, never committed. A visitor's action through sign-in is confirmed, never replayed silently (Chameleon M04: "Avoid silent replay").

- **Plans visibility (owner, 21 Dec 2026).** "visitors are not supposed to see plan prices before joining. they can join for free. also only paying users on paid plans membership should be able to see the free plan in the upgrade page so that they can downgrade to free if they want. free users should only see plans that they can upgrade to." `/plans/` stays sign-in only; Membership hides Free from Free members in both the plan choices and the comparison table. EA-036 closed as by design.

- **One People page (owner, 21 Dec 2026, M-136 EA-017).** On the decision card the owner chose "One page called People" (18:53 UTC), then asked (18:54) not to redirect the old addresses because Matlao has not launched ("free them up"), and (18:56) to merge everything from the three pages into one. `/people/` replaces `/community/` (Community), `/makers/` (People to follow) and `/discover-people/` (Find your people); the three addresses and `/community/editorial/` (an alias of `/curated-accounts/`) are removed. M-093's "Community stays in Explore's links and the account menu" now reads People. `GET /api/people` gains `kind`, `style` and `area` filters; sponsored people (M-132) show only on the unfiltered list. Collections stays its own page.

## M-142 · 21 December 2026 · Nothing switched off on staging: Paystack wallet top-ups, quick questions on Data & Intelligence and bookings

**Authority:** owner, 21 December 2026, 19:25 UTC ("nothing should be switched off. Everything that is already switched off should be turned on now. do everything that do not need me"), read as staging; the owner approves every production release (M-139).

- **Finding.** On staging (Paystack test mode) wallet top-ups said "The payment service is not connected yet" because they only accepted WooCommerce or simulation, so Promote and Matlao Ads, which are paid from the wallet, could not be bought. Three seeded quick questions were off because their placements (`data`, `after_booking`) were on no page.
- **Decision.** Wallet top-ups use Paystack's hosted page when `MATLAO_BILLING_PROVIDER=paystack`; the reference is `mtl-wallet-<top-up id>` (no migration); credit only after `GET /transaction/verify` shows success with the same amount, currency and mode, once; failed payments close the top-up; unpaid ones close after a day; mismatches and late payments go to staff review. Promote and Ads are paid from the wallet with Paystack; Promote's direct card checkout stays WooCommerce-only (engineering choice: refunds of declined campaigns already go back to the wallet, so one Paystack path is enough). `/intelligence/` shows the `data` question; Bookings › My bookings shows the `after_booking` question once a booking is confirmed or completed.
- **Not changed.** Production keys, live mode and Paystack's public key; the shop (Medusa's Paystack, M-117); pickup wording (EA-046: no "Ready for pickup" before the shop confirms the item is set aside).
- **Evidence.** API `wallet-paystack.test.ts` (10 tests: hosted page, browser return before payment, verified credit once, repeated and forged webhooks, mismatch, live payment on a test server, failure, Paystack down, worker read-back and day-old close, no email, WooCommerce provider); wallet, Promote, Ads and surveys tests pass; web typecheck and tests pass; `check-experience` pass.

## M-138 · 21 December 2026 · Agent pull requests merge on their own, except owner paths

**Owner decision, 21 December 2026 (19:23 UTC, takeover review):** "agent PRs merge on their own after green checks and a second AI review, except changes to migrations, money, auth, workflows and deploy, which wait for me."

- **Decision.** Every agent pull request auto-merges (squash) once the required checks pass and an independent AI reviewer, which did not write the change, adds `ai-review-passed` to its final revision. A pull request touching an owner path in `.github/CODEOWNERS` (migrations and grants, money modules, sign-in and staff rights, CI and review rules, deployment, servers and backups) also needs `owner-approved`, added only after the owner approves in the owner's own words. Each approval is tied to one exact revision: a trusted comment `Approved-SHA: <sha>` (owner) or `Reviewed-SHA: <sha>` (AI reviewer) next to the label, so a new commit needs a new approval. The agent that opens the pull request turns on auto-merge itself. Dependency bots: 3-day cooldown, patch and minor auto-merge, exempt from the gate questions, handoff entry and AI review, but not from owner paths. Reference: [docs/DELIVERY.md](../DELIVERY.md).
- **Supersedes in part** the 14 December standing go-ahead for routine merges: routine merges still need no owner message, but now need the second review; owner paths now always wait.
- **Why.** The owner wants only important things to reach her. The takeover review found about 200 pull requests merged in two weeks with no branch protection, no browser tests and gates that could be passed without proof (DORA 2025: AI raises throughput and instability together; risk-tiered auto-merge as at Vercel and Red Hat's "earned autonomy").
- **Alternatives.** Owner approves every merge (rejected by the owner); full auto-merge with no owner paths (rejected: money, data and deployment mistakes are the costly ones).
- **Kill switch.** Pause auto-merge if three merged changes are reverted, or staging rolls back twice, within 7 days.
- **Open.** GitHub settings (ruleset, auto-merge, secret scanning) are applied by `scripts/github/apply-repo-settings.sh --apply` with admin rights; this project's connection cannot write repository settings.

## M-139 · 21 December 2026 · Every production release is approved by the owner

**Owner decision, 21 December 2026 (19:23 UTC):** "every production release is approved by me, as today."

- **Decision.** Staging keeps releasing the newest green `main` automatically. Production moves only on the owner's typed approval of a named commit, with `scripts/deploy-production.sh` (M-121). The recommended daily automatic release of low-risk builds was declined; it can be revisited once browser journey tests and automatic rollback exist.

## M-140 · 21 December 2026 · Chameleon's experience standard is adopted across every app at once

**Owner decision, 21 December 2026 (19:23 UTC):** adopt the Chameleon Experience Standard Proposal "portfolio-wide at once and along the way, all the other apps should learn from each others' results."

- **Decision.** The three practices (one maintained reference, one experience audit, one completion review), the hand-off check, the review questions Q01–Q10 and the evidence words Verified, Failed, Unknown and Not applicable apply to every Chameleon product now, not after a Matlao pilot. Matlao's gate uses the Q01–Q10 IDs and maps all 20 pillars and 34 requirements (the earlier table missed P04, CA-08, CE-06, CE-08 and CE-10). The shared method and the cross-app learning record are in [docs/quality/CHAMELEON-PORTFOLIO.md](../quality/CHAMELEON-PORTFOLIO.md) and [docs/quality/CROSS-APP-LEARNING.md](../quality/CROSS-APP-LEARNING.md); Matlao is the worked example.
- **Scope.** Each other app adopts it in its own repository and project; this repository holds only Matlao's adoption and the shared lessons. The Constitution stays unchanged.
- **Alternative.** Matlao first, others later (recommended, declined by the owner).

## M-141 · 21 December 2026 · The repository stays public and is made safe to be public

**Owner decision, 21 December 2026 (19:23 UTC):** "keep public and clean up. make it safe to be public."

- **Decision.** The repository stays public (free secret scanning, push protection and CodeQL). The current tree carries no personal names, local machine paths, private conversation links, root SSH examples, internal monitoring hosts or other infrastructure details useful to an attacker; the real values live in the owner's private operations record. `docs/SECURITY.md` explains reporting and what must never be committed. Lines of this log that held such details are marked `[redacted M-141]`, which the history check allows.
- **Not done.** Git history still holds the removed text; rewriting it is destructive and was not done. Rotating or moving the exposed infrastructure details is for the owner to decide.

## M-143 · 22 December 2026 · The connected shop keeps its promises after payment

**Owner decision, 22 December 2026 (05:13 UTC, decision card):** "Start with the shop gaps": build the fixes on staging in small steps; each money change still waits for the owner's yes before it merges.

- **Decision.** Migration 0102. (1) A Medusa delivery needs a listed area, a Ghana phone number and an address. (2) Areas are an admin setting; the default is the owner's pilot areas of 18 December (Madina, Adenta, Haatso, Legon, Spintex, Tema, East Legon, Labone, Cantonments). An empty list means pickup only, never everywhere. (3) A closed order is asked about for 14 days; a late payment goes to staff, not straight to dispatch, because the member may have ordered again. (4) Refunds, cancellation, packing and dispatch are read back from Medusa. (5) Matlao's sale commission is returned in proportion to the goods refunded. (6) "Ready to collect" is a separate, confirmed step.
- **Assumptions to confirm.** That the pilot areas are also the delivery areas. That the shop marks a pickup order fulfilled in Medusa only when it is packed and set aside.
- **Alternatives.** Continue late payments automatically (rejected for now: risk of a double order). A Medusa webhook to Matlao instead of reading back (later: needs a change in CETECH_Medusa). Asking pickup members for a phone number (not needed: they are told in the app).
- **Not changed.** WooCommerce checkout, prices, and who can refund (staff, in Medusa).

## M-144 · 22 December 2026 · The shop gets its own bag and orders pages, and helps people choose

**Owner request, 22 December 2026 (05:27 UTC):** research how others do it, then improve the shop's design, customer journey and layout on every page and screen size without losing what is Matlao's own; build and merge what does not need the owner.

- **Decision.** (1) Four pages: shelf `/shop/`, product, bag with checkout `/shop/bag/`, orders `/shop/orders/`, joined by one shop bar. (2) Visitors can fill a bag; it stays on their device and joins the account bag once, at sign-in. Checkout still needs an account. (3) Price and option filters run in the browser on the list already loaded, match one buyable variation, and never offer a sold-out choice. (4) Delivery and payment wording follows how each shop charges. (5) Hair help that is Matlao's own: a length guide in inches, and members' looks under a product, labelled as ideas that may not use the product. (6) "Recently viewed" stays on the device and can be cleared. (7) Orders show only steps the shop has confirmed.
- **Why.** Baymard's research puts most abandoned baskets down to extra costs, slow delivery, lack of trust and forced accounts; most shops hide the total and returns near the buy button. In Ghana fear of fraud is the main reason people hesitate online. Specialist hair shops lead with length and shade help.
- **Alternatives.** A slide-in bag (rejected: one more layer on small phones, and checkout needs room). Buying without an account (not done: orders, refunds and notices rest on the account; an owner decision). Filters on the server (later, with paging, when the catalogue is large).
- **Not decided.** The shop's returns policy; nothing about returns is promised. Reviews and comparing products are not built.

## M-145 · 22 December 2026 · Shop: everything switched off reviewed; FLAIROC's live catalogue as a redirect store

**Authority:** owner, 22 December 2026, 05:27 UTC (shop mandate, section 7: find every switched-off, hidden or unfinished shop feature; complete, test and turn on what is safe; name what is blocked). Page design is M-144 (another thread); checkout, delivery areas, refunds and Medusa order status are another thread's.

- **Finding (staging, 22 Dec).** Every Admin › Shop switch is on (official shop, pickup, external products, feed group every 12 posts); payments run in Paystack test mode through CETECH's Medusa; the partner hides token is set (M-142). The catalogue is 3 CETECH sample products without photos plus 2 hand-entered FLAIROC wigs. FLAIROC's own shop at flairoc.com/intl is WooCommerce with a public Store API (Wigs 10, Hair Accessories 10, plus clothing, sewing machines and more), so the "FLAIROC feed" that M-073 waited for already exists in another form.
- **Decision.** A WooCommerce redirect store may carry `categories` in `MATLAO_SHOP_STORES`; only products in one of them are listed. FLAIROC is connected on staging as a redirect store limited to Wigs and Hair Accessories: Matlao shows the product and sends the member to FLAIROC's page, counted as before. Nothing enters the bag and no money passes through Matlao.
- **Blocked, with what each needs.** Production shop (owner: live Paystack key, CETECH limits STORE_CORS to matlao.com); real hair products with photos in CETECH_Medusa (Medusa and ERPNext teams); tax lines VAT/NHIL/GETFund (M-123: Medusa must send tax_lines); selling, not only redirecting, through a second WooCommerce store (owner chose one Medusa for checkout, 21 Dec); a commission from FLAIROC (needs an agreement); shop countries beyond Ghana (owner's business decision).
- **Saved products (agreed with the M-144 design thread).** Migration `0106_shop_saves.sql`: a member saves up to 200 products (`/api/shop/saves`). Back-in-stock and price-drop notices are opt-in per product (off by default), sent by the worker as in-app shop notifications at most once a day per saved product, only on a real change since the member last saw the product, and never while the shop cannot be read. Hidden products (M-130) leave the list; sold-out ones stay. Saves are in the account export and removed on deletion. The design thread places the buttons and the saved list.
- **Evidence.** `apps/api/test/shop-stores.test.ts` (category allow-list, bad lists refused, unlimited when unset); `apps/api/test/shop-saves.test.ts` (save/list/remove, refusals, opt-in notices, one a day, nothing while unreachable, the 200 limit).

### M-144 addendum · 22 December 2026 · Pages for saved products, and prices in other currencies

**Authority:** as M-144 (owner's shop mandate); the saves API is M-145.

- **Decision.** The bookmark that saves posts also saves products, and the shop bar gains Saved (`/shop/saved/`); "Your orders" becomes "Orders" there so four links fit 320 px. A visitor who saves is asked once after sign-in, like other visitor actions (EA-043). A sold-out product offers "Tell me when it’s back", which saves it with that one notice on. Price bands stay in cedis: a product priced in another currency is left out of them and the page says so; nothing is converted, because Matlao has no agreed exchange rate.
- **One viewer's things stay theirs.** The shelf, product, bag, orders and saved pages start afresh when a different account is confirmed on an open page (`useViewerKey`). Bag, checkout address and phone, Undo and messages go with the person they belong to; a renewal, a failed check or a session that ran out keeps the message and a half-typed form for the same person. Found in the independent reviews of PR 251.

### M-145 addendum · 22 December 2026 · FLAIROC on staging: prices in their own currency, photos and clean names

**Authority:** as M-145 (owner's shop mandate, section 7); the owner approved PR 246 on 22 December 2026, 14:01 UTC.

Ten FLAIROC wigs were listed, but priced in USD and shown as "GHS", with no photos (the web's `img-src` blocked flairoc.com) and one name showing `&#8211;`. Fixed: the web shows each product's own currency (`money(total, currency)`), `img-src` allows `https://flairoc.com`, and WooCommerce names are decoded once more (`decodeEntities` in `stores.ts`). No exchange rate is invented: USD products stay in USD. Still open: `GET /api/shop` sorts by the bare number across currencies, and the design thread fixes the price filter, link preview and recently viewed. Two hand-entered FLAIROC wigs now appear twice; the owner may switch them off in Admin › Shop.

## M-146 · 22 December 2026 · Finish what was started: styles, handles, notices and limits

**Authority:** the owner asked on 22 December 2026 for every Matlao feature to be listed as completed or not, and for the unfinished ones to be completed. Choices below are engineering choices and can be changed.

- **Style filters filter.** Posts have carried the creator's style category since M-105, but Feed and Explore treated it as unknown: the feed returned nothing for a style and Explore returned everything. Both now filter by it. The chips show only for Hair, because the eight styles are hair styles.
- **No style is guessed.** A post without a style is left out of a filtered view. The creator can set or change the style on the post page, also for older posts. Matlao does not infer it from the photo or caption.
- **@handle search.** `@ama` finds people by handle only. A hidden profile is not found by its handle.
- **Supersedes** the statements in the API contract that posts are not classified by style.

### M-146 addendum · 22 December 2026 · Notices that open their page, prices by currency, saves when a store is down

- **A notice links to what it is about**, in Activity and in pushes. The page is worked out from the notice's own event key (`apps/api/src/push/notification-link.ts`), so older notices get a link too and nothing new is stored. Reports and account safety notices without a page of their own have none.
- **An enquiry notice opens the conversation**, not the post it began on.
- **Price sorting keeps currencies apart:** cedis first, then other currencies by code, each sorted on its own. Matlao does not convert for sorting, because the seller charges in the listed currency.
- **A saved product whose store does not answer stays saved** and is reported in `unreachableIds`. Withdrawn products and products staff hid still leave the list (M-130, M-145); while a store is down, a product hidden through its owner cannot be told apart and waits with the rest.
- **Both sides of a checked no-show report are told.** The seller's notice shared the client's key and was dropped; it now has its own.
- **Migration 0108** adds an index for the style filter. It changes no data; dropping the index undoes it.

### M-146 addendum · 22 December 2026 · Monthly articles and narration minutes are enforced

**Authority:** the owner approved the quotas on 12 December 2026 (M-050, M-052). Until now Membership showed these two and nothing applied them.

- **Narration minutes:** a post whose recording is longer than the minutes left is refused before it is sent, and Studio says so while the recording is being chosen. Nothing already posted changes.
- **AI articles:** past the month's number a post still goes live, without an article, and the member is told. It does not go to staff to write, which would move the cost to them. Articles staff ask for are neither limited nor counted; when staff write one by hand the member is told. Counting starts with this release. Curated accounts have no monthly limit.
- **Shown:** Membership shows this month's use. Studio mentions narration only when a quarter or less is left.
- **Months** are calendar months in UTC, as for post videos. The numbers stay in Admin › Plans.
- **Not enforced yet:** organisation seats, because membership of an organisation is managed in AccessLobby.

## M-148 · 22 December 2026 · Promoting a post is three short steps, and everything else has its own page

**Authority:** the owner asked on 22 December 2026 for the whole Promote journey to be rethought, so that promoting feels as simple as creating a social media post and a 16-year-old who never used Matlao could follow it. Choices below are engineering choices and can be changed.

- **Start from the post.** `/promote/` asks one question, "Which post?", and shows the member's own posts as pictures. Instagram, Facebook, TikTok and X all start from the post and then ask for audience, budget and payment; none shows every price or setting first.
- **Three steps, one question each:** who should see it, how much, check and pay. Each has its own address, so Back works. Sensible choices are already made: the whole country, the smallest budget, Explore results and the Feed.
- **No setting was removed.** Country, interests, time of day, placements, how often one person sees it and enquiry counting are under "More options" with the same defaults as before. Promoting several posts, sponsoring a page, results and prices each have a page. Old `#several` and `#sponsor` links still arrive.
- **What the budget buys is a range**, from every view becoming the dearest result to none doing so. The number Matlao's own visits point to is shown beside it when it is lower (M-132), and the page says before payment when a budget will probably need longer than one run.
- **Every unusual choice is repeated before paying**, including the service whose enquiries count, because it raises the most a view can cost.
- **Not enough in the wallet** no longer means starting again: the pay step adds exactly what is missing, and the wallet page leads back once the money is there. While a top-up is waiting, no second one is offered. The choices wait on the device for a day, for that account only, and are cleared at sign-out. Every retry reuses the same unpaid promotion, and an unanswered payment is read back before anything is said about it.
- **Unchanged:** prices, limits, prepaid only, staff review, wallet credit after a decline, no cash refunds (M-058, M-099, M-100, M-108, M-131, M-132, M-142). The server still decides every amount. The API's rules and endpoints did not change; promotion notices now open Your promotions and sponsorship notices open the sponsor page.
- **"16-year-old" is a test of clarity, not an audience.** Matlao's Terms still require members to be 18 or older.
- **The install offer keeps quiet on Promote**, as in Studio, because it covered the choices and the pay button.

### M-146 addendum · 22 December 2026 · Another look for the creator, emailed answers, and a site map

- **A member can ask once for another look** at a decision on their own content, within 7 days, as the community rules already say and as M-083 does for reports. Staff see who decided first and are asked to leave their own decisions to a colleague; it is not enforced, because the team is small. Requests about a staff member's own content, or an account they belong to (an organisation they have opened in Matlao, or a managed account they have used), are different: another staff member must decide them.
- **A changed decision puts the content back** to what it was just before that decision, never further: a post hidden first and removed later returns to hidden. Removal used to be final. Services do not return to the post by themselves, because their owners may have moved on.
- **Nothing of a deleted account comes back**, and its open requests are closed. A post is not put back when its files or collection were deleted since; the member is told and can post again.
- **The member is not told which staff member decided.**
- **Matlao emails staff's answers to visitors** (M-137 left this for later). The worker sends them because only it holds the mail settings. Saving the same words again sends nothing; only a worker that stops between sending and noting it can repeat one. Where mail is not set up, staff write by hand as before.
- **The site map stays closed with indexing** (launch checklist 4.8). One build setting, `MATLAO_INDEXING_ENABLED`, opens posts, profiles, products, public pages and the site map together. The repository variable of that name reaches only the published (production) image; staging builds its own without it. Turning it on is the owner's launch decision. Legal pages stay out until a lawyer approves them. This supersedes the note that posts stay non-indexable even when indexing is on.
- **Migration 0109** adds the table `moderation_reviews`, an index, and four empty columns on `contact_messages`, and lists posts removed from the review queue earlier with the other decisions, from the audit history. Undo: drop them; the listed rows are true history and can stay.

### M-146 addendum · 22 December 2026 · Shop product reviews, and comparing products

- **Only someone who received a product from a Matlao shop order can review it**, once, and may change it later. The original shop has no delivery signal, so its orders count once dispatched; a connected store's once its records say the delivery arrived; a pickup once collected. A refund after arrival does not take the right away: a faulty product is worth a review.
- **A review belongs to the product, not to one option** (a length or colour), and stays when the product is no longer sold.
- **Products bought on a store's own site have no reviews here**, because Matlao cannot know who bought them. Matlao shows no ratings brought from elsewhere.
- **Reviews are moderated like the rest** (kind `product_review`), and their writer can ask for another look. Sellers cannot reply yet: the shop's products have no seller account in Matlao.
- **Comparing** takes up to four products, chosen on the product page and kept on the device only; signing out clears them.
- **The data export now holds the reviews a member wrote**, of shop products and of members' offers, which it had left out.
- **A member can delete their own review**, unless staff are looking at it or moderated it. Then it stays on record.
- **A deactivated account's reviews are hidden and not counted** until it is back, for shop products and for members' offers. Deleting an account deletes the reviews it wrote, like its comments; the privacy notice draft and the account page say so.
- **The day a pickup was collected is now written in `delivered_at`**, and a refund that finds the goods delivered writes it too. A refund replaces the stage, so without it a refunded buyer lost the right to review.
- **Known limit:** reviews are kept by product id. If a store gives a product a new id, its reviews stay with the old one and earlier buyers cannot review the new one. A Medusa product changes id here when its first extra option is added.
- **Migration 0110** adds the table `shop_product_reviews` and one more kind to the moderation history.

### M-146 addendum · 22 December 2026 · @mentions in comments

- **A comment can name up to five people with @handle.** The name links to their profile and sends them one notice, under the "Comments" switch. Someone who already hears of the comment, as a reply or as the post's owner, gets no second notice.
- **Nobody is mentioned across a block** (with the writer or the post's owner), on a post they cannot open, or when their profile is closed or hidden. Their @name stays plain text, and the writer is not told why.
- **The person is stored, not only the name** (migration 0111, `comment_mentions`), so a link still leads to them after a new handle, and never to the next holder. Deleting an account removes the mentions of it.
- **While typing**, the post page's comment box suggests people after two letters. The feed's short reply box links mentions too, without suggestions.
- **Agent choices, open to change:** five people a comment, comments only. Captions, articles and enquiries do not mention people yet, and older comments are not searched for names.

### M-146 addendum · 22 December 2026 · The styles a member likes

- **Matlao asks once, at the top of For you: "Which styles do you like?"** It follows M-017 (interests are an optional step). A member picks any of the eight styles or chooses "Not now", and can change it in Settings. Members who joined earlier are asked too.
- **For you uses v10's weights:** a post in a style they like counts 3, one by someone they follow 2, then the newest. Following, Surprise me, Explore and signed-out visitors are unchanged. Posts without a style get no weight.
- **Only the member sees their choice.** It is in their data export, removed with the account, and named in the privacy notice draft. It is not used for ads.
- **Migration 0112** adds `accounts.interests`: null until asked, an empty list once skipped. The feed's own answer says whether to ask, so the feed makes no extra request.

### M-148 addendum · 22 December 2026 · "Let others promote my posts" is on by default

**Authority:** the owner, 22 December 2026, about this switch: "this should be one by default", read as "on". Supersedes M-091 (off by default, owner, 13 December).

- New accounts start with it on (migration `0116_promotion_default_on.sql`).
- Existing accounts turn on too, as M-091 did in the other direction, except where the member's last recorded choice was off, or the account is deactivated, being deleted or deleted.
- Unchanged: only public, published posts, never products or services; the creator is always credited; blocks and moderation still apply; turning it off stops other people's promotions of those posts.
- Account and settings now says that others can promote your public posts and where to turn it off. An account deactivated and restored after this release stays off until its owner turns it on.

### M-146 addendum · 22 December 2026 · Where you're signed in

- **Settings lists the devices signed in to a member's Matlao account** and signs out one, or everywhere else. The current device keeps its own sign-out.
- **Only a short device name is stored** (migration 0113), such as "Chrome on Android", built from fixed words. The browser's full text and network address are not kept with the sign-in, and no place is shown.
- **After that, any browser that is not still signed in must enter the password again**, however much later. Otherwise AccessLobby's remembered sign-in would reopen the account by itself. The moment is kept with the person, not the device. Matlao cannot end AccessLobby's own sign-in on another device, so the page tells the member to change that password when a device is lost.
- **"Sign out everywhere else" also turns off notifications on the other devices.** Matlao does not know which notification address belongs to which sign-in, so signing out one device leaves notifications alone and the page says so. The button also stays when no other device is listed, because a lost phone's sign-in may already have run out. Notifications turned on before this change while acting for an organisation or a curated account are not covered, because nobody recorded who turned them on.

### M-146 addendum · 22 December 2026 · Finance, campaigns and shop staff

- **Three narrower staff roles** (migration 0114), so handling money, campaigns or orders no longer needs a full admin. **Finance** reads revenue, wallet balances, bookings and promotions, retries refunds, records refunds made by hand and settles campaigns. **Campaigns** reviews promotions and sponsorships. **Shop** moves orders on, gives delivery quotes and hides products.
- **Only admins** change prices, switches, settings, wallet or seller balances, store fees and plans, or mark a real shop order as refunded by hand. Moderators and account managers keep what they had.
- **One table decides** (`apps/api/src/auth/staff-duties.ts`): the server checks it on every request and tells the pages, so staff see only what will work.
- **Nobody was given a role.** The owner decides who gets one, and an operator records it, as before. The app still cannot grant roles. Like every staff role, these end sign-ins sooner, lift the posting limits and leave the person's own activity out of the revenue and insights figures.
- **Agent choices, open to change:** what each role covers; no-show reports stay with moderators and admins because they are judgements between two members.

### M-146 addendum · 23 December 2026 · Organisation team seats

- **Each plan's team seats now count.** Everyone who has opened an organisation in Matlao holds one seat. When all are taken, nobody new gets in until an owner frees one or the plan grows. This supersedes "Not enforced yet: organisation seats" in the monthly limits addendum.
- **An owner always gets in**, even when it is full, so an administrator who brought the organisation to Matlao cannot lock its owner out. Someone already in keeps their seat when the plan gets smaller, as products and services do.
- **Owners see who holds a seat and free one** in the organisation's account page. The person carries on as their own account. Its notifications stop on their devices, except any turned on before migration 0113, when nobody recorded who did. AccessLobby still decides who belongs: a person freed here can take an empty seat again until they are removed there, and the page says so. Another owner's seat can be freed too, because Matlao only sees a changed role when that person comes back, and a real owner always gets in. Owners see each person's Matlao name.
- **A page can only write as the account it was opened for.** The request token from `/api/auth/me` now names an organisation or curated account, so a page left open after a freed seat, an ended membership or a switch in another tab is asked to reload instead of posting under the wrong name.
- **A deleted Matlao account gives up its seats.**
- **Extra seats are not sold yet** (M-131 set about GHS 20 a month each). The plans page says a bigger plan gives more for now.
- **Agent choices, open to change:** the rules for owners and for smaller plans. No migration.

## M-149 · 23 December 2026 · Matlao follows AccessLobby's new sign-in contracts

**Authority:** the owner passed on the AccessLobby team's findings on 23 December 2026 and asked for everything needed by 26 December. The choices below are the agent's and open to change.

- **The person decides which organisation Matlao sees.** Matlao asks AccessLobby for memberships v0.3 and shows the choice with a link to change it. It says why an organisation is gone, and no longer tells someone who chose another one that they are "no longer a member".
- **No setting for v0.3.** AccessLobby production still refuses it, so Matlao falls back to v0.1 on that exact refusal and asks again after ten minutes. A setting per environment would have to be remembered on the day AccessLobby updates. Any other unexpected answer closes organisation access.
- **When a person stops sharing an organisation, the local membership is removed**, as before, which also frees the team seat. Sharing it again brings them back if a seat is free. Someone who has not chosen yet, or whose organisation is suspended, only goes back to their own account and keeps the seat, so nobody loses one on the day AccessLobby production updates. Nobody can act for a suspended organisation.
- **A refused sign-in gives the true reason** (email not verified, account suspended, joining closed, no access, sign-in ended). A reason Matlao does not know is shown as a problem with this sign-in, never as a decision about the person. AccessLobby's reference is shown for support.
- **Two-step sign-in is suggested, never required.** Only when AccessLobby's signed claim says a password was all that was used, on the feed and the account page, and "Not now" hides it for seven days on that device.
- **The privacy notice names BPA CETECH GLOBAL LTD** as AccessLobby's company, as AccessLobby's own notice does.
- Not in this change: hiding a suspended person's public content, which needs migration 0117.

## M-150 · 23 December 2026 · Matlao plans are paid through Medusa

**Authority:** the owner, 23 December 2026: "the actual paying for the matlao plans is also supposed to go through medusa", and "it should be done be done now". The owner also chose BPA CETECH GLOBAL LTD as the seller and the shop's Paystack account for the money. Supersedes M-119 for plan payments. M-119's Paystack code and WooCommerce stay available as providers.

- **Matlao stays the only subscription scheduler.** It keeps prices, invoices, reminders, grace and plan rules. Medusa takes one exact amount per invoice and keeps the order. The contract is the Medusa team's (CM-032).
- **A plan starts only after Matlao reads the payment back from Medusa** as paid for the exact amount and currency, once per invoice. A message or a browser return proves nothing.
- **Nobody is asked to pay twice.** Before a waiting payment is cancelled or replaced, Matlao asks Medusa whether it was just paid. If Medusa cannot say, nothing changes; after a day without a final answer the payment goes to staff and the member can choose again (found by the second review).
- **Refunds go to staff, not to the plan.** A refund or cancelled order is flagged for a person; the plan does not change by itself, as with the other providers.
- **Off until chosen,** and separate from the shop launch: the Medusa team's plan proposes a yes or no for plans on 24 December at 18:00. The owner has not ruled on that.
- **Agent choices, open to change:** Paystack only, with no manual MoMo for plans, as on Medusa's side; with this provider, card top-ups of the wallet are closed unless WooCommerce is still connected, because Paystack's one webhook address is Medusa's; closed invoices are checked for late payments until 30 days after they were made.
- **Known limit:** Medusa's answer does not say whether it used Paystack's test or live key, so `MATLAO_BILLING_MODE` must be set to match by hand.
- **Migration 0118** allows the provider `medusa` and adds the payment reference, the Medusa order and the last check to `billing_invoices`.

## M-151 · 23 December 2026 · The shop's delivery choices and manual MoMo

**Authority:** the owner passed on the Medusa and Delivery Engine teams' note on 23 December 2026, with both items wanted before 26 December. Prices, wording and time limits are Medusa's. The other choices below are the agent's and open to change.

- **Medusa decides the choices.** The bag shows the names, descriptions and prices Medusa gives for exactly that bag: same day, next day, bus station and pickup. They are read again after every bag change. If a price moves or a choice goes away before the order is placed, checkout stops, keeps the bag and shows the new price.
- **The old flat delivery option is hidden as soon as Medusa offers a named one**, and used when it is the only one, so either side can be released first.
- **The bus station option takes any town.** It asks for the town, the Accra station and a phone number. The delivery areas in Admin > Shop still limit same-day and next-day delivery.
- **Pay with MoMo on your phone appears only when Medusa offers it.** The order has its own page, `/shop/pay/?order=`, with the account, the amount, the time left and the form. Both the transaction ID and a screenshot are required. Medusa's own message is shown for every status, so its checking hours are not written in Matlao.
- **Sending proof is not payment.** Matlao marks a MoMo order paid only when Medusa reports the full amount captured after staff check it. Until then the bag, orders, notices and Admin say it is being checked, and it cannot be dispatched. The database refuses a paid MoMo order without that check, because the previous release, after a rollback, would take a placed order for a paid one.
- **One unpaid MoMo order at a time** for each account, because each one holds stock.
- **Proof is kept only in Medusa.** Matlao passes it on and stores only when it was sent. What the member typed is kept on their device until it is sent, so it is still there after signing in again.
- **The tick box above the order button is gone for the connected shop.** The button names the exact total Medusa charges, which is the same agreement with one step less. If the total differs when the order is made, nothing is placed.
- **The pickup desk becomes CETECH Ghana, School Junction, Ashaley Botwe**, only where the first example text was never changed.
- Deleting an account does not cancel a MoMo order whose proof was already sent, because money may have moved.
- Not in this change: warning that same-day delivery has closed for the day (Medusa's description gives the time), and who checks MoMo payments, which the owner still has to name.
- **Product photos from cetechbpa.com are allowed** (and its staging site, and WordPress's picture service for those two only), because the ERPNext team's launch products use them. Only pictures: no script or data from there.

### M-149 addendum · 23 December 2026 · A person suspended in AccessLobby is hidden here too

**Authority:** the fifth of AccessLobby's requests the owner passed on, following its guide `docs/peers/moderation.md`. The details are the agent's and open to change.

- **When AccessLobby says "suspended", all the person's Matlao sign-ins end and their own profile, posts, comments, reviews, products and services are hidden.** Visitors of the profile read "Account unavailable", never why; comments keep their place without name or text, as for any deactivated account. Organisations they work for stay as they are. Notifications to their devices stop, and they turn them on again after coming back.
- **An ended session alone hides nothing.** Matlao then asks AccessLobby once whether the person is suspended, because a suspended person may never try to sign in again.
- **It is AccessLobby's hold, not Matlao's decision** (`accounts.accesslobby_suspended_at`, migration 0117). Staff see it but cannot set or lift it. It ends at the next sign-in AccessLobby admits, and only what it hid comes back. An owner's or staff's own deactivation outlives it, and a member's choice about others promoting their posts is left alone.
- **Matlao only learns of a suspension or a return when the person uses Matlao**, until AccessLobby builds its standing signal.
- **Also closed, for every deactivated account:** posts shared by link or with chosen people, collections, library files shared by link or with people, products, services, their photos, reviews received and booking links could still be opened by address, although M-100 says the account is hidden from everyone. They open again as they were when the account returns.
- **Also fixed:** a deletion stopped by wallet money while the person is suspended now stays a deactivation after they return, as the message to them says.
- **Not covered yet:** a hidden person's name can still show as the promoter on adverts they paid for on other people's posts, on their invite link, and in their followers' lists of accounts they follow. M-100 lets a member who deactivated keep promoting; whether a suspended person's adverts should stop is the owner's choice.

## M-147 · 22 December 2026 · Shop returns, delivery and buyer protection policies (proposed)

**Status:** proposed. Drafts are written; nothing is published and no code changed. The owner decides the rules and a Ghana lawyer reviews them first.

**Authority:** owner request, 22 December 2026, 18:19 UTC: research and create the trust, returns, refund, delivery and dispute policies for the Matlao Shop, its Hair Domain and later all sellers and service providers, with payment before delivery and no cash on delivery.

- **Owner's instruction (decided).** No cash on delivery: payment confirms the order. A refund a buyer is owed is never replaced by wallet credit.
- **Proposed rules.** (1) 14 days to change your mind, including opened hair while its numbered hygiene tag is on. (2) Wrong, damaged or faulty goods are replaced or refunded even if worn, when use did not cause the fault: 30 days for hair, 90 days for other goods; the 48-hour report is a request, not a cut-off. (3) The shop pays every return that is its mistake or late; the buyer pays the courier only for a change of mind. (4) Refunds go to the original payment. (5) Every order has a deliver-by date, at most 14 days after payment unless the buyer agrees to more; late means cancel, refuse or return free for a full refund, or keep it with the delivery fee back from 3 days late. (6) Photos and a tag number are recorded before dispatch; where the shop has no clear record, the buyer is believed on that point. (7) One appeal to a person who did not decide first.
- **Why.** Act 772 s.49 gives 14 days after receipt with only the direct cost of return chargeable, and its exceptions name no hygiene or opened goods, so the earlier "unopened hair only" idea is a legal risk. UK wig shops allow trying on over a cap with tags on.
- **Alternatives.** Unopened only (rejected: legal risk and the rule buyers fear most); 30 days as US-facing wig brands offer (later, once return costs are known); refunds to the wallet (rejected: it cannot be withdrawn or spent in the shop).
- **Gaps before publication.** Legal review; hygiene tags and dispatch photos; a deliver-by date at checkout and on orders; a return and cancel request with a return number; a list of refunds waiting; courier terms; a timed Mobile Money refund. EA-068 stays open.

### M-147 addendum · 22 December 2026 · Hair can be returned for a change of mind only while sealed

**Owner decision, 22 December 2026 (18:39 UTC, decision card):** "Unopened hair only."

- **Decision.** Replaces proposed rule (1) for hair and beauty: 14 days to change your mind while the product's own pack is sealed. Opening the delivery box is fine; breaking the pack's numbered seal is not. Wrong, damaged, faulty or late goods are still covered when opened. Other goods keep 14 days, opened but unused.
- **Consequences.** Hair ships in a clear pack with a numbered seal, so buyers can look before they open it, and the product page and checkout say the rule before payment.
- **Risk recorded.** Act 772 s.49 names no exception for opened or hygiene goods. The rule is not published until a Ghana lawyer clears it. The other M-147 rules are still proposed.

### M-147 addendum · 22 December 2026 · Trust pages (proposed)

**Status:** proposed; drafts only, nothing published and no code changed.

- **Pages.** Five Matlao-wide pages: Trust Centre (`/trust/`), About (`/about/`), Paying safely with the official channels (`/trust/paying-safely/`), Questions before you pay (`/trust/questions/`), and Reviews and labels (`/trust/reviews-and-labels/`). The last is held until reviews or checked labels exist. "How it works", "Why shop here", "Payment and security" and "Verified sellers" are sections, not pages, so no rule is written twice.
- **Rules for the words.** State only what is true today. No invented seal, no "100% secure", "verified seller" or "guaranteed by Paystack". Matlao never takes payment in a chat or to a personal number.
- **Gaps before publication.** The M-147 rules approved; a deliver-by date; company details at the foot of shop pages (none exists); the payee name on a real Mobile Money prompt; and the drafts in `docs/legal/matlao/` corrected, because the terms and the privacy notice still say WooCommerce takes payments.
- **Owner to supply.** Official social accounts, company registration number, a named person for the shop, and which company the shop's seller is.

### M-147 addendum · 22 December 2026 · Seller, service provider and conduct rules (proposed)

**Status:** proposed; drafts only, nothing in force and no code changed.

- **Documents.** Seller agreement (`/sell/agreement/`), product rules with hair and beauty sections (`/sell/products/`), service provider agreement (`/services/agreement/`), one code of conduct for buyers, sellers and providers (`/rules/buying-and-selling/`), and an internal team guide. The provider agreement follows the booking rules built under M-133.
- **Proposed rules.** Suppliers are paid weekly once the 14-day return time has passed; no fines, only real costs, then a pause or removal; every action comes with written reasons and an appeal within 14 days; 30 days' notice before a removal or a change of terms, except for fraud, copies or danger. Identity and business labels show only what ZeroTrust Verify reports (M-036). Beauty products need a Ghana FDA number, and FDA approval of the advert before they are promoted.
- **Gaps before use.** Legal review; a lawful way to hold and pay supplier money (M-115); supplier statements; recorded acceptance of an agreement; person checks in ZeroTrust Verify; Paystack's answer on refunds of split bookings; hair and beauty fields on the product form; an FDA check in Promote; a line on members' own listings that Buyer Protection does not cover them.
- **Owner to decide.** When suppliers are paid, the commission, a 2-hour refund window for mistaken bookings, fines, and one appeal period (the draft community rules say 7 days).
- **Correction.** Reviews already exist on members' own listings, from people who enquired (M-025). Only shop products have none.

### M-147 addendum · 22 December 2026 · Terms, wallet, fraud, privacy, other countries and customer service (proposed)

**Status:** proposed; drafts only, nothing in force and no code changed.

- **Documents.** Shop terms (`/shop/terms/`), wallet policy (`/wallet/rules/`), fraud and misuse (`/trust/fraud/`), replacement text for the privacy notice and the main terms, a map of other countries' rules, and customer service procedures.
- **Proposed rules.** The buyer-friendlier page wins if two pages disagree. Shop refunds never go to the wallet unasked. Wallet money is returned for a double or wrong charge, unauthorised use, closing the wallet, closing an account without a rule broken, or when the law says so. Refunds: one person to GHS 300, two to GHS 1,000, then the owner. Delivery stays in Ghana; next, buyers abroad paying for a receiver in Ghana; then one test in Canada outside Quebec.
- **Findings.** `docs/legal/matlao/` still names WooCommerce for payments and omits Paystack, the shop system, the courier, Cloudflare R2, Forward Email and ZeroTrust Verify. Admin > Contact sorts by plan first, so a Free member's order problem can sit last. Finished orders keep the address and phone until the account is deleted. Paystack gives businesses in Nigeria 16 hours to answer a chargeback; the time for Ghana is not confirmed.
- **Gaps before use.** Legal review, including Act 987 (no exemption found for a closed wallet) before real-money top-ups in production; a written answer from Paystack on dispute times; retention periods confirmed by an accountant and a lawyer; address clearing built.
- **Depends on.** The owner's 22 December request that "Let others promote my posts" is on by default, built in its own thread. The privacy text describes it and must not be published before it is live.
- **Owner to decide.** Top-ups before legal advice, wallet refunds, deleting an account with a balance, refund approval limits, the country order, and the order of the contact inbox.
- **Update, same day.** Shop products now have reviews from people who received them (M-146 addendum, PR 255), so the notes above that say they have none, and that the reviews page waits for reviews to be built, are out of date. The drafts are corrected to match.

## M-152 · 23 December 2026 · The shop policies, terms and privacy notice are in force from the shop's launch

**Authority:** the owner, 23 December 2026. Asked whether the returns draft could be the launch-day refund rule, the owner answered "approved go ahead and use it". Asked then whether a lawyer had seen the returns, terms and privacy drafts, the owner answered "I said its approved and that you should use it". This is read as approval of M-147 part 1 (returns, delivery, Buyer Protection) and part 4 (shop terms, wallet, fraud, privacy and terms), for use without waiting for a lawyer. It replaces "proposed" for those two parts. Parts 2 and 3 stay proposed.

- **Legal review is still outstanding.** No page says or suggests that a lawyer has reviewed it; a test checks this. The first question for a lawyer is whether hair must still be sealed for a change of mind (Act 772, section 49).
- **Nine pages carry version 1.0 and "In force from 26 December 2026":** `/terms/`, `/privacy/`, `/shop/terms/`, `/shop/returns/`, `/shop/returns/hair/`, `/shop/delivery/`, `/shop/protection/`, `/wallet/rules/` and `/trust/fraud/`. A page shows the draft notice until its date row holds a real date. The community rules and help page were not in the approval and stay drafts.
- **A page in force has no blanks.** Facts nobody has given (Data Protection Commission number, server company and country, storage region, how long backups are kept) are left out, not guessed. The owner still has to supply them.
- **The agent fitted the approved text to what the shop does today:** the seller is Consolidated Businesses; manual MoMo goes only to the account on the order's own payment page and is refunded by hand to the number that paid; "late" is counted from the time shown beside the delivery choice, or 14 days after payment when it shows none; the bus station's own fare is paid to the station, and a buyer who does not agree with it is refunded; the reference number from Contact Matlao serves as the return number. Promises that need things the shop does not have yet were dropped: numbered seals, photographing every item, handing over to a courier within two working days, a deliver-by date on the order. Where the shop has no clear record, the buyer is believed on that point.
- **The rule is said where people decide:** the product page, the shelf and bag, above the Pay button and on paid orders. The sealed-hair part is on those pages, not only behind a link.
- **Not decided:** refunds of plan payments when a member changes their mind. The terms cover double and wrong charges only.
- **Known mismatch:** the wallet's rule list comes from the API and says money "is not refunded", while the wallet rules now list five cases when it is. The API wording is an owner path and is left for a later change. Real-money wallet top-ups should wait for legal advice on Act 987, as M-147 recommends.
- **Settled after the first independent review** (all in the buyer's favour or as the approved text implies): one 14-day period to disagree with a return check, where the draft said 7 on one page and 14 on another; a late order may come back opened but unused, now said on the hair page too; a refused bus fare is refunded with the delivery fee; cancelling after two failed deliveries follows the same sum as refusing a parcel; the hair fault period covers haircare and beauty. The privacy notice now names account-linked views and searches and what the shop keeps itself. ZeroTrust Verify is left out until it is connected.
- **To build (found by the reviews, owner path `content/account-data.ts`):** deleting an account or an item leaves `article_versions`, the caption and article of deleted posts, the body of deleted comments and the details of archived offerings in the database, and `promotion_impressions.viewer_key`, `shop_store_clicks` and `featured_appearances` keep the old account id. The privacy notice now says so. Erase them, clean the existing rows, then shorten the notice.
- **The pages open with the answer** (owner's direction of 23 December to apply the Promote lessons everywhere): the opening lines, an "In short" list of at most four points on the shop pages, then the contents and the full text. Nothing is hidden. On phones, tables with three columns or more become cards.

## M-154 · 23 December 2026 · Every page follows the ease-of-use lessons from Promote

**Authority:** the owner asked on 23 December 2026 that what was learned from the Promote redesign (M-148) be applied to all of Matlao, signed in and out, for every account, plan and role, with judgement and as a lasting standard. The choices below are the agent's and open to change.

- **Ten checks join the permanent standard** ([quality README](../quality/README.md#easy-to-use-ten-checks-for-every-page-m-154)) and the quality gate points to them.
- **Both menus come from one list,** `menu-groups.ts`, in four groups: You, Create and sell, Plan and money, Discover. A new account page is added there once. Visitors see only pages that work without an account. The header stays Feed, Explore, Shop and Rankings, and the phone bar keeps its fixed More (M-093).
- **The install card stays off task pages** (account, activity, library, wallet, bookings and similar). This narrows M-053 and is the agent's choice: before, only Studio, staff and sign-in pages were quiet. Browsing pages keep the owner's rule, on every visit until installed or hidden for 7 days (M-053, M-060).
- **Activity shows updates first,** with notification choices folded below them.
- **Settings are in four named groups.** Inviting friends stays first on the account page (M-090).
- **Fields that are not open are short cards on phones.** The picture is hidden and the examples move into "Ideas & details". All 20 fields and their shortlist button remain, and page titles keep their v10 wording.
- **Left alone on purpose:** shop, membership, wallet, sign-in, organisations, own profile and policy pages, which other work is changing before the 26 December launch.

### M-151 addendum · 23 December 2026 · Checkout in three steps

**Authority:** on 23 December 2026 the owner asked for a deep review and redesign of an over-long page, tested by whether a 16-year-old could use it alone, and asked that the structure be changed where it is wrong. No page was named; the agent took it to be the bag and checkout page and said so. The choices below are the agent's and open to change.

- **One page, three steps: Bag, Delivery, Pay.** The step is in the address (`/shop/bag/?step=delivery`), so the phone's Back button goes back one step and a finished step can be opened again. Nobody reaches Pay before delivery is settled, and only the button moves a member forward. With several shops in the bag, the one being paid is in the address too, so a refresh cannot switch it.
- **A member whose last order already settles delivery goes from the bag straight to Pay**, with the address shown and a Change link.
- **Every delivery choice shows its name and price; its full description shows once chosen.** Medusa's words are not changed or cut.
- **The main button is never greyed out for a missing detail.** Pressing it says what is missing, under that field, and moves there.
- **Paystack opens directly after Pay now**, when the order asks for exactly the total the member agreed to. Before, members met a second page with a second pay button. If the total differs, or there is no payment page, the order's own page opens first, as before. The browser's Back button from Paystack lands on the order. Where Paystack sends people after paying is set in Medusa.
- The four facts under the bag are gone there, because each one is now said where it is needed. The shelf keeps them. The install card stays away while someone is buying.
- The older WooCommerce checkout keeps its own form and words, as the step after the bag.
- The approved returns and terms wording (M-152) stands above the Pay button. On phones, where that button is always in view, a short line with both links sits right above it.

## M-153 · 23 December 2026 · Every way in for a visitor

**Authority:** the owner, 23 December 2026, asked that every sign-in and create-account button and link, and the words around them, be checked and made right. The choices below are the agent's and open to change.

- **Sign in is visible in the header of every page** for a visitor. It takes the place of the word "Guest"; the menu beside it is unchanged. On phones the Saved bookmark makes room, because Saved is in the bar below.
- **Create an account keeps the page a person came from**, also when they must enter an invite code first: `/join/` carries it as `next`, checked on the server and in the page so that it can only be a Matlao address.
- **Join, sign-in problem and sign-in complete are never where a sign-in from the header or menu ends.** (The "Sign in again in this window" link on the sign-in complete page does return there, because the first window waits for it.) A member who opens an invite link is told they are already a member.
- **Each page that needs an account says what it is**, in one place (`guest-prompt.tsx`). Staff pages offer sign-in only. Plans mention no prices to visitors, as before.
- **The owner's invite-only wording (13 December) is unchanged.**
- No migration. No new request on any page; Account makes one fewer.

### M-153 addendum · 23 December 2026 · Create an account beside comment, enquire and buy

The comment box, the products and services on a post and on a profile, and the Data & Intelligence plans now offer "New to Matlao? Create an account" under their sign-in button. It appears once per area, not on every card, because the terms go with it (`GuestCreate` in `guest-prompt.tsx`), and only to a visitor, not to a member whose session ended. Agent's choice, open to change. No migration and no new request. On a post shared by link only, these links and Reply, Report and the "•••" menu now keep the link key, so the post opens again after signing in.

### M-154 addendum · 23 December 2026 · Wallet, own profile and membership

**Authority:** the same owner request. These are the agent's choices and open to change.

- **The membership page never opens on a downgrade.** It opens on a change the member already scheduled, on their own plan from the first renewal reminder until it is paid, and otherwise on the next plan up. While a payment is open, after paying, and on the way back from the payment page, it stays on the plan and period that payment is for. While staff check a payment, the page names it beside the pay buttons and asks the member not to pay for it again. They may still choose, as M-150 says. Payment steps, amounts and the M-150 double-payment guards are unchanged.
- **The wallet shows its rules once an amount is chosen.** All rules, the acceptance and the button then appear together. Nothing can be paid without them (M-100).
- **Your own profile leads with your work.** v10's links to your other pages stay, below it, with the same names as the menu. The invite box keeps its place under the heading (M-090).

### M-117 addendum · 23 December 2026 · One slow store never holds up the shop

**Authority:** a fault found on staging on 23 December 2026, before the launch the owner set for 26 December. The time limits are the agent's and open to change. The owner approved the change (PR 272, commit cc6d52c) on 23 December at 16:45 UTC. This entry follows the merge so that PRs 269 and 272 did not conflict.

- **What was wrong.** The shop's pages waited for every connected store. A store's list was kept for a minute, so about once a minute one visitor waited for the slowest store: 15 to 18 seconds, measured several times on staging. When a store did not answer at all, every visitor waited 15 seconds.
- **Pages now answer from the last list, up to 10 minutes old, while a new one is fetched.** With no list yet, or an older one, the shelf waits at most 4 seconds, then opens with what it has and says some shops could not be reached. A store that has just failed is left alone for 20 seconds.
- **The bag, delivery prices and placing an order still ask for a list at most a minute old**, so they agree with each other, and Medusa's own price and stock decide before any payment, as before.
- **A shop that only sends members to its own site (redirect mode) sells nothing through Matlao, so the bag and checkout never wait more than 4 seconds for it.** Only its own product pages wait for its first answer, about 20 seconds at most, then offer to try again instead of calling the item gone.
- **"Back in stock" and "price dropped" notices also use a list at most a minute old, from every store,** and skip a store that did not answer, so a notice never rests on an old list.
- Slow and failed reads are logged with the store's key and the time taken (`shop_store_slow`, `shop_store_failed`), so staff can see which store it is. Timed from the staging server on 23 December by the launch work: FLAIROC's first 100 products took 10 to 12 seconds and the other 9 about 5, read one after the other; Medusa's list took 0.1 to 0.2 seconds. Asking FLAIROC for fewer fields did not make it faster, so that was not kept. Each page of a store's list now gets 25 seconds instead of 15, since it is normally read in the background.
- **The API reads every store once when it starts**, so the first visitor after a release does not wait.
- **Result on staging (c49f4a0), 23 December 17:00 UTC:** the shop's list answered in 0.8 seconds after each of two 75-second pauses, and in 0.3 to 0.6 seconds otherwise, with FLAIROC's products in it.
- Known limit: hiding a product still waits for every store to answer.
- Not changed: Matlao's original WooCommerce shop is still read as before, and pages wait for it when it is connected.
- **The bag step shows the returns promise again (M-152).** Checkout in three steps had dropped it with the shop facts.

### M-153 addendum · 23 December 2026 · Taking part in posts shared by link

A member who opened a post with its link can now comment, like and report there, as M-037 meant ("anyone with the link"); the link is checked on every request. Save is not offered to them, because Saved keeps no link and could not open the post again. Agent's choice, open to change. No migration.

### M-150 addendum · 23 December 2026 · Only real money starts a real plan

**Authority:** a gap the Medusa team found before launch. The behaviour is the agents' choice. The owner allowed the pending pull requests, this one (PR 275) among them, to be merged on 24 December at 02:19 UTC.

- **The gap.** Medusa did not say whether a payment was made with Paystack's test or live key, so in live mode a test payment for the exact amount would have started a real plan. Nobody was affected: plans are closed on matlao.com.
- **Now** Medusa sends `payment_mode` with each payment. In live mode Matlao shows a payment page and starts a plan only for `live`. Otherwise checkout is refused before anyone pays, and a payment already made goes to staff. In test mode it needs `test`, and still accepts a Medusa that does not send the field.
- **A plan that has already started** is sent to staff only in live mode, when Medusa clearly says it was test money, and is never changed automatically.
- **No fixed time for plans.** The first M-150 entry mentions a proposed yes or no on 24 December at 18:00. The launch work reported on 23 December that the owner no longer wants set times; plans are decided once one has been paid on staging with a test card.

### M-140 addendum · 23 December 2026 · The ease-of-use lessons join Chameleon

**Authority:** on 23 December 2026 the owner asked for the lessons from the Promote redesign and the platform-wide pass after it to be included in Chameleon, for the owner's Chameleon folder to be updated, and for the other projects and repositories to be told.

- **Sixteen lessons, XL-009 to XL-024,** are in [CROSS-APP-LEARNING.md](../quality/CROSS-APP-LEARNING.md), each marked tested, fault found and fixed, fault found and partly fixed (XL-018: the wallet keeps the tick between two valid amounts, EA-133), or judgement. The wording and the marks are the agent's.
- **The private Chameleon master has a new edition of 23 December** with these lessons as chapter 9. The 21 December edition is kept. The Constitution, its 20 pillars and 34 requirements are unchanged.
- **Nothing is made a portfolio-wide rule by this.** Each product adapts the lessons and records its own result. The agent suggests sharing a pattern as standard only after a second product succeeds with it (ACT-13 in the private Chameleon master, a proposal).

## M-155 · 23 December 2026 · A retrospective in the repository, updated every three days

**Authority:** the owner's two requests of 23 December 2026: a full retrospective and knowledge transfer for this repository, with an adapted version in the shared storefront repository, and then to repeat it every three days, adding new findings to this repository so that other projects and teams can learn from them.

- **Decision.** [docs/retrospective](../retrospective/README.md) holds the project's history, retrospective, lessons (L), what we would do differently, a second look at technical decisions, known issues (TD), recommendations (R) and an AI agent guide. It explains and links; this log, the status and AGENTS.md stay the authority.
- **Every three days from 23 December** the new work is reviewed and only new findings are added. When there is nothing worth adding, nothing is added. Numbers are never reused.
- **What stays out.** Names, private conversations, keys, server details and the owner's private design files. Lessons that only fit Matlao are not copied to other repositories; general ones are.
- **Agent's choices, open to change.** The folder and file names inside it. Ease-of-use lessons stay in the cross-app record and are linked, not repeated.
- **Alternatives.** Adding everything to this log and the status (rejected: both are already too long, see TD-17). A private document (rejected: other teams could not learn from it).

### M-158 · 24 December 2026 · Bag and order lines use Medusa's own amounts

**Authority:** the CETECH shop team wants quantity prices on the shared Medusa, and the project's coordinator asked for this fix first. The details are the agent's and open to change.

- **What would go wrong.** Each line in the bag, and each line stored with an order, used the price for one times the number. With a quantity price, the lines would add up to more than the total Medusa charges. The total itself was already Medusa's.
- **The checkout options now carry Medusa's amount for each line,** from the same basket that prices delivery, so there is no extra request. The bag shows it, and the price of each when it shares out exactly.
- **A stored order line keeps `amount`, what Medusa charged for the whole line.** `unitPrice` is then that amount shared out, rounded to the pesewa, so use `amount` for sums. Older orders have no `amount`: their lines cost the number times `unitPrice`.
- **The amounts are used only when they match the bag and add up to the goods total to the pesewa.** Otherwise the listed prices stay, as before. When staff continue an order whose total in Medusa differed (M-143), its goods total becomes Medusa's while its lines stay as they were at checkout.
- **Emails and notices** name only totals, never lines, and those were already Medusa's.
- **Not switched on:** whether Matlao members get quantity prices is the owner's decision. Until then the product page, a visitor's bag, and items from a shop not chosen for checkout show the price for one.
- **Two Medusa answers are read correctly** (CETECH Medusa's status record, 24 December). A checkout left unpaid answers 400 "was not authorized with the provider": that is an unpaid order, no longer a refused payment on the staff list. Real refusals, such as sold out, still reach staff. A payment of another amount than asked would most likely read as unpaid here too; Medusa's own reconcile job reports it. A basket with a product that has left the shop now names it at the delivery step and the bag marks it, instead of "The shop did not answer".

### M-124 addendum · 24 December 2026 · Two currencies and several sellers: how Matlao would show them (proposed, not built)

**Authority:** the owner's decision of 24 December 2026, passed on by the ERPNext, PIM and Bridge team: on Matlao, Consolidated Businesses sells in cedis and a second company sells in US dollars; anyone anywhere may buy from either; the currency decides the seller, not the country; CETECH Ghana may also sell directly; one product can have several sellers in one shop. Everything below is the agent's proposal in answer to that team's question. Nothing is built until they send the exact fields. The 26 December opening does not change: cedis, Consolidated Businesses.

- **Where the currency is chosen.** A Cedis / US dollars control in the shop bar, on every shop page, signed in or not. It is the same choice as Settings › Country and currency (M-129), which today affects plans only. The country may suggest the first currency and never locks it. Matlao shows only prices the seller set in that currency, never a converted one. The bag keeps the currency and seller each item was added with.
- **How the seller shows.** One page for each product. "Sold by" beside the price, on the card, in the bag, above Pay, on the order and on the receipt. Other sellers in the same currency are listed on the product page, each with its price and delivery. The owner of the goods (`owner`) is never shown as the seller.
- **Cedis alone do not name one seller**, because CETECH Ghana also sells in cedis. Which seller shows first is the owner's choice (recommended: Consolidated Businesses).
- **Two sellers in one bag.** Recommended: each seller is paid separately, with its own order. This would narrow the 21 December rule (one basket, one payment, whoever owns the goods) to one payment for each seller. The owner's choice.
- **What the code assumes today** (read at `4c40f91`): one seller for each store (`seller`, default `cb`), and a product of any other company is left out; the first Medusa region in `ghs`; `GHS` written on products, orders and the paid-amount check; bag lines shown in cedis; delivery in Ghana only. So another company's products or dollar prices should not appear before Matlao is ready, but a second cedi region could change which prices Matlao reads, because it takes the first one Medusa returns.
- **Also needed before it opens:** the shop terms, returns policy and privacy notice name Consolidated Businesses as the only seller.
- **The expected fields, checked the same day (still proposed, not final).** The ERPNext team expects `variant.metadata.cetech_sellers`: sales channel id, then currency, then one `company` and `company_name`. Matlao's present product request already returns variant metadata (read on staging Medusa, 24 December), so the place works. It names one seller for each channel and currency, and a Medusa variant has one price for each currency, so it cannot hold Consolidated Businesses and CETECH Ghana both selling an item in cedis. Proposed answer: a second Medusa product for the second seller, sharing the same inventory item, which Matlao groups by `variant.metadata.erpnext_item`. Matlao also needs the sales channel ids, delivery codes that begin with the seller's code, and `metadata.company` kept until it switches over.

## M-157 · 24 December 2026 · Cedis or dollars and "Sold by" in the shop, first part, switched off

**Authority:** the owner's mandate of 24 December 2026 to build everything that does not need the owner, applied to the seller decision in the M-124 addendum above. The ERPNext team's fields are not final, so nothing here reads `cetech_sellers`. Choices marked agent are the agent's.

- **One switch, `dollarsEnabled` in the shop settings, off** (Admin › Shop). No migration. Off, products, prices, choices and requests to Medusa are the same as before; bag lines gain a `currency` field and the settings carry the switch.
- **On, the shelf and product pages offer cedis or US dollars.** Dollar prices are only those set in Medusa's dollar region, never converted. A product without one opens in cedis and says so.
- **Nothing can be bought in dollars yet.** `metadata.company` names the cedi seller, so a dollar product names nobody and has no buy button. The bag, checkout and orders stay in cedis. No migration for a second bag until dollars can be sold (agent).
- **On, the seller company is named** on the card, the product page, the bag, the order summary and the order: "Sold by Consolidated Businesses". The owner of the goods is never shown as the seller.
- **Always on: Matlao picks the cedi region with Ghana in it,** instead of the first cedi region Medusa returns, so a second one cannot change prices. With one cedi region, as today, the same one is used.
- **The choice stays on the device** (agent). Joining it to Settings › Country and currency (M-129) waits until dollars can be bought.
- **Not built:** reading `cetech_sellers`, a bag and checkout in dollars, a second seller on one page, dollar delivery, the shop terms for a second seller. The feed, saved products and comparing stay in cedis. Staff can hide a dollar product by its owner, but one priced only in dollars cannot be hidden by itself; close that before dollars go live.
- **Evidence.** `apps/api/test/shop-currency.test.ts` and `apps/web/tests/shop-currency.test.ts`. Looked at 320, 390, 834 and 1440 px with a stand-in API, and 390 and 1440 px with the switch off. Not tried against a Medusa with a dollar region: staging has none.
- **Answers from the other teams, 24 December (their plans, not tried here).** ERPNext: each item has one seller for each currency in a shop, so no second Medusa product and no "which seller first" are needed on Matlao; this replaces those two proposals in the M-124 addendum. Channel ids go in Matlao's settings; `metadata.company` stays until Matlao switches. Medusa: pick the region by `currency_code`; its own address step will take a delivery country outside the basket's region; manual rates and dollar payment wait for the owner. Still the owner's: whether two sellers in one bag are paid separately, and how dollar orders are paid.

### M-154 addendum · 24 December 2026 · Help in one tap, and one agreement per amount

The owner asked for everything that does not need them to be finished. These are the small items the ease-of-use pass had left. Agent's choices, within M-154:

- **Help is a list of questions.** Contacting us, the WhatsApp hours, the email addresses and the emergency number always show. Eight questions open with one tap. The facts and rules are unchanged; the text is shorter and the policy links appear once, at the foot.
- **Help's draft label moved to its foot.** The large notice told people the help "does not apply yet", which is confusing on a help page. The version line still says it is a draft; only the owner ends that. The community rules keep the full notice.
- **The wallet tick belongs to one exact amount (EA-133, XL-018).** Any change of amount clears it.
- **Staff pages no longer show decision numbers.**
- **The shop front and orders pages were looked at and left alone.** They were already clear, and another change to the shop pages (M-157) was under way.

## M-156 · 24 December 2026 · Extra team seats can be bought, once the owner switches them on

**Authority:** the owner, 24 December 2026, asked for everything that does not need them to be built. The price, about GHS 20 a month for each seat, is from M-131 and still needs their confirmation, so selling is off. The rest are the agent's choices and open to change.

- **Off by default.** An admin turns on "Sell extra team seats" in Admin › Plans. Until then nothing about buying shows, and the plans page still says seats will cost GHS 20 once they can be bought.
- **Paid from the organisation's Matlao wallet**, by one of its owners, for 1, 3 or 12 months at the same monthly price. No payment provider code is touched, so the work on plan payments through Medusa (M-150) is separate. The wallet's own switch for paying plans applies.
- **Prepaid, like the wallet itself:** nothing renews by itself and nothing is refunded. Owners are reminded 7 days and 1 day before seats end, and can keep them for longer; the new time starts when the old one ends.
- **When paid seats end, nobody leaves for 3 days after the owners are told,** to the end of the third day in Accra. Then the last people to join leave, at most as many as the paid seats fell by. Seats bought in place of others count once, and a purchase that ends later gives no more time to seats that ended before it. Owners always stay. People who leave are told, and their own account is unchanged. People who are over the limit for another reason, such as a smaller plan, still stay (M-146).
- Known limits, when extra seats end close to a move to a smaller plan. They never take more people than the seats that ended, or than the team is over:
  - Buying new seats while the old ones still run counts as having both, so people can leave when the old ones end. "Keep for longer" avoids it.
  - If the plan shrinks during the 3 days, more people can leave than the notice counted.
  - A team already over its smaller plan that buys extra seats can lose that many people when those seats end.
- **A purchase is paid once.** The page sends its own id for each payment and the total it showed; a second tap returns the same purchase and a changed price is refused.
- **In the revenue report extra seats count as plan money.** At most 100 extra seats for one organisation.
- **Before switching it on:** the wallet rules page says wallet money pays for plans and promotions; add team seats there.

### M-156 addendum · 24 December 2026 · Data & Intelligence reports, only from real numbers

**Authority:** the owner's instruction of 24 December 2026 to build everything that does not need them. The rules of M-135 (at least 50 people, sources labelled) are the owner's; how they are kept is the agent's and open to change.

- **The server counts Matlao's figures and nobody can type one in.** Five are counted for a finished month or quarter: words searched, places searched, styles saved, styles posted, and sellers' "from" prices by area.
- **Every number is different people, at least 50, rounded down to ten.** People are told apart by their sign-in, so signed-out visitors are never counted: one person with several browsers can look like fifty. What a person does for an organisation is not counted either, and a seller with several accounts counts once. Staff, curated and sample accounts are left out.
- **Searches are shown only for a period kept from its first day.** Matlao began keeping them on 21 December 2026, so the first month with search figures is January 2027.
- **Staff can leave a line out, but not change one,** for example a person's name typed as a search.
- **Research needs a source, an https address and a date.** It stands apart from Matlao's own figures.
- **A report with no figure and no research cannot be published.** No report was written or published with this change: there is no real activity to report on yet, and no research was made up. The plans page says so.
- **Everyone sees titles and summaries. Reading needs a paid plan.** Plan holders are told once. A published report must be taken back before it can change, and one they were told about is never deleted. On staging every report says its figures come from testing.
- **Before the first report with Matlao's figures is published:** the privacy notice says searches are used "to learn what people look for" but not that grouped counts are sold in reports. The owner should approve a sentence that says so.
- Not built: the dashboards that Insight Pro lists. Live checkout stays closed while "Test prices" is ticked, so nobody has paid for them; they must be built, or taken off the plan, before it opens.

### M-157 addendum · 24 December 2026 · Small corrections from the independent review of PR 280

- Everything here shows only while `dollarsEnabled` is on; it is off.
- The dollar shelf leaves out products that a linked WooCommerce store prices in another currency.
- A product seen in dollars is not added to "Recently viewed", so that strip stays in cedis.
- "No dollar price for this yet" waits until the new price has been read, and "See it in cedis" moves the keyboard to the currency choice, because the button goes away.
- **Correction to M-157.** With the switch off, one request to Medusa did change: the regions are asked for up to 100 at a time instead of 20.
- **Left as it is:** a device that chose dollars earlier can still see the choice on a product page that failed to load after the switch is turned off. It does nothing else.
- **The ERPNext, PIM and Bridge team's answers** ([comment on PR 280](https://github.com/WB-DevWorld/ContentDomains/pull/280#issuecomment-8020392993), 24 December; their plans, not tried here). Matlao's sales channel id is read from Medusa's admin. They write there when the fields are final and a staging product has both currencies, after the opening. `metadata.company` keeps coming until Matlao writes that it reads the new field. `cetech_rate` is cedis for one dollar, as text, with `valid_until`, the last day it may be used: no dollar payment that depends on it may start after that day.

### M-157 addendum · 24 December 2026 · Matlao can read the seller the Bridge names, switched off

**Authority:** the same mandate as M-157. The ERPNext team merged its side on 24 December (Commerce Bridge pull request 88, off) and will not switch several sellers on for the production shop until Matlao writes that it reads the field. The choices here are the agent's.

- **Why it was needed.** With several sellers on, `metadata.company` is the company of the first PIM surface that lists the product. Matlao lists only products whose company is its own seller, so a product Consolidated Businesses sells on Matlao could disappear from the shop when another company comes first.
- **Matlao now reads `cetech_sellers` on each variant**, for its own sales channel and the currency shown, but only when the store's settings name that channel (`salesChannel`). No environment has it, so nothing changes. No migration.
- **Missing or empty field:** `metadata.company`, as before. **A field that names nobody here:** the variant is not shown, because Medusa refuses to sell it.
- **In cedis Matlao still sells only for its one seller.** An item CETECH Ghana sells in cedis on Matlao stays out until the owner decides how a bag with two sellers is paid.
- **In dollars the seller is named, and nothing can be bought yet.**
- **Matlao does not write `cetech_seller` on a basket line.** Medusa's server does, and replaces anything a shop sends.
- **Two corrections from the review of PR 283.** When a shop cannot be reached, the dollar shelf says so instead of "More products are coming". And "that strip stays in cedis" holds for Medusa's products only: a linked store that prices in dollars is remembered in dollars, as before.
- **Not tried** against a Medusa that sends the field: none does yet. The tests use the value as the Bridge's code writes it.

## M-159 · 24 December 2026 · One knowledge base, kept true with every change

**Authority:** the owner, 24 December 2026, asked for everything known about Matlao to be complete, checked against the code and usable by a team that was not there, as a permanent rule rather than a single exercise. The owner named the three permanent files: the knowledge index, the maintenance rules and the lessons learned. How it is arranged is the agent's choice and open to change.

- **[PROJECT_KNOWLEDGE_INDEX.md](../../PROJECT_KNOWLEDGE_INDEX.md) is the way in.** It links and does not repeat. Every document must be reachable from it, and each is marked current or a dated record.
- **[DOCUMENTATION_MAINTENANCE.md](../../DOCUMENTATION_MAINTENANCE.md) holds the rules:** which document changes with which code, five labels for how sure a statement is, and the rhythm of reviews.
- **The lessons stay in one file,** [docs/retrospective/LESSONS_LEARNED.md](../retrospective/LESSONS_LEARNED.md). A second copy at the root was rejected: two copies drift.
- **Lists that code can produce are produced from code:** API addresses, pages, settings and database tables, in `docs/reference/`.
- **A check runs with the tests** (`scripts/docs/check-docs.mjs`). On a pull request it refuses. On `main` it only reports, because two good changes can together leave a list out of date, and a list must not stop a release.
- Alternatives left out: a documentation website (another thing to run), and one file for every usual document name (many would be near-empty; the index maps the names instead).

### M-159 addendum · 24 December 2026 · Where the second part lives

**Authority:** the same request. The arrangement is the agent's choice and open to change.

- **New subjects go in `docs/knowledge/`:** overview, integrations, standards, risks, incidents and recovery, releases, knowledge transfer and glossary. No separate page was made for a subject that already had a good one; the index maps the usual names to it.
- **The architecture page was written again from the code.** The page of 9 December moved to `docs/archive/` unchanged apart from a line at its top and its links. A heading that this log links to was kept on the new page.
- **Standards are read as "in place", "partly" or "missing", with evidence.** The project claims no certificate and no compliance.
- **Releases are a short list named by commit.** Version numbers and a long changelog were rejected: members always have the newest version, and the merged pull requests already hold the detail.

## M-160 · 24 December 2026 · Storage is managed as a lasting capability, and starts by only reading

**Authority:** the owner, 24 December 2026, asked for a permanent storage lifecycle capability instead of a cleanup: an audit first, then a proposal, then stages that begin with read-only discovery and dry-run reports. The owner named eight things that tests must show before any cleanup mechanism exists, and said reliability and people's data are never traded for a lower number. How it is built is the agent's choice and open to change.

- **Stage 1 is a program that cannot delete** ([docs/STORAGE.md](../STORAGE.md)). It allows six read-only Docker commands and writes only its own report.
- **Unknown means protected.** Volumes, settings copies, build cache and other teams' items are never candidates. Backups are not either, until a copy off the server is proven.
- **"Unused" is not "unneeded".** A release waiting to go live has no container. Anything newer than the running release, or named by a way back, stays.
- **A plan is checked again by identity just before it could be used,** lasts 24 hours, and is refused if it was edited or made elsewhere.
- **The program that deletes comes later and must pass the same eight points itself.** Passing them with a program that only reads is not proof for one that deletes.
- Alternatives left out: Docker's own "remove everything unused" command (it cannot tell a way back from waste), and a central service (two servers do not need one).

### M-160 addendum · 24 December 2026 · One storage plan for all teams; Matlao's own report is withdrawn

**Authority:** the owner asked on 24 December 2026 that all teams review each other's findings, disagree openly and reach one documented agreement. The nine teams agreed at 21:17 UTC ([text](https://github.com/WB-DevWorld/AccessLobby/issues/367#issuecomment-8046621645)). The volume rule, the removal log, the second disk for every team and AccessLobby's care of the shared staging server are the owner's own decisions.

- **Superseded:** stage 1 above, Matlao's own report. Six teams had built one for the same server, and Tool Tracker's cannot remove anything. The code left the branch before it was merged or installed. [docs/STORAGE.md](../STORAGE.md) says where to read it.
- **Kept:** unknown means protected, stop the growth before removing anything, and no cleaner until a week of reports shows the need.
- **Changed by the discussion:** the free-space limit is 10 GB, not a percentage. Backups are kept per day, not by number. A way back is an image together with a backup.
- **Added after the outage of 20:01 UTC:** a list of commands nobody runs on a shared server, and the order for starting containers again.
- **Left open on purpose, for 5 January 2027:** whether any cleaner is needed, whether Docker's images move to the second disk, and when Docker is updated.

## M-161 · 24 December 2026 · What a product page needs, and what Matlao may be sent

**Authority:** the owner asked for the research and for agreement between the teams, and on 24 December 2026 asked to start the catch-up on Matlao's side, build it and merge it. The data rules are agreed in writing by the ERPNext, PIM and Bridge team, the Medusa team, the storefront team and Matlao ([CETECH-ERPNext issue 157](https://github.com/WB-DevWorld/CETECH-ERPNext/issues/157), [Complicated-Storefront issue 124](https://github.com/WB-DevWorld/Complicated-Storefront/issues/124)). The Delivery Engine team has not answered yet, so its points are open.

- **Agreed: one list.** The PIM's kinds of product and its details are the only list. Matlao reads them by `code` and keeps none of its own.
- **Agreed: a version carries only what differs.** Its value wins over the product's for the same `code`. `"value": null` means that the detail does not apply to it. An empty list means that nothing differs.
- **Agreed: a product reaches a shop only if the shop can sell its sort honestly.** Medusa refuses it otherwise.
- **Proposed, waiting for the owner: which goods Matlao takes.** The suggestion is new goods sold by the piece, and nothing used, sold by length or weight, a service, a download or with a lowest age until its page is ready. This is a business choice.
- **Built first: reading what Medusa sends.** Specifications, each version's own facts, the choice of a product with one version, every value of a choice instead of the first 40, the unit, and the price before a sale. No price, stock, order or payment rule changed, and no migration.
- **Specifications stay out of lists.** They would make the shelf grow with every fact staff enter. Search still finds them. A condition other than new and a known fault are the exception, because a card can sell in one tap.
- **An earlier price is shown only when Medusa itself says that a sale price list set today's price.** Matlao never works one out.
- **Left for later:** keeping condition and faults on the order as sold, and clear words for each refusal, because they touch order code while practice orders run.

## M-162 · 24 December 2026 · Photos keep the mark "made with AI", and nothing else of their metadata

**Authority:** the owner asked on 24 December 2026 that Matlao's part of [DonLoft issue 122](https://github.com/WB-DevWorld/DonLoft/issues/122) be done. Its proposal PF7 asks every app that makes picture sizes to keep this mark; [Google asks shops for it](https://support.google.com/merchants/answer/6324350?hl=en). How Matlao does it is the agent's choice and open to change.

- **What was wrong (VERIFIED with the code's own ffmpeg calls).** All three photo sizes lost IPTC's `DigitalSourceType`. Pages say "Made with AI", but a saved or shared copy of the file did not.
- **Every size of a photo now carries that one value** when the uploaded file says so, in its XMP or in its Content Credentials (C2PA), or when Matlao recorded that the photo was made with AI.
- **Nothing else survives, as before.** The value is written from a fixed list of four words, never copied as text, so a place, camera or name cannot come along. A camera photo gains nothing.
- **Content Credentials themselves cannot survive a new size:** they are signed for the original file. Only what they say about AI is kept, as the plain IPTC value. The POII and DonLoft teams asked for this on issue 122.
- **A picture format the code cannot read stays as it was,** and the photo still becomes ready. A full disk still stops the attempt, as it does for every size.
- **Not covered:** photos prepared before this change; a mark that exists only in a PNG's compressed XMP; video; a large photo that Data Saver makes smaller on the phone, because the browser removes the mark before the upload (`photo-shrink.ts`, read in the code); and a photo whose recorded source staff change after its sizes were made.
- **A wrong mark is possible in narrow cases:** a picture partly made with AI can be marked as fully made with AI when it lists such a part first, and a camera picture whose own metadata lists an AI picture as one of its parts is marked too.
- Left out: a new library for this (the format is small and tested), and showing "Made with AI" on a page because of a member's file. That would change what members see and is a separate choice.

**DonLoft issue 122, Matlao's answers** ([comment](https://github.com/WB-DevWorld/DonLoft/issues/122#issuecomment-8043128212)): the Commerce Bridge's picture store alone publishes product pictures and PDFs for shops, and no Matlao page depends on DonLoft. By the evening of 24 December every team had answered, and DonLoft's page (its pull request 123) records the result. It is agreement between the teams, not the owner's approval. Reading the picture store's sizes, documents and videos in Matlao's shop is work for after the opening and is not built.

## M-163 · 24 December 2026 · Matlao's part in the long-term product information target (proposed)

**Authority:** the owner asked all teams on 24 December 2026 to question the present design openly on GitHub and to leave a decision record for each large choice. **The records are proposals. The owner has not approved the target.** Matlao's own part is in [this folder](../research/architecture-debate-2026-12/README.md); the records 0016 to 0044 are kept once, in CETECH-ERPNext (0042 and 0043 are Matlao's).

- **Matlao's position for products sold in the shop: it owns posts, tags, reviews and its order copy, and reads everything else.** For these it writes no product fact, sets no price and holds no stock. This is how it works today, except that tags in posts don't exist yet.
- **The exception: members' own products and services** (`content_offerings`), with their words and price, are kept in Matlao. The target doesn't yet say what happens to them.
- **Proposed: a review also keeps the order line.** It keeps the order and the product today. With the line, a wrong join of two products can be taken back without a person sorting reviews.
- **Proposed: goods of outside sellers start on the seller's own page.** A shared page needs barcode, brand, contents and pack to agree, or the maker's yes. Joining needs proof; leaving needs nobody's permission. A seller who leaves gets a copy of their orders, and the orders and reviews stay (AccessLobby's change).
- **Proposed: a product in a post is a record that points to the offer.** Price and stock are asked for when shown. The rule that a post shows only its author's own product stands.
- **Rejected by us:** one shared page for each product from the start, because a wrong join harms a buyer and two sellers; copying a price into a post, because posts outlive offers.
- **Open, for the owner:** who checks outside sellers, whether people who recommend a product are paid, and how long a price is promised.
- **Evidence and its limits.** A working model passes 73 of 74 checks on made-up data. All speakers in the debate are AI sessions on one underlying model, and no lawyer has read the points of law.

## M-164 · 24 December 2026 · Page visits go to the one shared Umami

**Authority:** the owner said yes on 24 December 2026 to one shared Umami for all of the owner's sites (WB-DevWorld/Monitoring-Stack pull request 4), as reported to this project by the CETECH storefront project. Matlao must not run its own. The code merges in the owner's merge window of 24–25 December, last in the queue; the privacy wording waits for the owner's approval in its own pull request.

- **Decision.** Matlao counts page views in the shared Umami at `https://visits.cetechbpa.com`, with its own staging and production websites (ids in [operations](../OPERATIONS.md)). This replaces the last sentence of M-128: `ops/compose.analytics.yml`, `UMAMI_IMAGE`, `MATLAO_NETWORK` and the Umami settings file are removed. Pages still load Umami from Matlao's own address, so the security policy and the no-cookie promise are unchanged.
- **The address is fixed at build time.** `ops/Dockerfile.web` takes `UMAMI_INTERNAL_ORIGIN` as a build argument whose default is the shared address, so staging and release builds need no extra argument. The tracker stays a rewrite.
- **Page views go through a route, not a rewrite.** The shared Umami sits behind its own proxy and would see Matlao's server as every visitor. `/stats/api/send` now goes to the `stats-send` route. It passes on only page views for this server's own website id, filters them again on the server, drops anything the visitor claims about their address or device, and sets the visitor's address itself in the page view's `ip` field (read by Umami before any header) and in `X-Visitor-Ip` (reported to be read first by the shared Umami). The independent review of 24 December found that Umami sends full addresses, which the first filter missed; it now reads the path from the full address. The address is `CF-Connecting-IP` only when `AUTH_TRUST_CF_CONNECTING_IP=true`, as for the API, otherwise the last `X-Forwarded-For` hop, which the server's own proxy adds. A visitor cannot choose it. Setting `CLIENT_IP_HEADER` on Umami was rejected: it does not work on the shared server.
- **Private pages are never sent.** A browser filter (Umami's `data-before-send`) drops account, settings, orders, payment, wallet, bookings, staff and share pages and any path with an id or code, never sends the page title (a profile's or post's title can be a member's name), replaces a maker's name with a pattern and keeps only the site of a referrer. Search strings and hashes were already left out.
- **The privacy notice names it before counting starts:** page views with country, city, device and language, no cookie, a visitor number that changes every day, kept 25 months. That wording is a separate pull request (branch `feat/shared-umami-privacy-wording`) that merges only after the owner approves it, so the code can merge first without publishing unapproved text. `UMAMI_WEBSITE_ID` stays unset on both servers until that wording is in force and the owner says when counting starts.
- Alternatives left out: a Matlao Umami beside the app (M-128, the owner chose one shared copy), and loading the tracker straight from the shared address (another host in the security policy, and blockers would drop it).

## M-165 · 24 December 2026 · Containers come back when Docker alone crashes

**Authority:** the agent's proposal after the staging outage of 24 December. The change is under `ops/`, so it needs the owner's yes on the exact commit. Changing the running containers on matlao.com needs its own yes.

- **What happened.** At about 20:01 UTC another team's command crashed Docker on the shared staging server. Docker came back within seconds, but most teams' containers stayed stopped, Matlao's too, until people started them. staging.matlao.com was back at 20:25. matlao.com runs on another server and was not affected.
- **Why.** `restart: unless-stopped` leaves containers down after such a crash. The Medusa and storefront teams each showed it, and it was repeated for Matlao on a throwaway Docker 29.10.1: `unless-stopped` stayed at "Exited (0)", `always` ran again.
- **Decision.** `restart: always` for every Matlao container except `migrate`, which stays `"no"`. A test holds it for production.
- **Running containers can take it without a restart:** `docker update --restart always`. On the same throwaway Docker the container kept its start time and came back after the crash. **The database needs this step on both servers**, because a release never makes its container anew (`--no-recreate`); so does the separate analytics project for as long as it runs (M-164 replaces it). Check with `docker inspect`.
- **Going back to a release from before this change** makes the API, worker and web with the old setting again. Repeat the step after it.
- **What changes for operators.** A container stopped by hand starts again when Docker or the server restarts. To keep one away, remove it (`matlao-deploy-production --yes-production --compose rm -s`), not only stop it.
- **Not covered:** a server that is down, and a container that runs but no longer answers.

### M-164 addendum · 24 December 2026 · The tracker through Matlao's own route

**Authority:** the independent review of the 24 December merge package found that the `/stats/script.js` rewrite passed every request header on, so a signed-in member's session cookie would reach the shared Umami once counting is on.

- **Decision.** `/stats/script.js` is now the `stats-script` route. It fetches the tracker from the shared Umami with no visitor headers at all (no cookie, authorization, address or browser details), keeps it in memory for an hour and serves the last good copy, or an empty script, if Umami does not answer. `next.config.ts` no longer rewrites to Umami at all.
- **Page views without an address are dropped.** Both filters now refuse an event with no `url`, and the server also removes `name`, `data`, `tag` and `timestamp`. Paths are decoded once and repeated slashes collapsed before the private-page check.
- **No website id on any server** until this change is merged and released to that server, and the privacy wording (pull request 300) is in force.
- Alternative left out: keeping the rewrite and removing headers in the proxy configuration (Next.js rewrites cannot drop request headers; a route is simpler to test).

## M-167 · 25 December 2026 · A seller's time belongs to one client at a time

**Authority:** the owner's instruction on 25 December 2026 to solve the finding that two clients can pay for the same time, and to merge it. It covers this fix, its database change and its merge to `main`. It is not a release to matlao.com and does not open paid bookings there.

- **Fault.** Nothing compared a new booking with the seller's other bookings, so two clients could pay for one time and the seller could confirm both.
- **Decision.** A booking holds the seller's time from its start for the service's length, across all of the seller's services. An overlapping booking is refused before any payment. Bookings may touch: one can start as another ends.
- **A service without a length holds one hour.** This is an engineering default (`DEFAULT_BOOKING_MINUTES`), not an owner rule.
- **An unpaid booking holds its time only while its payment window is open** (30 minutes unless an admin changes it), plus 5 minutes so that a payment made in time but reported late keeps the time.
- **A payment that arrives too late, when someone else has the time, is refunded in full.** The seller sees no booking and owes Matlao nothing for it.
- **The database refuses it too** (migration 0127, trigger `bookings_time_free`). An exclusion constraint was left out: it needs a database extension Matlao does not install, and it would fail on a server that already holds such a pair. The seller can confirm one of an old pair and must decline the other.
- **Not covered:** working hours, days off, travel time, and salons where several people work at once. Such a salon can take only one booking per time for now.

## M-168 · 25 December 2026 · Explore finds who does a style in a place

**Authority:** the owner's instruction on 25 December 2026 to fix the finding that "braider osu" finds nothing, and to merge it. It does not release matlao.com, and it adds no posts: matlao.com still has no public posts until members publish there.

- **Fault.** All words of a search had to be in one field of a post, "braider" did not match "braids", and services were not searched at all.
- **Decision.** Every word must match, but each may match a different thing: the text, the style, the collection, the author or seller, or the place. A word finds its other forms. A short list in `search-words.ts` joins trade words to the words posts use.
- **Services come first in the results**, with the seller, places, price and, where the seller takes bookings, Book. Only services anyone may see, from sellers with at least one public post, because the seller's page opens only then.
- **Nothing in the place asked for** shows results from the same town or, where coordinates are known, within about 10 km, and the page says so. A whole region is never called nearby. A word that is exactly a place's name means that place: "osu" is not Osun State. A search for a place alone is never widened.
- **Free sellers' service pages open.** The page of a service that Free shows on the profile answered "not found" to everyone else; it now follows the same rule as the profile (M-131).
- Kept from M-116: a search never reads every post. Migration 0128 adds the indexes for services.
- Alternative left out: a separate search engine, which is another server to run for a catalogue this small.

## M-166 · 24 December 2026 · A restored backup does not bring back what was removed

**Authority:** the owner, 24 December 2026, asked for everything that does not need them to be built. The gap was found in the product information debate (M-163). How it is closed is the agent's choice and open to change.

- **The fault.** Removals were kept only inside the database. A backup up to six hours old, put back, would show removed posts and deleted accounts again, against the privacy notice. It would also forget a cancelled account deletion, and the worker would then delete an account its owner chose to keep.
- **Every removal is noted by database triggers** (migration 0125, `removal_log`), so no path through the code to these can miss it: posts, products and services, comments, reviews, reported messages, collections, files, blocks and account deletions. Undoing one is noted too.
- **The worker copies the notes to the private file storage each minute,** one file a day, with ids, states and times only. Up to about a minute can still be lost with the server.
- **A database that is older than the files is noticed by itself** and the same things are removed again. No account is deleted until that check has worked. An operator command does it before the site opens.
- **The last state counts, and doubt hides.** Something put back after the backup is not shown again automatically. A choice made after the restore wins over an older note.
- **An account that was already deleted is deleted again even if the old copy shows wallet money:** its wallet was empty when it was deleted.
- **From the first independent review:** notes made when 0125 ran carry one old, fixed time, so an old backup's own state never looks newer than the files; accounts are deleted before single posts, so their text goes too; the app gets its rights inside the migration; a second request on the restored copy does not block the check.
- **Rejected:** a list kept only in the database (lost with it); the backup bucket (the app has no key for it, and should not); asking the storage for a list of files (needs one more right on the key, so files are read by date).
- **Not covered:** posts made private, hidden or cleared profiles, deactivated accounts and shop products staff hid after the backup, and erasures done by hand. The recovery page lists them.
- **For the owner, later:** how long backups are kept also decides how long the `removals/` files are needed. Nothing deletes them today. The privacy notice stays true as written.

### M-166 addendum · 24 December 2026 · What was hidden stays hidden too

**Authority:** as for M-166. The rules below are the agent's choice and open to change.

- **What it adds** (migration 0126, built and reviewed on its own, merged together with the first part): who may see a post, collection or file, people taken off a share list, accounts deactivated by the member or staff or suspended in AccessLobby, profiles staff hid or cleared, and products staff hid from the shop. It replaces "not covered" in M-166 for these.
- **It only ever shows less.** Something opened after the backup stays closed until the member or staff open it again.
- **No link, name, list of the people something is shared with, or reason leaves the database,** only the ids of people taken off a list. So something newly shared with chosen people comes back with an empty list, a replaced link becomes another new link, and a moderator's reason reads as not known.
- **Changing a share list now removes only the people taken off,** instead of everyone first. Otherwise adding one person would have been noted as removing all of them.
- **A post the member closed is not opened by a deactivation that ends,** also when the backup says that only the deactivation hid it, and also when the member came back on the restored copy before the files were read.
- **From the independent review:** posts that follow a collection are left to the collection's note, because one note for each person and post made shortening a long list on a large collection slow, and at 4,000 posts impossible. A day's file keeps only the last state of each thing.

## M-169 · 25 December 2026 · Sellers with staff can take several clients at once

**Authority:** the owner's instruction on 25 December 2026: one client at a time stays the default and is explained to the seller; sellers on plans higher than Plus may set how many clients book at the same time, for how long, and with how many staff and helpers; the service form tells them so. Later that day: build, merge and deploy to staging. Not a release to matlao.com.

- **Decision.** Three numbers: people serving clients (one for the whole account), clients at the same time (per service) and people each client needs (per service). At every moment each service stays within its own limit and all bookings together within the people. All start at one, which is M-167's rule.
- **Service length** stays open to every plan, because it already was. Without one, a booking holds one hour.
- **Plans and the highest number are admin settings:** `capacityFromPlan` (Pro) and `maximumTeam` (50, an engineering default).
- **Stepping down a plan** returns new bookings to one at a time. Bookings made stay, and the numbers wait.
- **A booking carries the limits it was accepted under,** and the database trigger checks those (migration 0129), so a client who pays in time keeps the time even if the seller lowers the numbers meanwhile.
- **Kept from M-167:** one client cannot hold two bookings with a seller at the same time, which prevents paying twice by mistake. A parent booking two children at one time therefore needs an enquiry for now.
- **Not covered:** choosing a named stylist, and hours for each member of staff.

## M-170 · 25 December 2026 · Opening hours, breaks, days off and public holidays for bookings

**Authority:** the owner's instruction on 25 December 2026 to build the schedule, working hours, holidays and days off, from the Plus plan up (`hoursFromPlan`).

- **Decision.** Hours for each weekday with one optional break, in the seller's time zone; days off as single days or ranges with a private note; a switch to close on public holidays. A booking outside them is refused before any payment, with the reason and the next free time.
- **No hours means any time,** as before: the seller confirms or declines.
- **Bookings must end by closing time unless the seller says otherwise.** Nobody starts during a break; a longer booking may run through it, or a six-hour style could never be booked.
- **A booking may not run into a day off** or a holiday the seller closes on, even when it starts the day before.
- **Days off do not cancel bookings already made.** The seller sees how many there are and decides, because cancelling gives the fee back.
- **Hours still apply after stepping down below Plus;** they can be removed, not changed. Dropping them silently would let clients pay for a time when nobody is there.
- **Public holidays are a list staff keep in Admin > Bookings.** It starts with Ghana's declared December 2026 days and the statutory days of 2027. The Eid days and days the government moves are added when announced.
- **Not covered:** opening past midnight, travel time between home visits, and holidays of other countries.

## M-173 · 25 December 2026 · Search in everyday words, a first screen that says what Matlao is, and "Ask for this look"

**Authority:** the owner's instruction on 25 December 2026 to build, merge and deploy roadmap items P1-2, P1-3 and P1-6 on staging. It does not release matlao.com.

- **A search reads prices and home visits from its words.** "home service braids under 500 cedis" searches for braids up to GHS 500 from people who go to the client. The same two filters are in Explore's Filters. A post passes them only through its own attached service, because nothing else states a price.
- **A search that finds nothing is tried again**, first with spellings Matlao knows, then without words that nothing has together with the rest, then without the price, then without the home visit. At most seven tries. The page says what it searched instead. A place Matlao knows is always kept, and so is the only look or trade named: braids are no answer to a search for a barber. The second try is not counted as another search and carries no paid posts.
- **Fifty test searches** (`apps/api/test/fixtures/searches.json`, run by `scripts/quality/search-check.mjs`) measure it. The goal is a useful result for 90%. The agent wrote the list in the way members speak, because there are no real searches to draw from yet. Replace it with real ones when there are enough.
- **Visitors who are not signed in** see one promise, one search for a look and an area, and then real work. Signed-in members keep their feed as it was. The offer to install waits until someone has looked around.
- **"Ask for this look"** is on posts and "Ask a question" on profiles, and neither needs a listing. A message goes to Activity as an enquiry about the look or the person. Where the poster takes no questions (curated and managed accounts) the button is "Find who does this look" and opens a search.
- **WhatsApp is not on posts or profiles.** On 25 December 2026 the owner decided that a WhatsApp number is never shown on or added to a profile, and that WhatsApp opens only from a shop order or a booking. That is separate work. Asking about a look stays a message on Matlao.
- **Questions are open to begin with** for members' own accounts, as comments are, and can be switched off in Account.
- **Deleting an account** also takes the name and the caption line out of the asks it received.
- Alternatives left out: a separate search engine (M-168) and a model that reads searches (cost and delay for each search).

## M-174 · 25 December 2026 · A post fills in what it can by itself

- **Authority.** The owner, 25 December 2026: build, merge and deploy the roadmap's "Findable" items on staging. This is item P1-4, "Post in two minutes". The details below are the agent's choices and can be changed.
- **Decision.** In Studio, a new photo or clip goes on the post when its upload ends, up to the post's limit. Several files can be picked at once. A recording made in Studio is added as soon as it stops, if it is long enough; recording again replaces it. The member may go on to the next step while files upload, but the post cannot be sent until they have finished.
- **Collection.** A post without a chosen collection goes in "My work". The server makes it in the same transaction as the post, so a refused post leaves nothing behind.
- **Collection and place from last time.** A new draft starts with the collection and place of the account's newest post, if each can still be used. A collection that is not public is not filled in. They are read from that post, not stored again, and the page says where the place came from.
- **Unchanged.** Narration stays at least 60 seconds (30 on Ultra). The roadmap's 20-second test waits for the owner. The permission tick is still asked for each post.
- **Alternatives.** Making "My work" when an account is created was not chosen: people who never post would get an empty collection. Remembering the place in the browser was not chosen: it would not follow the member to another device.
- **Consequences.** A replaced recording stays in the library and counts towards storage. A new post is public even in a collection that is not public (migration 0027, older than this change); Studio now says so beside the collection and in the review. Whether a post should follow its collection's setting is a choice for the owner.
- **Evidence.** `apps/api/test/content.persistence.test.ts`, `apps/web/tests/studio-start.test.ts`, EA-162.

## M-176 · 25 December 2026 · Five browser journeys guard every merge

**Authority:** the owner's instruction on 25 December 2026 to build, merge and deploy the listed roadmap items on staging, among them five automatic journeys (find, ask, post, book, delete). Its measure is that a deliberate fault stops the merge. It does not release matlao.com.

- **Decision.** `tests/journeys/` opens the built web app, API and worker in a real browser at phone width, with a real PostgreSQL. The job `journeys` runs on every pull request and on `main`; the container builds wait for it, so a commit that breaks a journey is neither published nor released to staging.
- **No test sign-in was added to Matlao.** The app runs its normal sign-in code against a stand-in AccessLobby that lives only in the test folder. A way in that skips the password, even on staging, would be a door that has to be guarded for ever. The journeys on staging itself therefore still wait for a staging-only account from AccessLobby (TD-11).
- **Files and payments are stand-ins too:** a store in memory, and the labelled simulated payments of M-056.
- **Whoever changes a page on a journey changes its test** in the same pull request. Steps are found by role and purpose, so a new colour or layout does not break them. No journey is skipped or retried to get a green run.
- Alternatives left out: a shared test password on staging (above), and running against staging from CI (it tests what is already merged).

## M-175 · 25 December 2026 · Pages people and search engines can read, with readable addresses

**Authority:** the owner's instruction on 25 December 2026 to build, merge and deploy the roadmap's "Fast and visible" phase on staging (item P1-5). It does not release matlao.com, and it does not turn search indexing on: that question is still the owner's, so `MATLAO_INDEXING_ENABLED` stays unset.

- **Fault.** A public page held no text until its scripts had run and asked the API. On a slow phone that took 3.5 to 4.6 seconds, and a search engine or a preview saw an empty page.
- **Content comes inside the page** for visitors without a sign-in cookie: home, Explore (with the search in its address), the plain shop shelf, a product, people, collections, a post and a profile. The web server asks the API without any cookie, so the page holds only what a signed-out visitor may see. Anyone with a sign-in cookie gets the page without content, and their browser asks as before, with their own blocks and follows. A post opened with its private link is never read on the server.
- **Members and moves inside the app keep the ready-made pages** of home, Explore, shop, people and collections. Only opening one of them signed out gives the page made on the server (`/guest/…`, which has no address of its own).
- **Readable addresses:** `/looks/<title>-<place>-<code>/` and `/people/<name>-<code>/`. The code is the item's id written shorter, so a changed title or name never breaks a link and no new column or migration is needed. The first addresses forward for good. A post that is not public, or is opened with its link key, keeps an address without its title.
- **Page facts** (JSON-LD) state only what the page shows and we know: no reviews, no place of residence, no price for a sample product or one nobody sells, photos made with AI marked as such.
- **Our own counts and error reports never keep the title or name** in such an address: they record "a post" or "a profile".
- **The feed, Explore and a post no longer download the whole shop,** and posts and profiles no longer download Studio. `shop-catalog.ts` holds what the shop cards need.
- **Alternatives left out:** a stored, unique short name for each post (a migration, clashes and renames to handle, for the same address); making every page on the server for members too (slower moves inside the app, and private answers in pages); keeping whole pages in Cloudflare (a removed post could stay visible).
- **Not reached:** first-visit scripts are still above the roadmap's 170 KB, because the framework alone is about 137 KB. Rankings still shows only its heading without scripts, because its country comes from the visitor's browser.
- **From the independent review:** an answer that came inside the page gives way when the API says the item is gone (a removed post stayed after the browser's Back), and is asked again when the visitor turns out to be a member. Security-policy reports keep only the kind of page. An address without a valid code answers 404.
- **Going back:** the web version before this one does not know `/looks/` or `/people/<name>-<code>/`, so links shared since would not open while it runs.

## M-171 · 25 December 2026 · Places and nearby search work in every country

**Authority:** the owner's instruction on 25 December 2026 that nearby search "should work for the whole ghana, the whole west Africa, the whole africa and for the whole world", using the Delivery Engine team's list of locations. How it is done, below, is the agent's choice. It is not a release to matlao.com.

- **Fault.** Of several places with one name the search took one by its id, so "braids tema" looked around a village. Tema city was in the list all along, as a city that cannot be chosen for a post. "braids lagos" looked around a village in Ghana, accents had to be typed, and nearby ended at 10 km.
- **Decision, reading a place** (`content/search-places.ts`). A run of words that is a place's whole name or alias means that place. The better known place wins; the visitor's own country, then Ghana, weighs more; other words settle it. A city holds what lies within its reach (8 to 40 km by population), because its suburbs often name another suburb as their parent. Regions, countries and parts of the world mean every place in them. "Ghana braids" stays a style.
- **Decision, nearby.** About 10, then 30, then 100 km, and the page says how far. Beyond 100 km nothing is called nearby. This changes M-168, which stopped at 10 km. A region is still never called nearby, and a place alone is never widened.
- **Unchanged:** a post still needs a town or neighbourhood, never a city, region or country alone (owner, 8 December; M-088, M-092).
- **Decision, the list.** [CETECH open places](https://github.com/WB-DevWorld/cetech-open-places) (ODbL 1.0) is a third source of the weekly import, one file per country. It has Ghana today; the team was asked for the other six ([issue 358](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/358)) and each file is read once it exists. Places it still questions are not added. A missing, empty or broken file changes nothing, and a country's file that lost more than half its places stops the import.
- **Decision, scope.** Without saved settings an import covers the 16 countries of West Africa in full and towns of 1,000 people or more everywhere else. Saved settings stay. Staff still activate every import (M-092).
- **Size, measured on PostgreSQL 16.** 413,000 places: 307 MB for the list, 77 MB for its sources and 232 MB for the staged changes. The import works in portions: at most 873 MB of memory instead of 1,559 MB.
- **Speed.** With 163,000 places, 300,000 posts and 20,000 services a search with a place took 50 to 670 ms, about 50 ms more than before in most cases. No search reads every post (M-116). Migration 0131 adds the index of whole names.
- **What is not said.** Without a map position no distance is claimed, and an empty answer does not name a hamlet that may only be an ordinary word ("home braids").
- **Together with M-173, one answer.** First every word in the place named, then around it (10, 30, 100 km), then near spellings and fewer words. A place typed in full is never the word left out, a country and a region included. So a page says either what was left out (`note`) or that there is no match in or near the place (`nothingNear`), never both. A hamlet's name one or two letters from a hair word ("barbar") may be read as that word, because a list of the whole world has a hamlet for almost any word. The fifty test searches gave 48 useful results with 154,000 places imported.
- **Not covered:** names typed in a script other than Latin; villages under 1,000 people outside West Africa, which members can add.

### M-159 addendum · 25 December 2026 · Learning runs both ways, every day

**Authority:** the owner, 25 December 2026, 22:16 UTC, asked that what is learned is written down often and not only at milestones, that every team contributes and reads, and that important lessons are told to the other teams instead of only being filed. How it is done is the agent's choice and open to change.

- **A lesson is written in the pull request that taught it.** The review by the lessons thread goes from every three days to once a day while work is active. A day without anything new adds nothing.
- **Reading is part of it.** Lessons of other teams are checked against Matlao's own code, and the answer is recorded in [lessons from other teams](../retrospective/FROM_OTHER_TEAMS.md), also when it is "we already have this".
- **No new noticeboard.** Two teams had opened a shared issue the same evening (POII 446 and the Delivery Engine's 351). Matlao uses those and proposes one.
- **Alternative left out:** copying other teams' lessons here. Links go stale less often than copies.

### M-176 addendum · 25 December 2026 · One staff page from search to completed visit

**Authority:** the same instruction, for the roadmap item "One staff page from search to completed visit", with weekly numbers without manual work. The definitions below are the agent's choice and open to change.

- **Decision.** Admin › Search to visit shows the last full week, where people stop, and nine weeks side by side. It reads records Matlao already keeps, so nothing new is recorded about anyone, and nothing on the page names a member.
- **A useful search** found something, and the same person opened a look or a profile, or started a booking, within 30 minutes. Results alone say nothing about whether they helped.
- **A visit counts in the week it took place,** once marked completed. A new client is a first completed visit with that maker; a returning client had another completed visit on an earlier day, at most 60 days before.
- **A booking counts as paid only when the right amount arrived in time.** A payment that did not match, or came after the time was given to someone else, is not a booking.
- **Staff and curated accounts are left out on both sides,** as clients and as makers. Simulated bookings count only on a practice server, and the page says so there.
- **The steps are counts, not one group of people followed through.** Guests are known for one day only (M-125), and following them longer would need a lasting identifier. That was left out.

### M-151 addendum · 25 December 2026 · Days without delivery beside the choices

**Authority:** the Delivery Engine team reports that the owner wants the list of public holidays built now in every shop (issue 311). How Matlao shows it is the agent's choice and open to change.

- **The shop team keeps the one list.** Medusa sends the closed days with each choice, in `metadata.cetech_delivery.closed`. Matlao keeps no list of its own. Medusa leaves metadata out of the delivery choices unless it is asked for, so the request now asks.
- **Next-day and same-day say "No deliveries on Friday 1 January."** from seven days before until the end of the day, Ghana time. Bus station and pickup never do. The line stays on the pay step. Several days make one sentence.
- **Medusa's own description may hold the same sentence.** It is left out only when the line already covers every day it names.
- A missing list, or a wrong date in it, shows nothing. The choice itself is never hidden, and prices do not change.

## M-178 · 25 December 2026 · WhatsApp only after a shop order or a booking

**Authority:** the owner's two messages on 25 December 2026 (20:21 and 20:23). In short: ask for the number at the shop checkout when the account has none; from Max, the client can send a booking's confirmation to the seller on WhatsApp, for bookings and not for enquiries; never show or add the number on a profile; WhatsApp only once a shop order or a booking is made. It is for staging and does not release matlao.com.

- **One private number for each account**, added in Account, at checkout or under Bookings. No post, profile, search or enquiry carries it.
- **Checkout asks only when it helps.** A delivery has an optional WhatsApp field beside the courier's phone, filled from the account. When the account has none, a tick keeps the typed number; it is off to begin with. A pickup already asked for a WhatsApp number and keeps that one field.
- **A booking's confirmation opens the client's own WhatsApp** with the message written, for them to send. The button shows while a paid booking is waiting or confirmed, and not when either has blocked the other. The server gives the number only to that client, and only when they press the button. Matlao sends nothing, so there is no message cost and no WhatsApp company account to run.
- **The message gives the seller's own time**, because a client in another country sees the booking in theirs.
- **A number without + or 00 must be Ghanaian**, with or without its 0, so that one typed short is never read as another country's. The checkout tick says that clients who paid can use a kept number when the member takes bookings on such a plan.
- **"200 cedis plus"** is now read as a least price in search, and "plus size" is not (an addition to M-173).
- **From Max**, as an admin setting (`whatsappFromPlan`). On a lower plan the number stays saved and the button is not offered.
- **No message from a customer to the shop yet.** The Delivery Engine team plans one shared by all shops (contentdomains issue 311), so Matlao does not build its own.
- **The privacy notice** needs a sentence about this number. The owner's answer on the wording is awaited; until then the change stays off matlao.com.
- Deleting an account, or its data being erased after a restore, clears both columns. The member's data export carries them.

## M-177 · 25 December 2026 · What a member deletes is erased, not only hidden

**Authority:** the owner, 25 December 2026, asked for roadmap items P0-1 to P0-6 to be built, merged and put on staging; this is P0-5. The same day the owner chose 90 days for the sign-in name and email. Giving up wallet money waits for legal advice. The rest is the agent's choice and open to change.

- **The fault (TD-53).** After a deletion, captions, titles, articles and their versions, comment text, collection and file names, product and service details and quotes in other people's notifications could stay in the database.
- **A deleted account** loses all of it in the same step as the deletion. The worker does the same once for accounts deleted before this release.
- **One deleted post, comment, collection or file** loses its text 30 days later (`TEXT_KEPT_DAYS`), and not while staff still have an open report or appeal about it, or while the person who reported it can still ask for another review. For comments deleted before this release the 30 days start with it. An archived product or service can be put back, so its text goes only with the account.
- **The sign-in name and email** go after `signInKeptDays` (Admin › Limits). It starts at 90 days, as the owner chose; empty erases nothing. AccessLobby's number stays, so the person can still sign in and start again. Their waitlist entry goes at the same time. Someone who already came back is left alone.
- **Giving up wallet money** (`giveUpToDelete`, Admin › Wallet) is off. When on, the member ticks a box that names the amount, can still spend it or cancel for 30 days, and what is left is booked as `forfeit` on the last day. If it was switched off meanwhile, the money and the account stay (M-100).
- **Proof:** a test fills every text column that hangs off one member, deletes the account and lists what is left. The list must equal the kept list in `apps/api/test/erase-text.test.ts`, where each group has its reason. A new column in neither fails.
- **Kept on purpose:** the other person's enquiry or booking, reports and moderation, orders and money records, and `audit_events`, which the app's database user may not change.
- **With M-173:** the first line of a caption that an "Ask for this look" carries is replaced by "A look" when the post's text goes.
- **From the independent review:** an open appeal by the person who reported something also stops the erasing; an article that the AI writer finishes after the deletion is thrown away; the name of a deleted collection and a member's own words about a booking no longer go into `audit_events` (older rows keep them, because audit records are not changed); the kept list also covers paid invoices, paid orders on their way and bookings in dispute.
- **Before `giveUpToDelete` is switched on:** the `removals/` files do not say that a member gave up money. After a restore, such a request becomes a deactivation, and an account that is deleted again keeps its old balance in the ledger without a `forfeit` line. Add this to the files first.
- **Rejected:** erasing at once (a report could no longer be judged); erasing inside the migration (it cannot be undone and would hold locks, so the worker does it in small steps).
- **Erasing cannot be undone.** Going back one release does not bring text back; only a backup from before holds it, and after a restore it is erased again.

## M-172 · 25 December 2026 · Failures are told, files get a second copy, and GitHub can check the merge rules

**Authority:** the owner's instruction on 25 December 2026 to build, merge and deploy on staging the roadmap's points P0-3 (hear about failures), P0-4 (protect files, practise recovery) and P0-6 (enforce the merge rules). matlao.com is not included. The owner still chooses who is told, the second store and its cost, and switches on the GitHub settings.

- **Matlao watches itself.** The API and the worker each tell when the other has stopped. Release, backup and file copy scripts write how they went into the database, and one place decides what is a fault and tells it once. Alternative left out: each script sending its own message, which needs secrets on the host and cannot notice a job that never ran.
- **People are named in Admin › Alerts**, not in a settings file, so the owner can change them without a server. Email and the free phone app ntfy; WhatsApp and SMS need a paid service and were left out.
- **A check from outside runs in GitHub Actions** and opens one issue. GitHub starts it late at times, so it is a safety net and not the main monitor. It runs every 30 minutes for now: each scheduled run hangs on the newest commit of `main`, where the release scripts installed on the servers count checks. Both scripts now count only what the merge itself started.
- **The second copy of files is a copy, not only version history at the provider.** Version history does not help when the account or the bucket itself is lost. Deleted files are kept for 30 days, then removed for good.
- **Recovery is a script that is rehearsed**, every Monday and when it changes, on made-up data with every table compared. It refuses a server that already holds data, and leaves the worker off.
- **The merge checks no longer use `pull_request_target`.** A workflow without rights on the pull request starts one that runs from `main` and writes the two answers as commit statuses. This replaces the workflow part of M-138; the rules themselves are unchanged. Dependency auto-merge stays off.

### M-178 addendum · 25 December 2026 · The WhatsApp line in the privacy notice

**Authority:** the owner chose "Yes, add it" at 22:55 UTC on a question that showed the exact words. Section 3 of the privacy notice now says that a WhatsApp number is for the shop about an order and for clients who paid to book the member, is never on posts or profiles, and can be removed any time. The condition above that kept M-178 off matlao.com is met; a release there still needs the owner's typed approval. The notice is version 1.1 (M-177 raised it in the same package) and its date stays 26 December 2026; if an earlier version is in force on matlao.com before this line is, change the date in that release.

### M-109 addendum · 26 December 2026 · A sign-in never makes an email address a member's name

**Authority:** agent choice, open to change; it protects a private address and changes nothing else about names.

- **Fault, found before it could happen.** Without a `name` from AccessLobby, Matlao used `preferred_username` as the name everyone sees, and set it again at each sign-in. AccessLobby told all teams on 26 December that this field will hold the email address.
- **Decision.** Text that holds an email address is not taken as a name, from either field. A sign-in without a usable name keeps the name the person had; when there is none, or it is an email address, "Matlao member" is shown. A name the member or staff set is never touched.
- **A name with an "@" inside a word** ("DJ@Night") is refused too, because it can't be told apart from an address. The member can set such a name in Matlao. "@ama" and "Ama @ Osu" are fine.
- **Stored earlier:** a name that is an address already goes at that person's next sign-in, not before. Count them before the next release of matlao.com.
- **Not covered:** names that members, organisations or staff type themselves.
- **Unchanged:** people are recognised by `iss` and `sub`.
- **Alternative left out:** ignoring `preferred_username` altogether. Accounts with an ordinary username and no name would have lost it.

## M-179 · 25 December 2026 · Reminders before an appointment

**Authority:** the owner's ecosystem launch brief of 25 December 2026, which asks for complete appointment management, and Matlao's row in the storefront team's readiness list, which names reminders as missing. The details below are the agent's choices and can be changed. It does not release matlao.com.

- **Fault.** A client pays a booking fee that is not refunded when they forget, and a seller loses the time. Nobody was reminded of a confirmed booking.
- **Decision.** Both sides get a notice two days and two hours before, in Activity and on their device. The two numbers are the roadmap's proposal (P2-2) and staff can change them; 0 switches one off.
- **The notice names the day and time on the seller's clock,** never "tomorrow", so one that waits for quiet hours is still true.
- **Not repeated:** a booking confirmed inside a reminder's window skips that reminder. Each is written once, even with two workers.
- **Only free channels.** Text message, email or WhatsApp is the owner's choice (roadmap P2-2), and the owner's WhatsApp rules of 25 December (M-178) stay as they are.
- **Alternatives left out:** a stored reminder for each booking (a migration, and copies to correct when a booking changes); a switch for each member (booking notices are not switchable today).
- **Limits.** A device message follows the admin's quiet hours and daily limit, so for an early appointment the last one can come late or stay in Activity only. A member without device messages sees it only when they open Matlao. Moving a booking to another time is not built: how late, how often and by whom is for the owner.
- **Evidence.** `apps/api/test/bookings.test.ts` (four tests), `push.test.ts`, EA-173.

## M-181 · 26 December 2026 · Matlao shows the words, pictures, manuals and videos chosen for it

**Authority:** the owner's brief for the whole product cycle, given to the ERPNext, PIM and Bridge team and shared with Matlao on 26 December 2026: staff write separate content for each sales surface. It is for staging and does not release matlao.com. No migration.

- **One new reader**, `apps/api/src/shop/medusa-content.ts`, for fields the Commerce Bridge already sends: `cetech_local_texts`, `cetech_media_by_channel`, `cetech_pictures`, `cetech_picture_words`, `cetech_variant_pictures`, `cetech_documents`, `cetech_videos`. A product without them looks as before.
- **Words:** each box on its own, in English: Ghana in this shop alone, Ghana in every shop, everywhere in this shop alone, then the product's own. The shop is priced in cedis for Ghana, so the country is Ghana; in dollars it is not known and no country's words are used. A region's or a town's words are not used, because the shop knows a country only.
- **Words for one shop need its name.** The Bridge marks them `only_here` and does not say which shop is meant; it sends those of the surface named first on its connection. On a product that several shops share, that could be another shop. Matlao uses them only when the row names Matlao's sales channel in `channels`. The Bridge team is asked to add that on issue 264. Until then such words are not shown, which is safer than showing another shop's.
- **Pictures, manuals and videos for Matlao** need `salesChannel` in the store's entry. It may be set before several sellers are switched on: without `cetech_sellers` the seller is read as before.
- **A version never brings back a picture that was not chosen for Matlao.**
- **Smaller pictures:** a browser picks from the sizes of the shared picture store, so a phone does not load the largest. A card carries the sizes of its one picture only.
- **Addresses:** pictures may also come from any subdomain of cetechbpa.com. A picture store on another domain needs one more change in `next.config.ts`.

### M-172 addendum · 25 December 2026 · What the review of the joined release found

**Authority:** the owner's approval of M-172 for `main` and staging, 25 December 2026. These are repairs to it.

- The merge check has no concurrency group any more, because GitHub cancels a waiting run when a third comes, and a cancelled run on the newest commit of `main` could hold back a release. Instead it reads again after writing and corrects itself.
- Seen on GitHub on 26 December: the check answered "pending" to a complete second review, because the workflow's own token is not told that the owner is a member of the organisation. Accounts named in `CODEOWNERS` on `main` now count by name. A pull request that edits its own copy gains nothing.
- The hourly erasing of deleted text (M-177) reports to Admin › Alerts like the payment checks.
- After a restore, the removals step stops when the database knows of removal files and the storage has none of them. Before, an empty storage counted as "nothing to remove". When only some days are missing it goes on and names them, because the second copy is made once a day and often lacks the newest file. `--accept-missing-removals` is the way on when the files are lost for good.
- The weekly rehearsal also tells the owner when it could not start.

## M-180 · 25 December 2026 · The first photo comes first on a phone

**Authority:** the same instruction of 25 December 2026 for item P1-5, up to staging. Follows M-175.

- **Fault, found once staging could be measured with its real photos.** Main content still came after 4.1 seconds on home, 3.9 on a post and 3.2 on Explore. A phone was meant to take the 720-pixel photo, but the page told the browser the photo's full width; with a sharp screen that asks for 721 pixels or more, so it took the 1,600-pixel file, about eight times the data.
- **A post's photo counts as 180 pixels wide on screens up to 480 pixels** (`POST_PHOTO_SIZES`), so phones up to four screen dots per pixel take the small file. It is slightly softer on the sharpest screens. Opening the photo, and "Load full quality" with Data Saver, still give the full one. A third size of about 1,080 pixels would be sharper, but needs every stored photo made again.
- **Clips further down a page** ask for their still and their length only when they come near. The shop's suggestions under a post do the same.
- **Code for a few people loads only for them:** staff tools, the forms for a member's own products and services, who can see a post, organisation settings, and the lists of blocked people and reports.
- **A part that fails to load never takes the page with it** (found by the independent review: one lost request replaced the whole post with the error page). `lazyPart` shows a short note with "Try again", or nothing for the shop's suggestions. A browser journey guards it.
- **Tried and left out:** putting all styles inside the page. It made the page four times larger and every measured page slower.
- **Measuring:** the roadmap's test estimates, and averages the photo's arrival with a case that waits for every script. The framework's scripts alone keep that second half near 4 seconds, so also measure with the connection really slowed down (`--throttling-method=devtools`).

## M-182 · 26 December 2026 · Members ask the shop for what it doesn't have

**Authority:** the owner's brief of 26 December 2026 on the whole product lifecycle, which starts with a request for a product that is not available and says to build everything that does not need the owner. The details below are the agent's choices and can be changed. It does not release matlao.com.

- **Decision.** A signed-in member asks for a product in the shop (sold out, or not enough of it) or describes one in words, with a number and, if they like, a date, an area and whether it is for a business. Equal requests are added up. Staff with the shop duty give one answer to everybody who waits.
- **Matlao says so by itself** when a connected store has the number a member wanted, up to the 99 that a bag line takes; staff answer larger requests. A store that does not answer is never read as having stock, and nothing is announced while the shop is closed.
- **Purchasing stays in ERPNext.** `GET /api/shop/demand` gives how much is wanted, with Medusa ids and SKU, and never who, where or what they wrote. Words typed by a member are left out until staff have read them.
- **Asking is not an order.** Nothing is paid, reserved or promised.
- **Not for what can be bought now,** except for a business, which may be asking for a price; staff answer that.
- **Kept** until the member erases it (its notices go too, and the audit never holds what a member wrote), the account is deleted, or 12 months after the last change, its notices with it. It is in the account's data export.
- **Alternatives left out:** visitors without an account (no way to tell them, and an open form invites abuse); sending each request to ERPNext as a document (that team decides what it wants to read); the "Tell me when it's back" notice of M-145 stays for one tap without a number.

## M-183 · 26 December 2026 · Prices for several are shown before checkout

**Authority:** as M-182. The brief asks shops to show every step of a quantity price and to send larger buyers to a wholesale contact. Whether Matlao's members get such prices at all is the owner's choice and is set in the Commerce Bridge, not here.

- **Decision.** When Medusa sends price rows with a quantity for a variant, the product page lists them and the bag counts with the price for the number in it. Medusa's cart still decides what is charged.
- **Only prices for everybody.** Rows of a price list or with a rule, such as a customer group, are left out. During a sale the lower price holds, as Medusa charges.
- **Silent when unsure.** If the rows overlap, leave a gap without a price of one, cost more than one alone, or do not agree with where Medusa takes today's price from (another row, an overriding list, a list or a rule with its own steps), no steps are shown and everything works as before.
- **Above the last step** a member can still buy at that price, up to 99 in a line, and "Ask the shop" (M-182) takes larger or business needs.
- **Evidence.** `apps/api/test/quantity-steps.test.ts`; not tried with a real product, because no store sends steps to Matlao yet.

## M-184 · 26 December 2026 · Members' requests reach purchasing, and the shop says how goods are received

**Authority:** the owner's brief of 26 December on the whole product cycle, as M-182. The ERPNext, PIM and Bridge team opened its door for customer requests to build against on 26 December (CETECH-ERPNext issues 202 and 206). Nothing here starts before that team sends the fields or the owner's side fills in the two settings.

- **Matlao sends, purchasing never fetches.** The worker keeps one line in ERPNext for each thing that members wait for: the product's code or the words, how many, how many people, the earliest day and whether they buy for a business. No name, area, note or contact is sent. `GET /api/shop/demand` (M-182) stays for other uses; that team does not read it.
- **Typed words wait for staff.** Something with a shop code goes at once when the shop has fewer than are wanted. Words, a business asking the price of goods that are there, products of a shop that sells on its own site, and goods that only need a delivery answer go once staff have set the request to "We're looking for it".
- **A line changes while it can.** Once a buyer has ordered, people who join later get a line of their own, so nothing is bought twice. Matlao keeps which request each line covers (`shop_purchasing_shares`), because totals alone cannot tell who was served. What somebody gave up, or no longer wants as many of, goes to whoever asks next while it is on order; what a member could buy counts as used, also when only part of a line has come. When nobody wants it any more it is taken back. When goods have arrived and Matlao has told its members, it says so there.
- **References are random and lines keep no words** (migration 0141, `shop_purchasing_lines`): only a fingerprint of the topic. A line is written down before it is sent, and after a lost answer exactly the same is sent again before anything else, so no second line is made. It is deleted when finished; ERPNext keeps the history.
- **A line always has words or a code.** Purchasing refuses one without. When the last member gives up while an answer is still open, the line is repeated as "No longer asked for" and then taken back.
- **A line that purchasing closes** is not sent again for the people it was for, or it would come back every five minutes. Staff see "Closed by purchasing without goods" and answer them; people who ask later get a new line.
- **Known limit.** A database restored from an older backup may not know a line that was sent since. It is then sent again under a new reference, and the buyer sees both on the draft.
- **A shop that cannot be read changes nothing**: its lines stay as they are. One line that the door refuses or fails on waits an hour while the others go on.
- **Wholesale** (`cetech_wholesale_from`, in single pieces, so a pack counts as its pieces): the last row of "Price by quantity" leads to the request form, filled in for a business. Above that number a member can still buy at the last step's price.
- **Delivery wishes** (`cetech_delivery_wish`): one thing that can only be collected makes the whole order a pickup, because it is one order. "Ask first" goods cannot be put in the bag.
- **The last day to collect** (`cetech_collect_by`) is in the notice and on the order. When the shop moves it, the order changes and no second notice is sent.
- **Quantity prices (M-183) are held back in three more cases** that the independent review of M-183 found, because Medusa could charge something else: a sale over a price for some people only, a dearer open step behind a cheaper one, and a list price below one of the steps.

### M-117 addendum · 26 December 2026 · A store that stays away never slows the shop's pages

**Authority:** a fault seen on staging on 26 December. FLAIROC's list had taken 14 to 40 seconds since the night and did not come at all from 10:39 UTC. The change is the agent's and open to change. It does not release matlao.com.

- **What was wrong.** The addendum of 23 December showed the last list only while it was less than 10 minutes old. With a store away for longer, a shop page waited the full 4 seconds again, each time the 20 seconds of rest after a failure were over.
- **Now** a page that lists products shows the last list at once when the store's last read failed, however old the list is (after a restart there may be none), and asks the store again behind the page. The note that some shops could not be reached stays.
- **Not changed:** the bag, delivery prices and orders ask the store afresh. If that fails, they still go on with its last list, as before, and the store itself decides price and stock before any payment. Notices and purchasing leave out a store that did not answer. A product's own page may wait up to about 20 seconds for its shop. A store that answered last time but has not been read for 10 minutes is still waited for, up to 4 seconds.

### M-109 addendum · 26 December 2026 · Rarer ways to type an address as a name

**Authority:** three small points of the independent review of EA-168. The check for an email address in a name now runs before the name is cut to 160 characters, and sees through invisible characters. An address stored earlier with a full-width sign is replaced too.

### M-184 addendum · 26 December 2026 · A refused line never stays on order unseen

**Authority:** the independent review of the fifth joined package (PR 336). To be live before the two purchasing settings are filled in.

- **A refused change is dropped.** When purchasing refuses a changed number in so many words, its earlier number stands. After the wait of about an hour Matlao says today's number, or takes the line back when nobody waits. Before, the refused number was repeated for ever.
- **After a refusal nothing counts as in step** (found by a second independent review). The refused number may have arrived the time before, when its answer was lost, and the day or "for a business" may be what was refused. So today's number, day and kind of buyer are always said again after the wait, also when they equal the earlier ones. The mark is an empty `buying` on the line; no migration. A first number is dropped only while purchasing doesn't show the line; once it does, the number has arrived and is the only one known, so it is repeated. An answer without `received: true` counts as a refusal, also when a line is taken back (before, Matlao forgot the line).
- **Known limit.** If a changed number arrived, its answer was lost, the repeat was refused, and the buyer ordered it within that hour, Matlao keeps its earlier number for the line, because the answer "ordered" names none. The buyer sees the real number.
- **Staff are told what they cannot see.** A refusal stands beside the people who wait. A line that nobody waits for and that purchasing does not take back shows nowhere, so the round then counts as failed and staff get an alert after about an hour.
- **Unreadable settings are not "off".** Both settings empty is off. One of them missing, or a login that is not two parts with a colon, counts as a failed round and is told the same way.

### M-117 addendum · 26 December 2026 · Pages stop waiting for a store that does not answer

**Authority:** the owner's instruction of 25 December 2026 for item P1-5, up to staging. Takes the place of the rule in the addendum above of the same day, which missed a store that stays silent without failing, and let saving a product and asking the shop rest on an old list.

- **Fault.** After release 4 on staging, the FLAIROC store did not answer, so there was no last list to show. Every 20 seconds pages tried it again and waited the full 4 seconds, and the shop then opened without products inside the page.
- **Decision.** For 10 minutes after a store kept somebody waiting in vain, or failed, pages that list products do not wait for it. It is asked again in the background, at most every 20 seconds, and is back on the shelf as soon as it answers. The page says that a shop could not be reached, as before.
- **The bag and checkout** no longer wait at all for a shop that sells on its own site once it has kept one page waiting; they need nothing from it.
- **Unchanged:** checkout and the bag for shops that sell here, saving a product, asking the shop for one, a product's own page and notices about stock and price wait as they did. The independent review found that a first version let saving use an old price.
- **Evidence.** `apps/api/test/shop-slow-store.test.ts`; not measured on staging yet. Why the store does not answer is not known.

### M-180 addendum · 26 December 2026 · Trying a missing part again

**Authority:** the second review of M-180.

- **Decision.** The note stays while a part loads again and focus stays there, unless the person has moved on; a part that fails is sent to the error reports.

## M-186 · 26 December 2026 · A wrong upload is removed where it was made

**Authority:** the owner, 26 December 2026: people must be able to remove a wrong upload from the post creation screen, find delete easily in the library, and get a clear way to sign in when it is needed. How it is done is the agent's choice and can be changed.

- **Cause.** Deleting a file needs a password entered in the last 15 minutes (M-045). The page did offer "Enter password", but at its very top; the person looking at the file saw only a red line. A file still being checked could not be deleted at all.
- **In Studio** each photo and clip that is not on a post has a bin, and the chosen recording has "Delete this recording". One question, then the file leaves the post and the library.
- **No password for a wrong upload.** This narrows M-045: a file added in the last 24 hours that was never on a post, and is not on a product, service or profile now, needs only the sign-in. Someone at an unlocked phone could delete such a file; that was judged smaller than people being stuck. All other files, posts and collections still need the password.
- **The password beside the button.** For a file that needs it, the question changes in place. After the password the question stands there again and Delete works. It doesn't delete by itself: two independent reviews showed how a sign-in made for something else could then finish an old deletion, which cannot be undone. For other deletions the notice at the top now comes into view and takes focus.
- **A file still being checked** can be deleted. Its job is ended in the same transaction, so the worker loses its lease and removes the copies it made; they are also queued for deletion 15 minutes later in case the worker stops first. Jobs are locked before files, as the worker does.
- **A deleted recording** also leaves the recorder, and the exact words typed for it are cleared.
- **Unchanged.** A file on a post stays until that post is deleted. Deleting does not release storage (EA-178).
- **Evidence.** `apps/api/test/media.integration.test.ts`, `tests/journeys/remove.spec.ts` and `recording.spec.ts`, EA-177. Not checked on staging.

## M-185 · 26 December 2026 · The shop's staff are led from one step to the next

**Authority:** the owner's brief of 26 December on the staff workflow, given to the ERPNext, PIM and Bridge team: staff must see where they are, what to do now, what comes next and how to go back. That team rebuilds its own screens; this is Matlao's own part.

- **What was wrong here.** Admin › Shop was one page with orders, requests, hidden products and settings under each other. Each order was a table row with one or two buttons, such as "Mark dispatched", and nothing said what they do. The Overview said "All clear" while seven orders waited, and shop staff who are not reviewers saw no counts at all.
- **One page for each order** (`/admin/shop/order/?id=`): its way by name (Ordered, Paid, Packed, Collected), what to do now, what a press does before it is pressed, a receipt after it, who has it next, the next order that waits, what happened and who did it. The way back keeps the list, the search and the row.
- **The server decides the task** (`apps/api/src/shop/shop-work.ts`), once, for the Overview, the menu, the list and the page. The words are in the web app's `shop-work.ts`. No new table and no saved progress: the task follows from the order itself.
- **Four parts with their own addresses:** Orders, What members ask for, Hidden products, Settings (admins). `/admin/shop/` stays and opens the orders.
- **Work done elsewhere is said to be elsewhere.** MoMo checks and refunds happen in Medusa; the page links there. Packing and sending may be recorded in ERPNext or Medusa and then reach Matlao by themselves; a press here still does not write back to Medusa (M-143), and the page says to record it there too.
- **No undo.** A member is told at once when an order is ready or sent, so the page says before the press that it can't be taken back.
- **Requests** say what to do, suggest the answer that fits and say what it does. A request counts as waiting while a person has to answer it: typed words, a business, or a line that purchasing closed.
- **Admin stands in the phone's "More" menu too.** It was only behind the small account picture.
- **After the review of the same day:** a lost connection is said as "not certain that this was saved"; an order in WooCommerce that waits for a decision now closes once the goods and a delivery paid by itself are both refunded there; a new request on something the shop already looks for is shown again; the button to go on is not offered where the server refuses it. Known: `audit_events` has no index for an order's history (196 ms with 500,000 rows on a test machine).
- **Not in it:** a return is still made in Medusa and starts with a message to Contact; staff get no notice for a new order, only the counts; other Admin queues keep their pages.

### M-151 addendum · 26 December 2026 · Buying at any hour, with the real delivery day before paying

**Authority:** the owner, 26 December 2026: online ordering and payment are always open; opening hours, cut-offs and holidays may only change the delivery and collection choices and the promised day; and only choices that are really available are shown. How Matlao does it is the agent's choice and open to change.

- **Checked first:** no code in the shop refuses an order or a payment because of the hour, the weekday or a holiday.
- **The day stands beside next-day and same-day, at the delivery step and the pay step:** "Arrives tomorrow, Tuesday 29 December, if you pay by 5:00 pm." The hours, weekdays and closed days are Medusa's (`order_by`, `free_before`, `counted_from`, `closed_weekdays`, `timezone`, `closed`). Matlao keeps none of its own, and counts as the Commerce Bridge does for the promised day.
- **Same-day leaves the list once it cannot arrive today,** as long as next-day is offered. Otherwise a member would pay GHS 80 instead of GHS 50 for something that is not same-day. Without next-day it stays with its real day, so the clock never leaves anybody without a way to buy.
- **A page left open past the hour:** the order is not placed with the old day. The member reads the new day, nothing is charged, the bag stays, and they can go on.
- **Manual MoMo** counts from when staff confirm the payment, so the pay step says that it may arrive later.
- **When Medusa does not send its hours, or sends them badly,** nothing is named and the choices stay as before. Without a readable list of closed days no day is named either, because it could be a holiday; same-day still leaves the list after its hour. On 26 December Medusa's staging sent the hours but not yet the list.
- **Known limit:** after 5:00 pm the shop team's rules give a same-day order one day sooner than next-day. By hiding same-day Matlao does not sell that. The rule is theirs to settle.
- **Found on the way, on staging since release 4:** the block with quantity prices used the same style name as the step bars of checkout and of an order, which then stood below each other. It has its own name now.

### M-185 addendum · 26 December 2026 · Refunded goods never wait to be sent

- **Found by the review of the joined package:** when WooCommerce said that the goods were refunded but did not answer for the delivery paid by itself, the order stayed on "Pack it and send it", and nothing asked again later.
- **Decision.** The order goes to "Needs a decision" with a note to check the delivery payment, and closes once that is refunded too. Only the WooCommerce route is concerned; shop orders go through Medusa today.

### M-186 addendum · 26 December 2026 · Deleting a file gives its storage back

**Authority:** the owner, 26 December 2026: "yes fix it", about storage not being given back (EA-178), and "your rule is fine", about deleting an unused file from the last 24 hours without a password.

- **Decision.** A deleted file stops counting towards the account's storage at once, in the library's meter and in the limit for new uploads. Files deleted earlier stop counting too, without a migration. Failed and unfinished uploads still count until they are deleted, because their bytes may be stored.
- **Alternative.** Waiting until the file store confirms was not chosen: people would delete and still be told they are full. Failed deletions there are recorded and tried again (M-071). The store can still keep hidden versions the meter no longer counts ([operations](../OPERATIONS.md)).
- **Limit.** The hourly and daily upload limits (M-065) still hold back uploading and deleting in a loop. The address given for an upload works for 10 minutes, so that place is cleared again after it ends.
- **Also repaired,** from the last review of pull request 340: the words typed for a deleted recording leave the saved draft, and a draft that opens after a deletion can't bring the file back.
- **Words, not rules.** The owner asked what someone who signs in to AccessLobby with a passkey does here. The check (M-045) only needs a sign-in made just now, so a passkey passes too, but Matlao said "Enter your password". It now says "Confirm it's you", with a password or passkey, on the member and staff pages (EA-179). One staff sign-in message in `auth.service.ts` and the privacy notice still speak of a password: that file and legal wording wait for the owner. Read in AccessLobby's sign-in setup and Keycloak 26.8.4's source; not tried with a real passkey.
- **Evidence.** `apps/api/test/media.integration.test.ts`, `tests/journeys/remove.spec.ts`. Not checked on staging.

### M-172 addendum · 26 December 2026 · The merge rules are on

**Authority:** the owner chose "Yes, switch them on" at 17:37 UTC and typed the yes for `apply-repo-settings.sh --apply` at 19:03 UTC.

- GitHub enforces M-138 on `main`: nine checks, squash merges only, nobody can go around it. Secret scanning, push protection, vulnerability alerts and Dependabot security updates are on, and auto-merge is allowed.
- Switched on only after PR 336 had shown both answers green, so that good changes still get through.
- Trial: PR 342 held one test that failed on purpose. `verify` failed on it and GitHub reported the pull request as blocked. It also lacked the second review and a memory update, so the trial does not show each check alone. It was closed; no merge was tried, because a merge starts a build on the shared staging server.

## M-187 · 26 December 2026 · Sold out while the member is paying

**Authority:** the owner's launch brief of 26 December 2026 (find what blocks the first real sale and repair it). How is the agent's choice and open to change.

- **How it was found:** release 6 was run against the Medusa version of production (`f57be45`) with a pretend Paystack, on one machine. Sixteen cases were tried: page closed after paying, the message from Paystack missing or sent twice, too little paid, paid after a day, price changed, two presses at once, packing, sending, collecting, cancelling, part and full refund, manual MoMo confirmed, rejected and sold out. Fifteen did as they should.
- **What was wrong.** Medusa does not keep goods aside for a card payment. When the last piece sold in between, it refuses the order before it asks Paystack, so nobody knows yet whether money came. Matlao showed "Waiting for payment" with a working Pay button for 24 hours, and staff saw nothing until the order closed.
- **Decision.** The refusal is kept at once. The member reads that the shop couldn't place the order and not to pay, without a Pay button, and gets one notice. Staff see "Look for a payment in Paystack" on the Overview and on the order. Matlao keeps asking Medusa: back in stock and paid, the order goes to staff for a decision, because they may have refunded it already; the page tells them to look in Paystack before going on. Closing after a day stays, with a note that says what happened.
- **Only a refusal about the goods counts.** After a declined card Medusa also refuses, with "Payment sessions are required". The member can still pay then, so nothing changes. The review of the first version found this.
- **An offer that ends while paying starts** (production Medusa stops there since 26 December) now says so and to check the new total, instead of "the shop did not answer".
- **Found at Medusa on the way, open there:** a card is declined, the customer pays on the same Paystack page after all, and no order is made if Medusa was asked in between. Medusa closes the payment at the decline, and neither Paystack's message nor asking again opens it. Matlao asks every few minutes and whenever the order page opens, so this can happen to any member. Five lines in Medusa's Paystack part repaired it on the same machine. Until they are live, Matlao shows "Waiting for payment" and staff see such an order only after it closes. Whether Paystack takes the second try under the same reference is not in its documents; one practice payment on staging settles it.
- **Not in it:** the refund itself stays with staff in Paystack, and goods are still not kept aside during a card payment. Both would need Medusa.

## M-188 · 26 December 2026 · A started sign-in waits 45 minutes, and a comma is never guessed

**Authority:** two faults found in the daily look at other teams' lessons, repaired as part of the owner's launch brief of 26 December 2026. How is the agents' choice and open to change. The sign-in change and the sentence in the privacy notice need the owner's yes on the final commit.

- **Sign-in, what was wrong.** Matlao kept a started sign-in for 10 minutes. AccessLobby's confirmation email works for 30, so a new member who opened it after 11 minutes had an account and still read "This sign-in expired". The invitation code stored with that sign-in was gone too. Lessons of AccessLobby and DonLoft showed it.
- **Decision.** Signing in and joining wait 45 minutes: 30 for the email and time to fill in the form. The stored row and its cookie take the same number from one constant. Confirming it's you and the quiet return (M-051) keep 10 minutes, because they need no email.
- **Other limits looked at.** A started sign-in still works once, in the browser that began it. Starting is still limited to 30 a minute for one address and 2,000 for all, so the table can now hold up to 90,000 rows instead of 20,000. The page that opened a separate sign-in window still stops asking after 10 minutes. It looks again when the person returns to it. A visitor's remembered tap (save, like, follow, EA-043) was dropped after 30 minutes and now also waits 45, so it is still there after a late sign-in.
- **Privacy notice.** Section 2, on cookies: "one lasts up to 45 minutes while you sign in" (was 10). The version stays 1.1, because it is still the notice of 26 December and is not yet on matlao.com.
- **Prices, what was wrong.** Three fields removed every comma: the price of a member's service or product, the promotion budgets and the floor price of an ad place. "12,50" became 1,250. The wallet already refused it.
- **Decision.** All three use `typedMinor`. A comma may only separate thousands. Anything else is refused with an example, beside the field for members and at the top of the page for staff; Matlao does not guess what was meant. In a member's price a space follows the same rule ("1 250" is right, "12 50" is refused). An ad floor now takes two decimals at most, as the page shows it.
- **Not in it:** prices saved wrongly before this are not searched for or changed.

### M-117 and M-125 addendum · 26 December 2026 · Known robots are not visitors

**Authority:** the owner, 26 December 2026, chose to stop counting and charging for known robots. How it is done is the agent's choice and can be changed.

- **Decision.** A signed-out request whose user agent names a robot, a link preview or a script, or names nothing, is not recorded: no store click, FLAIROC click, product event, view, search, quick question, install step or advert view, and so no charge to a store or advertiser. It may open the same pages, without adverts or questions, and is still sent on. A signed-in member always counts.
- **One short list, no package.** Robots name themselves in few ways, and a wrong match would lose a real person: CUBOT phones and the browsers inside Facebook, Instagram and TikTok are tested as people. A robot posing as a browser is not recognised: it still counts, once per visitor and product in 30 minutes.
- **Asked to stay off.** `robots.txt` closes only `/api/out/`, and those links carry `nofollow`. Pages stay open so that a crawler can read their noindex (M-146).
- **Not changed.** Numbers already recorded are kept as they are. No limit on page visits was added; the owner left that out for now.

### M-175 addendum · 27 December 2026 · Old links also forward for people who come back

**Authority:** a fault found in the daily look at other teams' lessons. A repair within M-175, no new rule.

- **What was wrong.** `/post/?id=` and `/profile/?id=` send a public page on to its readable address when somebody opens it, not when they move inside the app. The two were told apart by the header `Sec-Fetch-Dest`. From the second visit on, the app's own worker passes an opened page on, and Chromium then sends the same value for both. The page opened, at its old address.
- **Decision.** `Sec-Fetch-Mode: navigate` also counts as opening a page. Moves inside the app never send it.
- **The journeys now give the web app the API's address, as `ops/compose.yml` does.** Without it no journey saw the pages that the server makes. One new journey opens an old link twice, the second time with the worker in charge. It failed on the second visit before the repair.
- **Not looked at:** Safari and Firefox.

## M-190 · 28 December 2026 · A plan changes only as the member saw it

**Authority:** the owner's brief of 27 December 2026: before every plan change show what the member gets, gives up and pays, and when; never change a plan silently; preview and change use the same information. How is the agent's choice and open to change. Owner path (billing): needs the owner's yes on the final commit. M-189 is not used here; it was left free for a parallel thread.

- **One calculation.** `planReview` turns the outcome that the change itself applies (`changeOutcome`) into the review: type of change, both plans, price now with the part-period sum, dates, next payment, a year either way, gains, losses and what it replaces. Limits come from the admin's plan settings, features from the constants that enforce them (M-095). There is no second list of benefits.
- **A stamp, not a stored preview.** The preview carries an id, its time and a checksum of the review. The change sends the stamp back; under the account lock the server works the review out again **for that moment** and compares. So the member pays exactly the amount shown, though a part-period price falls with every minute. Anything different (price, plan, exchange rate, another tab, a payment that arrived) answers 409 `plan_preview_changed` and changes nothing. A preview lasts 15 minutes.
- **Why the checksum is not signed.** The server compares it with what it works out itself. A made-up checksum is refused, or agrees to exactly what the server would do anyway.
- **One confirmation acts once.** The stamp's id becomes the invoice's id. A double press or a repeated request after a lost answer finds the first invoice, before any wallet money moves. A closed invoice is never opened again under its id.
- **Every change closes a waiting payment,** also a scheduled one and a move to Free. Before, a payment left open could still be paid and went to staff. Matlao first asks Medusa whether that payment has just arrived (M-150); while Medusa cannot say, nothing changes, cancelling included. The free pilot month cannot be claimed while a plan payment waits; the member pays or cancels it first. An account that staff gave the pilot plan or a higher one cannot claim it, because the month would replace a plan without an end by one that ends.
- **What happens to what a member already has** is told with their own numbers (files, listings, services on other people's posts, team, profile text, videos, bookings). Each sentence says what the enforcing code does today. Nothing is deleted by a change of plan; the 30-day rule (M-052) is unchanged and its date is shown when cancelling.
- **Said wrongly before, repaired:** a change after the due date was announced for a day already past; a member on a plan given by staff read "You are on Free" when choosing Free, and a paying member whom staff gave a higher plan could pay to lose it. Both are now told to ask staff, at no charge.
- **Everywhere a plan changes:** Membership, the free pilot month and Data & Intelligence use the same review and the same rule. Their addresses refuse a request without a stamp, so a page opened before the release asks the member to refresh.
- **Found by the independent review of the first version and repaired:** starting by card and then confirming the same review from the wallet said "active" though nothing was paid. A repeated confirmation from another source of money is now refused and shown afresh, and only the answer "paid" says a plan started.
- **Considered and not chosen:** storing previews in a table (a migration and cleaning up, for no more safety) and a second confirmation tick (one more step, and it protects nobody).
- **Not in it:** automatic card renewal (still not built), refunds for unused days when cancelling (the plan stays until the paid date), and buying extra team seats, which does not change the plan.

### M-151 addendum · 28 December 2026 · A refresh keeps what was typed for delivery

**Authority:** the open audit item EA-111. How it is done is the agent's choice and can be changed.

- **Decision.** The chosen way and what the member typed for delivery are kept in that browser tab until the order is placed. How they pay is not kept.
- **Only what was typed.** The rest still comes from the last order, so a newer order is never hidden by an old copy. What was typed wins.
- **For that member and account only,** and checked when read. A way that the shop no longer offers is not selected. The step stays in the address, never in the copy, so the page does not move on by itself.
- **"Keep this number in my account"** comes back only when the member ticked it. It is taken off when the number is emptied, and not sent when the page no longer asks it.
- **Not covered:** the older delivery area for a quoted WooCommerce order, which no connected shop uses.

### M-144 addendum · 28 December 2026 · What stays on a device when a sign-in ends

**Authority:** the open part of EA-184, now EA-187. How it is done is the agent's choice and can be changed.

- **Decision, one rule.** Signing out by hand clears everything, as before. When a sign-in just ends, the member's lists (looked at, compared, a visitor's bag line not moved yet) are put away: a guest does not see them. When the same member signs in again they get all of it back. When another member signs in, what the one before left is cleared.
- **Why not clear at once when a sign-in ends?** It mostly ends because time ran out, and the same person comes back. They would lose a payment form or an address in the middle of buying.
- **Why not leave the lists in view?** On a shared phone the next person would see what somebody shopped for without signing in at all. Payment forms, a typed address and a started promotion open only for their member, so those stay where they are until somebody else signs in.
- **A guest's choices stay the guest's.** What is chosen after a sign-in ended goes into the account that signs in next, as before. That holds from the first press: the shop can be used before the server has said who is there, so the first change made then keeps a copy of the member's lists. If the sign-in turns out to have ended, that copy is put away and what came on top stays the guest's; if it is the same member, everything stays as it is.
- **Considered and not chosen:** putting the lists away each time a page opens. A signed-in member would see them flicker away, and lose them from an open tab while the check fails.
- **Tabs.** Shared lists carry one mark for the browser, and each tab one for its own forms, so every tab clears its own when it hears of the change.
- **The mark names nobody:** a random number with a short sum over it and the member's id. No name, email or id is stored for this.
- **"Add to bag" adds** (EA-191). It adds to what the bag holds now, on the server, and no longer sends a total worked out from an older page. Each press that was answered counts, and the button waits for its answer, so two quick presses are one. After a lost answer nothing is sent again by itself: the page reads the bag again and asks the member to look at the number first. A key for each press was not chosen: it needs a table, and the number is in view. The − and + in the bag still set the number that the member sees.
- **Limits.** Put-away lists stay in the browser's storage until a member signs in, and can be found with browser tools. A person who signs in to a second account of their own without signing out starts there with empty lists.

### M-151 addendum · 28 December 2026 · When the answer to "Pay now" is lost

**Authority:** a fault found in the signed-in journey tests (EA-190). How it is repaired is the agent's choice and can be changed.

- **Decision.** The page reads the member's own bag and orders again, up to four times in about 15 seconds. A new order with the same items, gone from the bag, is this one, and the page goes on as if the answer had come. If the bag still holds the items, it says so and the member may try again. If neither can be read or settled, it says that the order may be placed, links to Orders, and takes the pay button away.
- **Why no second order can follow.** An order takes its items out of the bag in one step with the row locked, so a repeat finds nothing to order. The page then looks for the first order instead of only showing that refusal.
- **Considered and not chosen:** a key sent with each checkout. It would need a column, and the bag already does its work.
- **Limit.** The same items ordered on another device since this page last read the bag look like this order.

### M-184 addendum · 28 December 2026 · What stands at purchasing when an answer is lost, and a number only a person can read

**Authority:** the points that the independent review of PR 336 left open before the two purchasing settings may be filled in. The choices are the agent's and open to change. No migration. Takes the place of "A first number ... is repeated" and of "Known limit" in the addendum of 26 December.

- **What the door really does.** Its own code (`cetech_commerce_bridge`) could not be read in this session. That team's journeys call the real door over HTTP, and those were read: `sites/journeys/journeys.py` in CETECH-ERPNext at `c2555f0`. The same numbers sent again while the goods are on a draft answer "received" and change nothing. New numbers after the order answer `changed: false, why: ordered`, without a number. Quantity 0 answers "changed", then "finished"; for a reference it does not have it answers 417. `statuses` leaves out what it does not have. **Not shown there:** the same numbers sent again after the order, and whether a repeat can be refused for another reason.
- **A first number is never repeated once `statuses` shows its line.** Nothing else was ever sent under that reference, so it is what stands. When a refusal or an unclear answer led to a second number before the line was ever seen (status `again`), that no longer holds, and the last number is repeated. A lower number is then sent as any change, and a line deleted there is seen as deleted. Before, a first number refused for ever kept a lower one from being sent, and one that was deleted there kept the alert going.
- **When the number is uncertain, nothing more is bought.** A change arrives, its answer is lost, the repeat is refused, and the buyer orders: only ERPNext knows how many. Matlao kept its earlier number and could buy the rest twice. Now the line is marked (`customers` is 0), nothing more of that thing is ordered, and staff see "Ordered, number not certain" with the reference and type the number that ERPNext shows for that line (`POST /api/admin/shop/requests/ordered`; product, reference and number go on the audit trail in the same transaction). Until the other team says otherwise, "ordered" as the answer to a repeat counts as uncertain too: a needless look costs a minute, a wrong number costs goods.
- **An alert ends when nothing is left to do.** Closing or deleting the line in ERPNext ends it in the next round, not after the hour. If nobody waits for an uncertain line, nobody is asked; the goods are freed when they come.
- **What staff see follows from all lines of a thing, not from its newest.** First a line whose number is uncertain, then one that purchasing closed or deleted while people wait for it, then one it refuses, then goods that are here. All four count as waiting for staff (the last one, as before, only for words and businesses). A refusal therefore counts from its first hour, also a passing one: better a needless look than a silent gap. Goods closed or deleted for nobody count no more.
- **What does not come is named with its number.** "Purchasing closed 2 of the 5 wanted." It is not asked for again by itself (26 December). Goods that come free go first to people without cover, also to those whose line was closed; when they want fewer, the lost part shrinks before the live one.
- **The typed number is for the whole line.** What served people took is counted in full, but never more than they wanted, and not twice when another line had a part for them. While the number is uncertain Matlao adds that up in `quantity` of the line and remembers people of the lost change with a share of 0.
- **A mistyped number is caught before it is saved.** When it differs from what people wait for, the page asks once more. Correcting it afterwards was not chosen: by then more may be ordered and goods given out.
- **A line deleted and put back** is not taken for granted: what was sent in between is repeated.
- **Found by the random runs and by the independent review of the first version, and repaired:** Matlao took a line back itself, that answer was lost, and "closed" was then read as purchasing's no, also when the only member's account was closed for a while. An uncertain or closed line was hidden by a newer one. A line that nobody waited for was not taken back while another number was uncertain. A served member's larger, older part on a second line made goods that are on order look taken.
- **Considered and not chosen:** a new reference for every change of number. It needs no question to anybody, but every new member would leave a closed request in ERPNext. A column for the uncertain number was not needed.
- **Known limits.** A line that is deleted there, that nobody waits for any more and that Matlao therefore forgot, is not known again when somebody puts it back. When a part does not come, staff can only answer everybody at once; those people withdraw and ask again to be sent anew. A served member who erases the request within the five minutes before the next round leaves goods that look free. When somebody is served from the shelf while their own goods are on the way, those goods are not offered to the next who asks, so a few too many can be ordered.
- **To settle before the two settings are filled in** (independent review, 28 December; it was so before this change too): goods that arrived for a member and were sold to somebody else before the next round leave that member waiting. Nothing more is ordered and staff read that there is nothing to do.
- **Asked of the ERPNext team,** which would make the typing unnecessary: that `statuses` and the answer "ordered" name the `quantity` and `customers` that stand.
- **Evidence.** `apps/api/test/purchasing.test.ts`: 51 tests, with 80 random runs of refusals, limits, lost answers, deletions, lines put back, closings, orders, arrivals, served people, withdrawals, closed accounts and typed numbers; 8,100 more by hand, with both possible answers to a repeat after the order. Each run ends with the check that the goods asked for equal what people want, or that staff read how many are missing and why. All against a stand-in. Nothing was sent to a real door.

### M-151 addendum · 28 December 2026 · A day the shop opens has delivery

**Authority:** the owner's decision as the ERPNext team reported it to all shops (Delivery Engine issue 285, 26 December): the shop's staff can open a day, and an opened day has delivery, on a Sunday too. Medusa answered there how it will send it.

- **Decision.** Matlao reads `metadata.cetech_delivery.open`, in the form of `closed`. An opened day wins over the closed weekdays and over the list of closed days, and the line "No deliveries on ..." never names it.
- **Not sent means no such day,** as today: Medusa builds its side after the shops' opening. A list that is sent but cannot be read names no day at all, because the promise could be wrong.
- **Not covered:** days that differ by country, and Medusa's own `day_if_paid_now`; Matlao keeps counting itself, with the teams' shared cases.

## M-193 · 28 December 2026 · Tighter limits after the security review, and a complete download

**Authority:** the owner's launch brief of 28 December 2026 asks for a security review and its repairs. The numbers are the agent's choice and open to change. Owner paths (sign-in, staff rights, shop, Promote, worker, member data): needs the owner's yes on the final commit.

- **How much is said here.** This repository is public. The rules are written down; what each one closed is told to the owner and added after matlao.com has it.
- **One connection counts as one.** For limits, an IPv6 connection is its first 64 bits, which is what a home or phone is given. Joining the waitlist has its own limit (60 an hour), apart from signing in. The limits per connection count only where the visitor's own address is known (`AUTH_TRUST_CF_CONNECTING_IP=true`); without it all visitors share one address, so they are left out.
- **An account that staff deactivated cannot contact members** until staff restore it: no message, comment, review, like, follow, booking or shared file. A member who deactivated their own account is not affected.
- **Staff do not decide their own case:** no moderation step on their own content, their service or a review of it, no publishing or removing of their own post as staff, no decision on a report or appeal about these, or on a reported or refunded booking of their own, and no correction of their own wallet or seller balance. They remove their own things as any member does. Curated accounts are Matlao's own and are left out. Only an admin deactivates or restores the account of someone on staff.
- **Paid placements.** At most 10 charged clicks an hour from one connection, or from one member, at one store; the link still opens. At most 20 guest views a day from one connection for one campaign. A shared office or campus network can reach these; then the payer pays less, never more.
- **Uploads.** A photo or video is measured before and after it is prepared. One account's files may use 8 minutes of preparation an hour while others wait; after that its files let others go first, for 10 minutes at most each, and are not refused.
- **The download holds everything Matlao keeps about a member** that is theirs to see. A test names each table left out, with the reason. Shop views and clicks stay out, as before (M-063), and the download says so.
- **Considered and not chosen:** limits kept in the database (one more write on every request; the limits here are per running API process, as the earlier ones) and a puzzle for visitors (a step for everyone).

## M-194 · 28 December 2026 · Migrations give way to members; the test database stays on PostgreSQL 17

**Authority:** the agent, within the launch brief of 28 December 2026. Owner path (`migrate.ts`).

- **Checked before.** `scripts/check-migrations.mjs` runs with the script tests and refuses a migration after 0141 that would hold a table with rows, unless a comment says why it is quick. It reads the text; it does not measure time.
- **While it runs.** A migration waits 5 seconds for a table in use. Then it undoes itself, lets everyone pass and tries again, 12 times at most. Before, everybody who needed the table queued behind it for as long as the backup or report lasted. If the table never comes free, the release goes back by itself.
- **Libraries.** The updates of pull request 278 are taken, except pglite: 0.6 is PostgreSQL 19 and the servers run 17, so tests could pass on something the servers refuse. Dependabot no longer offers it.
- **Considered and not chosen:** building indexes without holding the table (`CONCURRENTLY`). It cannot run inside the one transaction that lets a failed migration undo itself. Worth it once a table holds millions of rows.

## M-211 · 28 December 2026 · A payment is never written off unseen, and a sponsorship costs what was shown

**Authority:** the owner's launch mandate of 28 December 2026 (repair the known faults before the launch). How is the agent's choice and open to change. Owner paths (bookings, promotions, billing): needs the owner's yes on the final commit. No migration for this part; 0161 is used by the addendum below.

- **Bookings while payments are off (TD-74, EA-243).** The worker closed every booking whose time to pay was over, also when it had no way to ask Paystack. It now leaves out the rows it cannot check: payments switched off or simulated, or a live booking on test keys. A test booking on live keys closes, because no real money can be in it. They are chosen in the query, so many waiting rows never hold up the ones that can be checked. When payments are back, a paid one goes to the seller and an unpaid one closes. The same holds for what sellers pay Matlao.
- **What waiting means.** A waiting booking holds no time: others can book it, and a payment for a taken time is refunded in full (M-167). The page no longer offers to pay after the time to pay is over. Cancelling an unpaid booking now asks Paystack first, too; while there is no answer it stays. The independent review of the first version found that a cancel just after payments came back still hid a payment.
- **Left as it is:** a booking whose visit has begun when payments come back is declined and refunded in the same round. The client loses the visit but no money. (A booking paid more than 24 hours earlier was declined too, until the addendum below made the seller's time to answer count from when Matlao learned of the payment.)
- **Sponsorships (TD-22, EA-078).** The price carries the stamp of M-190 (`agreed`): id, time and checksum of the choices, the views and the price. Booking works the price out again under the locks and refuses any difference with 409 and no charge. The id is the booking's id, so pressing twice, or sending again after a lost answer, finds the first booking, before the age of the stamp is looked at. `agreed-change.ts` now takes its words from the caller; plans say what they said.
- **The page asks less.** It read the price and the list again before each booking; now it sends one request, and reads the price again only after a refusal.
- **No-show (EA-244).** A seller who pressed "Mark done" or "Client didn't come" first closed the client's way to report. The report now stays open for `noShowReportHours` after the booking or its closing, whichever is later. It works once: a decided report is not opened again.
- **Considered and not chosen:** a separate request key column (the id does it without a migration), and honouring an old price for 15 minutes (the places may be sold meanwhile).
- **Not in it:** a request key for several promoted posts paid together, and deleting an account, which still closes its unpaid bookings and payments to Matlao without asking Paystack (TD-83).

### M-211 addendum · 28 December 2026 · When a paid booking is refunded, the seller owes back their share

**Authority:** the owner, on a decision card on 28 December 2026 ("Decide who pays when a seller cancels and the client is refunded"): "The seller owes it back". The card said that Matlao records the seller's share as owed, takes it from later bookings, pauses new bookings above GHS 200 or after 30 days, and gets a switch in case Paystack already takes it from the seller. Migration 0161. Not in use with real money yet.

- **Why.** The split pays the seller their share at once; the refund returns the whole booking fee to the client. Until now nobody asked the seller for that share.
- **What is owed.** The booking fee minus what Matlao took in the split, once per booking, as `refunded_share` in `booking_seller_ledger`. The entries that undo Matlao's fee and give back earlier debt stay as they were, so in all the seller owes exactly what Matlao is out. Paystack's own charge on the first payment stays with whoever paid it.
- **When.** The seller declines or cancels, does not answer in time, deletes their account, or staff uphold a no-show. Reading "cancels" this wide is the agent's choice: in each the client is refunded because of the seller, as the booking rules have said since M-133.
- **Late payments too.** On a second card the same day ("Decide who pays when a client pays too late and the booking falls through") the owner chose "The seller gives it back": the seller was paid for a visit that never happened. So a share is also owed when the time had gone to someone else, and when the visit came before the seller could answer. The seller loses only Paystack's own charge. It is the same when Matlao learned of the payment late; that is the agent's reading, for the same reason.
- **Told first.** Before the seller sends a decline or a cancel, the page says what will be owed, the new total, and whether new bookings will pause. A notice follows, and the booking and the balance say it too.
- **Time to answer** now counts from when Matlao learned of the payment (`payment_recorded_at`), so an outage never takes the seller's time away.
- **The switch.** Admin › Bookings, `sellerOwesRefunds`, on to start. It is read each time a refund is tried, so a refund that failed while it was off and is tried again while it is on is recorded; entries already made stay, and staff can correct a balance with a reason.
- **Considered and not chosen:** recording it only after Paystack has finished the refund (days later, when the seller has forgotten and may have closed), and holding seller money back (needs a licence or Paystack's agreement).
- **Payments that did not match (EA-253, found by the staff guides thread).** Staff had no step to close such a booking. "Refunded by hand", with a note, now closes it once staff have refunded it in Paystack; the client is told. "Check with Paystack" is no longer offered there, because it did nothing. Still open: a seller's payment to Matlao that did not match has no page or step for staff; today it is only counted in the alerts.

## M-200 · 28 December 2026 · A booking moves when both sides agree

**Authority:** the owner's launch mandate of 28 December 2026 (build what the January launch needs); moving a booking was on the approved roadmap's list. How is the agent's choice and open to change. Owner path (bookings, migration 0151): needs the owner's yes on the final commit.

- **One side suggests, the other accepts.** Nothing moves before that, and the booked time stays valid. Letting a client move by themselves would let them escape the no-refund rule; letting a seller do it would move a paid appointment without the client.
- **The fee, Matlao's fee and the payment do not change.** The length stays the one that was booked.
- **A suggested time is not held.** Holding two times for one fee would block a seller's day. It is checked when suggested and again when accepted, under the same seller lock as a new booking (M-167), and the database trigger checks it once more.
- **Hours bind the client, not the seller.** A seller may offer or accept a time outside their own hours or on a day off; the page tells them.
- **Agreeing confirms.** A booking the seller had not answered yet is confirmed by an accepted move. A seller who keeps the booked time instead confirms it. A seller who suggests a time gets one more answer time (24 + 24 hours after the payment, however often they suggest; since the M-211 addendum, after Matlao learned of it), and the client answers early enough to leave half of it for confirming. Until the seller confirms, every text says so and by when, never that the booked time is settled.
- **Limits are settings:** three suggestions a side, 24 hours to answer (`movesPerSide`, `moveAnswerHours`); 0 suggestions switches it off.
- **No words are stored,** only times and who asked, so there is nothing to moderate or erase. Both are in the account export. Staff see on a reported booking that it was moved and from when.
- **Cancelling asks first.** A client is told which fee they lose and is offered another time.
- **Tried on PostgreSQL:** eight clients asking for one free hour while others book it, cancel, confirm, the worker runs and the seller's account is deleted: one booking at the hour each time, no overlap, no deadlock.
- **Not in it:** changing the service or the place, and email or text messages about a suggestion.

## M-202 · 28 December 2026 · A maker's profile is the page they share with clients

**Authority:** roadmap item P2-3, part of the owner's launch brief of 28 December 2026. How is the agent's choice and open to change. Owner path (bookings, read only): needs the owner's yes on the final commit.

- **No second page.** The public profile already has a readable address, a preview for WhatsApp and content without scripts (M-175). For somebody with at least one active service or product it now leads with a short summary, the latest looks, prices with free times, and reviews; collections follow. Everybody else's profile keeps its order.
- **Free times are only said where they are known.** Without opening hours Matlao knows only what is already booked, so it shows no free time; the client can still book. A shown time uses the same rules as booking itself (hours, days off, holidays, capacity, held times, the viewer's own bookings), and booking checks again. A time that closes for booking within 20 minutes is left out, because the client still has to sign in and pay. At most four, so that the page helps to choose and is not a calendar. It never tells who booked or why a time is closed.
- **The maker's link is their own link.** The owner already decided that a client who comes by the seller's own link costs no new-client fee (M-133). The address that the maker shares from their own profile therefore carries the same key as `/book/?seller=…&key=…`. The browser remembers it for that maker in that tab only, so a client who opens a look first still counts. A visitor who shares the page passes the key on only if they came with it. A key that is no longer valid leads to an ordinary booking, not to an error.
- **No phone or WhatsApp number is shown** (the owner's rule of 25 December 2026, M-178). The page can be sent by WhatsApp; it holds no number.
- **Measured** by one event, `profile_shared`, and a sentence in Admin › Search to visit: how many makers with a public look and a service have shared their page. The roadmap's aim is 40%.
- **Considered and not chosen:** a separate shop-window address with its own settings (one more thing to keep up to date), a full calendar (much more reading for a phone, and it shows how busy a maker is), and a link without the key (a maker would then pay a fee for a client they brought).
- **Found by the independent review of the first version and repaired:** working out the times for a salon with a hundred services could hold up the whole API for up to a second; the seller's clock and the number of busy people are now worked out once for the page, and a test holds the quick answer to the one booking gives. The other points were the nearly closed first time, the viewer's own booking, a service left out of a long link list, and a card that promised times to a paused maker.
- **Not in it:** a printable code, own colours or cover for the page, and free times for sellers without opening hours.

## M-215 · 28 December 2026 · Everything that waits for staff is on the Overview, and danger comes first

**Authority:** the owner's launch mandate of 28 December 2026 (build what the opening needs). How is the agent's choice and open to change.

- **How it was found:** the staff guides were written against the code of the staff pages. Three things did not lead staff to work that waits.
- **The Overview** counted posts, reports and orders, not messages to Matlao and not bookings. It could say "All clear" while a member waited for an answer or a refund. Both are counted now, in the same single request. Finance staff, who look after refunds, get a count of their own.
- **Contact** sorted by plan only. This **narrows the owner's rule of 21 December** ("the higher the plans the faster the response should be"): a waiting message under "Safety, or someone breaking the rules" now comes before every plan, the oldest first. All other messages keep the owner's order. "Oldest first" stays exactly that.
- **Bookings:** a refund that Paystack could not pay out was marked for staff but missing from "Needs a decision". One rule in the server now says which bookings wait, for the page and for the count.
- **Shop staff and Contact.** Members ask for a return through Contact, which the shop role could not open. The owner chose "Yes, shop order messages only" on 28 December 2026 at 13:19 UTC. A new duty, `contact.orders`, lets the shop role read and answer messages sent as "A shop order or booking". The server filters every list and count, answers 404 for any other message, and gives no member's sign-in email and nothing about their other messages. The alternative, the moderator role, would also have let them hide and delete content.
- **Not in it:** no notice is sent to staff about a new message. Bookings share that topic, so shop staff can read those messages too; they leave them for a moderator.

## M-196 · 28 December 2026 · What people type and what they saw are never changed without a word

**Authority:** the owner's launch mandate of 28 December 2026: try the signed-in journeys, repair what is wrong and test the important ones by machine. How is the agent's choice and open to change. Owner path (`apps/api/src/admin/`, one sentence in `promotions/`, one check in `billing/plan-settings.ts`, one workflow): needs the owner's yes on the final commit. No migration.

- **One box for numbers.** The browser's own number field drops "12,50" or reads it as another number, and hands the page an empty value without saying so. `NumberBox` is a text box with the number keyboard. It keeps what was typed, says under the box what is wrong, and the form does not save until it is right. A comma only separates thousands: "1,250" is 1250, and "12,50" is refused with "Use a point: 12.50" (as in M-188). A number that starts with 0 has no thousands, so "0,065" is refused too. New pages use it instead of `type="number"`.
- **A request is approved only for the state it was made in.** A staff request for a plan keeps the plan the account had. If that has changed, approving is refused (409) and staff decline and ask again. Before, an old request could replace a plan the member had just paid for.
- **A member is told when staff change their plan,** with the old and the new plan and where to ask. The staff reason stays with staff.
- **Contact messages act once.** The form sends its own id, which becomes the message's id, so a second press returns the first reference. An answer by staff carries the state they saw, and the second of two answers is refused.
- **An unsent comment belongs to its writer.** It is kept in the tab when the sign-in has ended, goes back only to the same account, with the reply it was, and is cleared by signing out (as EA-184).
- **Found by the independent review of the first version and repaired:** the daily-limit wording did not get through the API's error filter; "0,065" was read as 65; the kept comment was not tied to its writer; an unreadable price in a box that had gone away stopped the save. An older fault went with it: the plan and Data & Intelligence settings refused 19.99 as having more than two decimals.
- **Safari's engine is tried by machine, outside the required checks.** The same journeys run in WebKit when a journey changes, each Monday and by hand. It is not required yet, because nobody knows how steady it is; making it required is a later choice. In its first run every step of 20 journeys worked; seven of them were marked red for reads that WebKit stopped when the page was left, and one more stopped at a pretend mouse wheel that WebKit does not have. Both were the tests, not Matlao.
- **Considered and not chosen:** letting "12,50" mean 12.5 (the same text means 1250 to others, and money must not be guessed), and closing old requests by themselves (a request that vanishes needs explaining too).

## M-197 · 28 December 2026 · Two test members sign in on staging by themselves

**Authority:** the owner's launch mandate of 28 December 2026 asks for signed-in checks on staging after each release. Agreed with AccessLobby on 25 December (their issue 377), then planned for after the opening; the mandate brings it forward. The accounts are the owner's to make: nobody has made one.

- **Decision.** A workflow of its own signs a buyer and a seller in through AccessLobby's real form, opens the pages each needs and signs out. It fails on a page error, a server error, a problem message, a sideways scroll, or a sign-in that does not come back.
- **Ordinary members, no staff right,** and it writes nothing: staging keeps no test rubbish, and a leaked password opens nothing of worth.
- **Passwords** live in a GitHub environment that only `main` may use, so no pull request can read them. No trace, picture or page is kept, and an error in the sign-in form is replaced by one that does not repeat what was typed. The same goes for the question whether somebody is signed in: Playwright's error would print the sign-in cookie (found by the independent review).
- **Off until it is set up.** The repository variable `STAGING_JOURNEYS` starts it. Without that guard GitHub would make the environment by itself, unprotected.
- **It tells, it does not stop.** Release scripts from before M-172 count every finished run on `main`'s newest commit, and production may still have one. So a failure of this check, or of the weekly Safari run, opens one issue and the check itself leaves the run green.
- **Not chosen:** a sign-in without a password for tests (M-176), and running the full journeys on staging, which write to the database directly.

## M-203 · 28 December 2026 · Three plans first, by what a person wants to do; wallet money given up survives a restore

**Authority:** the owner's launch mandate of 28 December 2026, roadmap item P2-5 ("Three clear plans", "existing members keep theirs"). No price, allowance or right changes, and all six plans stay on sale. Which three, their words and the layout are the agent's choice, after the roadmap's own table, and open to change. Owner path (migration, account deletion).

- **Basic, Pro and Max lead,** as "Show more of what I do", "Work with clients full time" and "Run a busy business". Plus and Ultra stand under "Other plans". For a paying member their own plan is always among the first, and Free is under "Other plans"; "Cancel my plan" stays with the billing period.
- **Words in code, facts from the settings.** `plan-goals.ts` holds the goals and which lines matter to each. Every number, price and feature is read from the plan settings; what a plan does not have is left out. So a changed setting changes the card, and a card cannot promise more than the plan gives.
- **Team seats** are named only to an organisation, because a personal account cannot give any out (found by the independent review).
- **What is chosen is never hidden.** A waiting payment, a planned change or a press in the table opens "Other plans" when the plan is there.
- **The suggested plan** is the next of the three above the member's own (a Basic or Plus member sees Pro). Above Max it is still Ultra.
- **The comparison table is folded.** A link from a selling page (`?for=businesses`) opens it.
- **Unchanged:** visitors see no prices, Free members see only plans above theirs, and every change goes through the review of M-190.
- **Basic's description** said "introduce services", which Free does too. Migration 0154 replaces only the first release's words.
- **Giving up wallet money** was built with M-177 and stays off. What M-177 asked for first is now done: the note of a deletion says that the member gave the money up (never how much), so after an older backup is put back the account is deleted again and the money is booked out as `forfeit`, whatever the switch says that day, because it had already happened. A request still in its 30 days keeps the member's agreement. Without that note, nothing is booked in a member's name.
- **Left to the owner:** switching it on, after legal advice, with the two published texts named in [the wallet document](../commerce/WALLET.md).
- **Considered and not chosen:** taking plans off sale (members have them), a question-and-answer plan finder (one more step), and an admin setting for the three (three words in one file).

## M-214 · 28 December 2026 · Dollar rates stay fresh, or are not used

Context: M-129 shows members abroad hand-set dollar prices and charges them the cedi equivalent at a rate staff type in Admin › Countries. A rate typed once and forgotten undercharges as the cedi moves, and nobody is told. The owner's launch mandate of 28 December asks for everything that does not need them to be built; this needs no business decision, because nothing changes until staff switch it on.
- **Daily rates, off by default.** Admin › Countries › Rate updates: "Only when staff set them" (default) or "Every day, automatically". Daily, the worker reads ExchangeRate-API's open endpoint (`open.er-api.com/v6/latest/USD`: free, no key, updated once a day, commercial use allowed with a link "Rates By Exchange Rate API"), works out cedis for one unit of each listed currency, adds the admin's margin (default 2%, for the card fee and the day's movement) and applies it, audited as `admin.exchange_rates`. A move larger than the admin's limit (default 10%) is not applied: it waits in Admin › Countries with a "Use today's …" button, and Alerts tells staff. A failed read is tried again an hour later. "Read today's rates" shows the source's figures at any time without applying them in manual mode.
- **A rate too old is not used.** Every rate carries the date it was set, kept by the server (a browser cannot date a rate). After the admin's days (default 14) the rate is not used: members see and pay cedi prices again, and Alerts tells staff until it is set. Rates saved before this count from the settings' last save.
- **Credit.** When rates are read daily, the plans page shows the source's link under the cedi note, as its terms ask.
- **Not chosen:** the Bank of Ghana's published rate (no machine-readable address), a paid rate service (a cost the owner has not approved), Medusa's `cetech_rate` (product-level for the shop, not for plans; the currency thread owns it). Promote, the wallet and the shop stay in cedis.
- No migration (settings JSON in `commercial_settings` key `countries`; the last read in `platform_settings` key `exchange_rate_check`). M-214 and EA-249 were handed out by the coordinator; migrations 0162/0163 and EA-250 stay unused.
- **After the independent review (same day):** a save from a page opened before a daily update keeps the newer rate (the page sends the rates it loaded; only a rate staff typed, or confirmed with "It is still right", is dated now). Reading rates now asks for a recent password, like saving. A held move stops counting once staff set that rate. A source away for more than 2 days is told. Daily rates keep six decimals. A reload keeps unsaved edits. A page reloaded with unsaved edits takes the newer rate for every rate staff did not touch; a rate removed by another admin is not brought back. Known: Alerts words a stale or held rate as "failed N times in a row".

### M-150 addendum · 28 December 2026 · Test top-ups while plans go through Medusa

- **The gap.** Choosing Medusa for plans would have closed wallet top-ups on staging, and with them Promote, Ads and extra team seats, which are paid from the wallet.
- **Now** Matlao's own Paystack key still takes top-ups with Medusa chosen, in test mode only. Agent's choice, open to change.
- **Real top-ups through Matlao's own Paystack key stay closed with Medusa chosen,** even if a live key is set. A connected WooCommerce would still take them, as before. How they are paid is the owner's decision, and the legal review of the wallet (Act 987, `docs/commerce/WALLET.md`) is still open.

## M-212 · 28 December 2026 · Staff can invite people they choose, and see whether an email really left

The owner's January launch mandate asked for everything needed to bring in the first makers. Matlao opens by invitation, and four things stood in the way of inviting anyone.

- **Codes for people staff choose.** An admin could only use their own few invites a month, or wait for somebody to join the waitlist. Admin › Invites now makes up to 20 codes at a time, to send on WhatsApp or as a link, and shows who joined and who has posted. The codes belong to no member. At most 100 wait unused, which limits a slip; it is no defence against a stolen admin session, because used codes make room for new ones. Each one is recorded under the name of the admin who made it.
- **“Send now” sends now.** While automatic emails were off, or mail was not set up, the page said “Sending now” and nothing left. The server now sends at once and shows the provider's answer.
- **A stopped invite says so.** After five failed tries nothing more was sent and nothing told staff.
- **A code that was already used is never emailed.** This happened when staff gave somebody a code by hand and the email came later.
- **A test email to the admin's own address.** It is the only way to prove arrival without contacting a real person. The page says “the email provider took it”, never “it arrived”.
- **One sender at a time.** An invite being sent has a try counted, no error and a time ahead. “Send now” is refused until that is over, so the worker and an admin cannot both email a person.
- **No migration.** Staff codes are the existing codes without an inviter, found through the staff record. That record has no index on the kind of action; fine for a pilot, to be added with a later migration.
- **Considered and not chosen:** a name beside each code. It would store personal details of people who have not joined and have not been asked.
- **Not in it:** withdrawing a code that was sent to the wrong person, and choosing who is invited. The people, the messages and the first content are the owner's choice; nobody has been contacted.

### M-172 addendum · 28 December 2026 · Ready for the January launch: the sites watch each other

**Authority:** the owner's launch mandate of 28 December 2026 (build what the January launch needs and bring only what needs the owner). How is the agent's choice and open to change.

- **matlao.com and staging look at each other every minute** and tell their own people when the other is down. GitHub started the check from outside 10 times in 56 hours instead of about 110, so it cannot be the only one. No new service, key or cost. Alternatives: the owner's monitoring server (possible later, needs a yes there) and a paid uptime service (not needed). Told at the fourth look in a row, so that a release is not a fault. A fault of the other site is never "unheard" here, because two sites with nobody named would keep each other's fault open for ever.
- **While nobody is named, the admins are told at their own email address.** Since 25 December nobody had been named, so every fault would have gone unheard. Naming anyone replaces this.
- **Refunds:** a booking refund that Paystack accepted 14 days ago and has not paid out is told; Paystack may take ten working days. Practice orders in the shop no longer count as refunds that wait.
- **The recovery practice is one command** on a rented server that is deleted afterwards. The copy holds members' real data, so it has no way out to the internet, no worker and no service keys, and is wiped at the end. It uses the key and password from the owner's password manager on purpose: whether they are there is part of the test. A real backup never goes to a public GitHub runner.
- **The second file copy is one command** that asks for the bucket's key on the server itself. RECOMMENDED: only for matlao.com, because staging holds test data.
- **Small repairs from a security review the same day:** only an account named in main's `CODEOWNERS` gives the owner's approval; a dependency bot skips the second review only while every commit is its own and signed; the backup script keeps the store's keys in a root-only file; and `check-env --production` asks for the two Cloudflare values when R2 is used, so that a removed photo also leaves the cache. A release of matlao.com stops at that check when one is missing.
- **Evidence.** `apps/api/test/alerts.test.ts`, `scripts/test/operations.test.mjs`, `governance.test.mjs`, `production.test.mjs`, and the whole rehearsal with real containers on one computer. Nothing was run on a server.

### M-151 addendum · 28 December 2026 · An order says the day it was promised for

**Why:** members read the day before paying, but nobody could read it afterwards. Staff had to look it up in ERPNext, and the member's order did not say it. How is the agent's choice and open to change.

- **The terms are kept, not the day.** At checkout the order stores the hour, weekdays, closed and opened days and time zone as they stood (`shop_orders.delivery_terms`, migration 0142), only when a day was named to the member. The day is counted when it is read, from the payment, or from the order if the shop's terms say so. A day stored at checkout would be wrong for everybody who pays after the hour. A holiday added later does not move a promise already made.
- **Shown only for paid goods that are still to come** (to send, or sent and not recorded as delivered). Not before the payment, also when the terms count from the order, because nothing is sent unpaid. Not while a person checks the order, and not after arrival, cancellation or refund. Stored terms that cannot be read show nothing.
- **Words.** Staff: "Due today, …"; "Late: was due on …" while the parcel is still here; "Was due on …, not recorded as delivered" once it left, because it may have arrived. Member: "It should arrive tomorrow, …", and after the day only "It was due on …", above the line that says whom to contact.
- **An order that staff continue after "Needs a decision" drops its terms.** Its payment moment is then the moment staff pressed, and a day counted from that would be later than the one promised.
- **Known limit.** `goods_paid_at` is when Matlao saw the payment, not the second it was made. For manual MoMo that is up to some minutes after staff confirm it in Medusa. A payment confirmed just before the hour can therefore show one day later than ERPNext. The staff guide says so. Reading the time of the payment from Medusa would close it.
- **WooCommerce orders** have no such terms and show nothing.
- **The list to send keeps its order,** longest waiting first. It is cut at 100 in the database, which does not know the day, and "Next" on an order's page follows the same order. The day stands in each row instead.
- **The member's download** has the day as `promisedDay`.

## M-198 · 28 December 2026 · Lists and search stay fast with 100,000 members

**Authority:** the owner's launch mandate of 28 December 2026. How is the agent's choice and open to change. Owner path (migration 0149): needs the owner's yes on the final commit. Builds on M-111 and M-116.

- **Measured, not guessed.** A local copy with 100,000 members, 500,000 posts, 3 million likes and 1.5 million files, the API held to one processor core, old and new code on the same data. Never staging or matlao.com. The figures compare the two versions; they do not promise what the real server does.

| Request | Before | After |
| --- | --- | --- |
| Search "silk press" | 3.2 s | 0.06 s |
| Search "braids osu" | 5.7 s | 0.13 s |
| Search with five common words | failed after 15 s | 0.09 s |
| Search with a highest price only | 1.2 s | 0.04 s |
| Search with a word, a place and a highest price (36 kinds tried) | 0.1 to 4.4 s | 0.06 to 0.6 s |
| People by style, alone; answers a second when busy | 1.7 s; 2 | 0.08 s; 34 |
| People by area | 1.5 s | 0.16 s |
| People, answers a second when busy | 21 | 82 |
| Feed for a visitor, answers a second when busy | 34 to 38 | 44 to 84 |
| Following, answers a second when busy | 48 | 71 |
| Post page for a member, answers a second when busy | 90 to 131 | 111 to 160 |
| Size of a search answer | 119 KB | 58 KB |

- **The words of a post are kept with it.** `posts.search_words` is worked out by PostgreSQL from the caption, the article and, only when public, the transcript. Before, every check of every post worked them out again. An erased text takes its words along by itself.
- **Search looks in the newest 2,000 posts first.** A full page from there is exact, because everything newer than its last post was seen. Otherwise every match is read through the indexes. A filter that leaves few posts, such as a subject with few of them, still reads the table: 0.13 to 0.17 s on the copy. With a price, whether a service may be shown is asked last, because it is the costly part. One kind became slower: a rare word with a high price limit, from 0.1 to between 0.2 and 0.5 s.
- **Accepted:** the list of places beside the results comes from the matches at hand, so on a very large Matlao any search that fills its page but has fewer than 100 matches among the newest 2,000 posts offers fewer places to filter by ("locs osu": 33 instead of 80). Posts, services and people are the same. With fewer than 2,000 posts nothing changes.
- **People in two steps:** first who, then what is shown about these 40. Before, everything was worked out for everybody.
- **Lists leave the article to the post page,** and a search answer no longer carries the same posts twice (`posts` beside `items`). No page of Matlao read either.
- **Explore and Saved load the first two photos at once,** the first row on a phone. The second one waited for the page's styles: the main picture came after 2.6 s instead of 3.4 s on a slow phone.
- **Tried and not kept:** asking the ten small questions about a list at the same time. It gave no gain and one visitor could take half of the database connections.
- **Not done:** the rare tag filter in the feed (0.9 s at this size) and sign-in read twice per request (owner path). A second API process (`API_PROCESSES=2`) is a server setting for the owner to decide after the server is measured.

## M-201 · 28 December 2026 · Clients say how a visit went, and two weeks later how it lasted

**Authority:** the owner's launch mandate of 28 December 2026, roadmap item P2-4 ("results after a visit", measure: 30% of visits leave a result). How is the agent's choice and open to change. Owner path (migration 0152): needs the owner's yes on the final commit.

- **What was wrong.** Only somebody who had sent an enquiry could review a service. A client who booked and paid could not, and nobody was ever asked.
- **What counts as a visit.** The booking was paid, nothing was refunded, and it is either marked done, or still confirmed when its time has passed. So a seller cannot stop a review by leaving a booking open. Cancelled, refunded, missed and reported bookings do not count.
- **A new basis, "Booked through Matlao".** It stands beside "Enquired with the seller". An older enquiry review becomes a booked one when the client saves it after a visit. One review for one person and service stays the rule.
- **Two questions.** The first comes 3 hours after the end, the second 14 days after. Staff change or switch off both in Admin › Bookings. A question more than 7 days late is not sent, so switching this on asks nobody about old visits. One client hears each question about one seller at most once in 30 days. Not asked: people who reported the visit, blocked pairs, closed accounts, removed services, and reviews already given or taken down.
- **How it lasted is a choice of three** (lasted well, a while, did not last), without new words to moderate or erase. The days are counted from the visit, not typed. It does not mark the review as edited.
- **One page for both,** `/bookings/review/`, opened by the notices and from the booking card. The rating and words given before stand ready to change.
- **Measure.** Admin › Search to visit counts "Visits with a review".
- **A deleted account** is not asked, asked about or reviewed, and questions that name a deleted seller are erased with the account.
- **Known limits.** A seller can still prevent a review by marking the client as missed; the client is told to contact Matlao, but cannot contest it on the page. A review given before stays when the visit is later marked missed, by the seller or by staff who refund it, and the client can then no longer change it on that page; staff can remove it. A seller who blocks a client prevents a new review, as before. Two accounts of one person can make a paid booking and review it; the booking fee is the only brake. Questions go to Activity and as a device message, not by email or WhatsApp.
- **Considered and not chosen:** photos of the result (moderation and consent for faces), a reward for a review (it buys praise), and a separate review for every visit (repeat clients would fill a profile).

## M-191 · 28 December 2026 · What changed when the parts of release 8 were joined

**Authority:** the independent review of the joined release. The choices are the agent's and open to change. No migration.

- **A refund that does not move waits for staff.** Alerts tell staff about a booking refund that Paystack accepted 14 days ago and has not paid out, and send them to Admin › Bookings. That page and the Overview now count it too, with the same number of days, so the buttons for it are there.
- **An account that staff deactivated cannot suggest a new time.** M-193 lets such an account reach no other member, and a suggestion sends a notice. Answering or taking back a suggestion stays open.
- **One device rule covers unsent comments** (M-196): they go with the other things of a tab when somebody signs out or another member signs in.
- **Every number box is the shared one** (M-196), also those that came with other parts.
- **Delivery amounts such as 19.99 are accepted** when staff quote a delivery; they were refused because of how computers multiply.
- **A placed order is found after a lost answer** also when the same things were put in the bag again on another device meanwhile. Before, the page offered to try again, which would have ordered and paid twice.

## M-213 · 28 December 2026 · Keyboard and screen reader users keep their place, and pages fit when enlarged

**Authority:** the owner's launch mandate of 28 December 2026. How is the agent's choice and open to change. Findings: EA-246 to EA-248.

- **One watcher instead of a hundred repairs.** Most buttons switch themselves off while they work, and browsers then drop the focus. `focus-keeper.ts` in the shell gives it back to the same button only when a second press is harmless: a switch, "Show more", or a button marked `data-repeatable`, such as + and − in the bag. For every other button it stops, for keyboard users only, at the message that answered the press, or at the group, question or row where the button stands or stood; Enter does nothing there and Tab leads on. A link to another page leads to its content or the named part. This rule came from four independent reviews. Each time the keeper tried to recognise a safe case by what the page showed, the next Enter did something nobody chose: it deleted a comment, approved a request that had just arrived, and paid or ordered at a price that had just changed. Somebody using a mouse is left alone, because Space scrolls for them. A button still off after 2.5 seconds gets the focus back if it returns, because an answer can be slow. It acts only while nothing is in focus, stops when the person moves on, and gives up 15 seconds after the button has gone. Considered and not chosen: `aria-disabled` on every button, which needs a guard in each handler and would be forgotten in the next one.
- **Another page:** when a press opens one, the focus goes to the start of its content.
- **A short window** (under 480 px high: 400% zoom, or a phone on its side): the top bar and the shop's buy bar scroll with the page. The bar at the bottom stays, because it is the way around Matlao on a phone.
- **Very large letters:** rows wrap. In the header Matlao's name is cut before Sign in is.
- **Names:** a button that can be pressed in and out keeps one name. "Add to bag: Amber detangling comb" starts with the words on the button, so that voice control finds it.
- **axe-core 4.14.1** is added for the journey tests only; members never load it. Its rule on visible words in names is off there, because it counts initials and badge numbers as words.
- **Asking and confirming are two buttons.** A held Enter first asked "Cancel booking" and then answered it, and the client lost the paid fee (found while joining it with M-200). The question now takes the focus and the sending button is a new one. A doubted number in Admin › Shop, Requests is saved only by a second press.
- **Folded plans** (M-203) are passed over by the arrow keys. Browsers give folded content a place on the page, so `shown.ts` looks at the fold itself.
- **Not in it:** staff pages, and a session with a real screen reader ([what to try](../quality/SCREEN-READER-SESSION.md)). No WCAG conformance is claimed.

## M-199 · 28 December 2026 · The API keeps idle connections of the web server

**Authority:** a fault met while repeating a browser journey: one request ended in an error 500, "read ECONNRESET". A repair, no new rule. Owner path (`apps/api/src/main.ts`): needs the owner's yes on the final commit.

- **Cause.** The web server's proxy keeps up to 64 idle connections to the API without a time limit of its own, and it cannot be given one in Next.js. So the API closed them, after about 6 seconds. An API that is busy computing for a few seconds just then sees that the time has passed and closes the connection, though a request already waits on it. Shown with a small server that computes for some seconds: every waiting request failed, and none with the repair. Whether that was also the cause in the journey is likely, not proved.
- **Not met under ordinary load:** 2,100 requests with pauses of 3.8 to 6.1 seconds between bursts gave no error before the repair either.
- **Decision.** An idle connection stays for an hour (`keep-alive.ts`). The fault then needs a connection that nobody used for an hour and a busy API at that very moment: very rare, not impossible. What the API announces is unchanged.
- **Stopping is not slower.** Once asked to stop, the API closes each connection as soon as its answer is out.
- **Found by the independent review:** a first version waited 30 seconds. That only moved the moment, and it held up a restart by half a minute.
- **Considered and not chosen:** repeating a failed request in the web server, which could do something twice.

### M-184 addendum · 28 December 2026 · Goods that came for a member and were sold to somebody else

**Authority:** the owner's launch mandate of 28 December 2026. Settles the point left open in the addendum of the same day. Agent's choice, open to change.

- **What was wrong.** A member waited for goods that came and were sold to others before Matlao could tell the member. The line stood as "arrived", so nothing more was ordered, and staff read that there was nothing to do.
- **A person decides, after a day.** Matlao cannot tell goods that were sold from goods that are not in the shop yet; ordering by itself could buy twice. So a day after they came, staff see how many people still wait for them, and what to do in each case. **Ask again…** says first that they are bought twice if they are still here.
- **Once.** The press carries the number staff were shown and does nothing when it is another number by now. The people keep their place. The next round asks for what they still need on a new line, also when the product has left the shop's list or the order is a large one (`shop_requests.ask_up_to`, migration 0164). It asks for the number that staff were shown and no more, now or later: what the same member or somebody else wants beyond it, such as a price question, still waits for an answer. An outage of the shop's list, a number that is lowered and raised again, or a number that staff type does not change that. Known limit: a line that purchasing closed before Matlao learned its number is asked for once more; only that one is then on order. The press is in the audit record, without names or words of members.
- **The purchasing team's answers** (28 December, CETECH-ERPNext issue 202): an exact repeat after the order is taken as received; it is refused only when the code moved to another product, the line belongs to another shop, or the door is closed. Their next version names quantity and people in its answers, which will answer an uncertain number without staff. Until then a pack that is no longer sold must not be repeated: its number would be read as single pieces.

### M-150 addendum · 28 December 2026 · Wallet top-ups go through Medusa too

- **The owner chose** (decision card, 28 December, 13:18 UTC) "Through Medusa, like plans" for Promote, sponsorships and extra team seats once plans use Medusa. These are paid from the wallet, so it is the top-up that goes through Medusa. The card said it stays closed for real money until a lawyer has checked the wallet rules.
- **This settles** the open point of the addendum above, how real top-ups are paid. Its legal review is still open.
- **Same connection, same calls.** The top-up's id takes the invoice's place, with plan "Wallet", interval "once" and kind "top_up". A second set of addresses and secrets would only add places to go wrong.
- **Its own switch.** `MATLAO_WALLET_TOPUPS` must name the same kind of money as the billing mode, so opening plans for real money cannot open the wallet by accident.
- **Migration 0165** adds the Medusa columns to `wallet_topups`.
- **Left to others:** Medusa accepts the three values and gets a "Wallet" item; ERPNext and the accountant settle how money held for later is booked and taxed.

## M-216 · 28 December 2026 · Invite somebody on WhatsApp by name and number, and keep them as a contact

**Authority:** the owner, 28 December 2026, 13:22 UTC: people should also be able to send an invite on WhatsApp by typing the number, a name and a default message they can change, and afterwards the name and number are saved to the user's own contact list. The details below are the agent's choice and open to change.

- **For every member, on Account, and for admins, on Admin › Invites.** The message greets the person by name, says what an invite says today and ends with the link. When the link is taken out, the page says that the person can't join from the message.
- **The member's own WhatsApp opens; Matlao sends nothing.** So Matlao cannot know whether send was pressed there. The contact is saved when WhatsApp is opened, and the page says so instead of “sent”.
- **Contacts belong to the account in use** (`account_contacts`, migration 0166), at most 500, one for each number. An organisation's owners and editors share its contacts; its viewers do not see them. Matlao-managed accounts keep none. No staff page shows contacts.
- **These people did not give Matlao their number.** So: no message from Matlao, no matching with members, nothing in addresses, logs or analytics; removed at once by the member, erased with the account, in the member's download, and named in the privacy notice (1.2) with a way for the person to ask for removal ([operations](../OPERATIONS.md)).
- **An invite sent to somebody is not offered to the next person.** Each code lets one person join, and the same one was offered until it was used. A contact keeps the codes it was sent, the latest 50. The list now shows who a code was sent to, to the sending account only (another admin, or the same person in another account, sees only that it was sent), and stops naming anyone once it is used, because the privacy notice says that a member sees how many joined and not who.
- **The privacy notice's words are approved:** the owner chose “Yes, use these words” on 28 December 2026, 13:59 UTC, on a question that showed the two new passages. A release to matlao.com still needs the owner's typed approval, and the notice's date moves to that day.
- **Supersedes** the M-212 line “considered and not chosen: a name beside each code”. M-178 stays for members' own numbers: they are never shown to other members.
- **Considered and not chosen:** reading the phone's address book (few browsers can, and it would share people nobody chose); sending from a WhatsApp company account (cost, and Meta's rules for writing to people who did not ask).

### M-212 addendum · 28 December 2026 · All of Ghana at once

**Authority:** the owner, 28 December 2026, 13:20 UTC: Matlao opens in all of Ghana at once. This replaces opening in one or three Accra areas first (18 December). The home page's title and description for search engines and shared links said Accra and now say Ghana. The place catalogue already holds all 16 regions, and on a local copy search found sample posts by town and region.

### M-187 addendum · 28 December 2026 · What Medusa refuses before a payment starts is said in words

- **What it answers.** From its January release Medusa looks at the prices once more when a payment starts and may refuse with a `code`: `total_changed`, `no_price` or `no_delivery` (CETECH_Medusa CM-052, issue 102). Matlao knew only the offer sentence; everything else read "The shop did not answer".
- **What a member reads now.** Matlao's own words for a changed price and a changed delivery; for a product without a price and for other refusals of the call that starts the payment, Medusa's sentence, which that team writes for shoppers. Goods that are gone are said in Matlao's words. Each time: nothing was charged, and the items are back in the bag.
- **A sentence that names one of Medusa's own ids or parts stays hidden,** and the general message is shown, because it was written for a developer.

### M-151 addendum · 28 December 2026 · The shop says whether its last minute still counts

**Authority:** the Medusa team's request to Matlao (Delivery Engine issue 285, 28 December).

- **Decision.** Matlao reads `metadata.cetech_delivery.included`: whether the minute named in `order_by` is still in time. Without it, same-day stays "before" the hour and next-day "by" it. The words follow it, and an order keeps it with its other terms. A value that is not yes or no names no day, like any other term that cannot be read.
- **Whole minutes count,** as Medusa counts them: "by 5:00 pm" ends at 17:00:59. Until now Matlao ended it at 17:00:00.
- **Medusa's own `day_if_paid_now` is not used.** An order's day must also be known later, from the moment it was paid. The two are compared on staging instead.

## M-210 · 28 December 2026 · One tracker for the January launch

**Authority:** the owner's launch brief of 28 December 2026 asks for one central place for every task of the launch. How is the agent's choice and open to change.

- **Two records, no overlap.** The owner's private launch tracker holds tasks: priority, who does it, what it waits for, how it is checked, and whether a person is needed. [Issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264) stays the record of what is merged, on staging and on matlao.com, and of news from other teams. The owner's own list of what waits for them stays separate; the tracker points to its item numbers.
- **A task is finished only when it was checked** in the place where members use it. Written, merged and released are earlier states.
- **Other teams' states are marked as their own reports.** This project reads their public records and does not open their systems.
- **The tracker is private and has one writer.** Weak points, people's names and server addresses stay out of this public repository, so the files here only say that the tracker exists.
- **No fixed date.** The owner decided on 28 December that Matlao and its shop open as soon as they are ready, and in all of Ghana at once. The tracker lists what stands before the opening in the order it has to happen.
- **Considered and not chosen:** a tracker in this repository (it is public, and every change would need a reviewed pull request), and widening issue 264 (it has one writer and answers another question).

### M-172 addendum · 28 December 2026 · Lost connections and failed restores are handled more safely

**Authority:** found in the daily look at other teams' lessons. Within M-172, no new rule. Owner paths (`database.ts`, `migrate.ts`, `recover.sh`, `restore-check.sh`): needs the owner's yes on the final commit.

- **A lost database connection** is thrown away, and its request fails with the first error. Nothing is tried again by itself.
- **A failed restore** says what kind of failure it was, and usually the table, in fixed words. **A failed migration** prints fewer fields of the database's error. More can be seen by running it by hand on a machine that may hold the data.
- **Tried** on PostgreSQL 16 with invented data, and in the recovery rehearsal. **Not tried:** a real server.

## M-217 · 28 December 2026 · matlao.com on servers of its own, the work split for speed; prepared and not live

**Authority:** the owner asked on 28 December 2026 for matlao.com's final servers at OVHcloud, without Medusa and ERPNext. At 19:23 that day the owner decided: servers are for performance and splitting the work, not for spare copies. No replication, no takeover; downtime is acceptable and hourly backups are enough. The owner approved two d2-8 and one d2-4, by the hour. **Not approved yet:** moving matlao.com.

- **Web and API together, the database alone, the worker alone.** Web and API talk to each other for every page. The database gains most from memory of its own. The worker's pictures and videos are the only heavy work that comes in bursts, so it gets the small server.
- **No load balancer.** There is one way in, so Cloudflare calls the app server directly and only Cloudflare may.
- **The production Dokploy manages the three servers** (the owner, 28 December, 20:12), not Matlao's release script. Each part is one Compose service there. A release checks the settings, wants a backup of the last 15 minutes, changes the database, and starts the new version beside the running one before it replaces that. A schedule on the workers server makes the backup, which reads the database over the private network. `deploy-production.sh` stays as it is for the present server.
- **What Dokploy brings along.** Its "Docker Cleanup" also removes unused volumes and stays off on these servers. When Dokploy is away, no backup is made; the alert comes after 150 minutes.
- **What this costs, accepted by the owner:** one lost server stops matlao.com, and a lost database server loses what was saved since the last hourly backup, confirmed orders and payments too.
- **The hourly backup goes to Backblaze** and is kept 35 days. The owner decided on 28 December that every active project with a production server of its own backs up hourly (reported by the AccessLobby team); matlao.com keeps every six hours until it moves.
- **One worker.** Several timed payment checks were never proved with two.
- **`DATABASE_POOL_MAX` now reaches the containers** (TD-75). Left empty, nothing changes.
- **Considered first and replaced:** three equal servers with a database that takes over by itself (Patroni, etcd, load balancer). It was built and rehearsed the same day in commits of this pull request up to 39d4e9b. The first version of the split servers used Matlao's release script over SSH with Caddy as https door (up to a0fd8c5). It would have lost no confirmed save, but spends processors and memory on copies.
- **Evidence and limits.** Tried with a real Dokploy on three pretend servers; what is untested is in [the operator page](../PRODUCTION-SPLIT.md). The three real servers are set up, speed-tested and without Matlao.

### M-217 addendum · 28 December 2026 · the owner asked for the move of matlao.com in the first free window

**Authority:** the owner typed at 20:45 and 20:46 that day: "Move Matlao.com", "Let it deploy from production dokploy" and "At the immediate available window". On a card the owner chose moving as soon as it is ready over waiting until the CETECH shop has opened on 31 December. This replaces "Not approved yet" in M-217. The exact commit still needs the owner's typed yes (M-139).

- **The new servers may start on a later commit than the old one.** The backup of the old database is put in and the release then runs the newer migrations. The old server is not released first, so it stays as it is as the way back.
- **After an independent review of the move:** the database refuses connections without encryption; database passwords are no longer in the list of running programs; `MATLAO_WORKERS` keeps the new worker off while the old one runs, because both have the same keys; stopping the old site also switches off its restart, and the way back first stops the new one.
- **A second review:** the new worker starts only after the checks that need none, because from then on the simple way back is closed; the rehearsal changes a copy of the database and starts no app on it, because the app would send alerts to real people.

## M-218 · 29 December 2026 · admins decide where the Shop exists: everywhere, nowhere, or by country

**Authority:** the owner asked on 29 December 2026 for a master switch and a switch for each country; the Shop must disappear completely where it is hidden, also from old links and the API, and nothing may be deleted.

- **One setting, one rule.** `commercial_settings` key `shop_visibility` holds the master switch, the hidden countries and a switch for people whose country is not known. Off means off everywhere; on lets the countries decide. Without a saved setting nothing changes. A setting that cannot be read hides the Shop, so a hidden Shop never comes back by itself.
- **The country is where the person connects from** (Cloudflare's `CF-IPCountry`, only where `AUTH_TRUST_CF_CONNECTING_IP=true`), not the country in their settings, which anybody can change. A VPN still changes it; no website can prevent that. Messages sent while nobody is connected follow the country kept with the account.
- **The server closes it.** One guard refuses every address under `/api/shop`, the shop's outgoing links and its counting with 404, for guests, members and staff alike. A new address under `/api/shop` is covered by itself, and a test lists the exceptions: three addresses that partner systems call with their own token. Admin pages, payments and the worker go on, so a payment made just before is still recorded and staff finish open orders.
- **The pages follow without asking.** API answers carry `Matlao-Shop: on` or `off`, read at most every five seconds; a slow database delays an answer by 0.3 seconds at most and then the last known setting counts; menus, links and texts follow it, and no page reads more than before. Until the first answer the place of the Shop stays empty. Shop pages ask the API before they open and answer 404 like any wrong address; that answer is never kept by a shared cache. If the API is away the page opens without content, because the API refuses its reads.
- **Told to the admin, accepted:** while it is hidden, buyers there cannot open an order that is not finished; the page says how many there are before saving.
- **Left as it is:** the terms, the privacy notice, the wallet and fraud rules still name shop orders in their legal wording, without links, because they also cover data and orders that are kept. Members' own products and services are not the Shop and stay. "Official shop open" and its countries in Settings still say where the official shop sells.
- **Considered and not done:** hiding by the country in a member's settings (easy to get around), and a check in the browser only (addresses would stay open).

### M-136 addendum · 29 December 2026 · the arrows stand at the foot of a photo, and the voice player under it

**Authority:** the owner, 29 December 2026, about a phone screenshot of the feed: "the two arrows should be at the lower 5% bottom of the image". Later the same day: "move the audio playback to below the image and above the heart, comment, share, save,etc icons". This replaces v10's arrows at half height, in the feed and on the post page, and v10's dark player over the foot of the feed photo.

- **On a photo** the round arrows end 5% above its lower edge.
- **The voice player in the feed** stands between the photo and the row of icons. It is the post page's own light player, so both pages now look the same (agent's choice); its dark version is removed.
- **On a video** they stay at half height, because the video's own controls are along the bottom (agent's choice).
- **"Made with AI"** moved from the lower right to the top left corner of the photo, out of the arrows' way.
- **Kept:** the arrows go round, so the back arrow on the first photo opens the last one (v10). The install card on browsing pages stays as the owner decided (M-053).

### M-217 addendum · 29 December 2026 · matlao.com moved to its own servers

**Authority:** the owner typed at 18:40 that day the approval of commit `753f9af`, of stopping the old Matlao, copying its last backup, saving its images there, and pointing matlao.com to the new server, once the rehearsal passed. It passed at 18:44. The move ran from 18:53 to 18:56 UTC. The owner signed in at 18:57.

- **Backups go to the folder `daily`** (`MATLAO_BACKUP_S3_PREFIX`). The bucket's removal rule covers only that one, so files in the default folder would have stayed for ever. AccessLobby's team pointed it out. The three backups of the first evening stay in the default folder. The one with a practice restore from `daily` passed; the first there by schedule was not yet seen when this was written.
- **Cloudflare sends http visitors to https**, for matlao.com and www only (the owner's yes on a card, 18:58). Port 80 stays closed on the app server. The page had not said that something must do this; it does now.
- **The worker started only after the checks that need none**, at 19:01. From then on the simple way back is closed.
- **Kept until 12 January 2027:** the old server's running database, its saved images and settings, and the proxy file there that lets only Cloudflare in.
- **Evidence and limits** are in [the operator page](../PRODUCTION-SPLIT.md).

### M-172 addendum · 29 December 2026 · What was repaired for lost connections and failed restores

**Authority:** completes the addendum of 28 December "Lost connections and failed restores are handled more safely", which was kept short until matlao.com had the repair. It has it since 29 December, 18:56 UTC (`753f9af`). No new rule.

- **Lost connection.** `pg` takes its own listener off a connection that a transaction uses, so losing one ended the whole API or worker. `database.ts` now listens on it and throws it away. A save that was being confirmed at that moment may or may not have been kept. Where a request carries a repeat number, that settles it; not every request has one.
- **Failed restore.** PostgreSQL repeats the refused row, and `recover.sh` and `restore-check.sh` passed it on. Now only the start of the first `pg_restore: error:` line passes, and the restore runs with `log_min_messages=fatal`.
- **Failed migration.** `migrate.ts` leaves out the fields `detail` and `where`. For errors of class 22 it prints words of its own with the code, because their message quotes the value.
- **Evidence.** PostgreSQL 16 with invented data, before and after; the tests `database` and `operations`; the recovery rehearsal. **Not tried:** a restart of staging's database while people use it, a failed restore on a real server.
- The reasons and what others can do are in [L-56](../retrospective/LESSONS_LEARNED.md#l-56) and [L-57](../retrospective/LESSONS_LEARNED.md#l-57).

### M-217 addendum · 30 December 2026 · backups confirmed in `daily`, and the operating pages follow the split servers

**Authority:** completes the addendum of 29 December. No new rule.

- **Backups.** The 19:15 backup of 29 December, the first by schedule, still went to the default folder. The first by schedule in `daily` ran that evening at 20:15:00 and took 8 seconds, with its checksum and without an error.
- **Releases** of matlao.com go through Dokploy only. The delivery and releases pages still named the script of the old single server; on that server it could start a second worker with the same keys.
- **Rebuilding** the three servers and repeating removals there have steps of their own in [when something goes wrong](../knowledge/INCIDENT_AND_RECOVERY.md#rebuilding-matlaocom-on-its-split-servers). They were not practised.
- **A restore by hand** now uses the same options and filter as `recover.sh`.

### M-154 addendum · 30 December 2026 · menus list one link a line

**Authority:** the owner, 30 December 2026, with phone screenshots of the account menu and the More sheet: "make the slider / popup / dropdown menu single column not double menu on all devices". This replaces the two columns that M-154 gave these menus.

- **One column** in the account menu, the phone's More sheet and the staff list of admin pages, at every width. The staff list was not in the screenshots; it is a dropdown menu too (agent's reading).
- **Longer menus scroll inside themselves.** On phones the account menu and the staff list now end above the bottom bar, instead of lying over it or behind it (agent's choice).
- **Kept in one row:** Community rules, Terms and Privacy at the foot of the account menu. They are small print, not menu items (agent's choice).

## M-219 · 30 December 2026 · Members choose how often they confirm it is them before a deletion

**Authority:** the owner asked on 30 December 2026 for a check before every deletion, on for everybody, with a choice of every time, once a day, once a week, once a month or never. A looser choice needs a check first; a stricter one does not. This replaces the 15 minutes of M-045 for deletions.

- **Every time means one check, one deletion.** The check is a sign-in at AccessLobby made only for this. Signing in, or confirming for something else, does not count. A deletion that Matlao refuses gives the check back, because nothing was deleted.
- **It belongs to the person.** The choice and the time of the last check are stored with the identity, so they count on every device and in every organisation the person acts for. Under every time the single check belongs to the sign-in that made it, so another device cannot use it.
- **Asked for:** posts, collections, comments, files in the library, reviews of products and saved contacts. Comments, reviews and contacts did not ask before. A test names every address that deletes, so a new one must be put behind the check or explain why not.
- **Not asked for (agent's reading):** what one press brings back (likes, saves, follows, blocks), unpaid payments and requests that are cancelled, booking times that are turned off, a team seat, and signing out a device, which must never wait. Unfinished posts and a new upload that was never on a post stay free of it (the owner's rule of 26 December, M-186).
- **No choice makes these easier (agent's reading):** deleting the whole account, and every deletion in a curated account, where the content is Matlao's. Staff pages keep their own rules.
- **Back to every time** when the person signs out another device, when AccessLobby suspends them, and after a deleted account starts afresh. Matlao does not learn of a password changed in AccessLobby, so that does not reset it.
- **Nothing is deleted by the sign-in itself** (M-186): the question ends with a button. It is one window for the whole app, so every page asks in the same way.
- **Considered:** a check that counts for all deletions of one browser tab under every time. Refused, because the owner asked for a new check for each.
- **Found while testing.** Confirming can make a page read itself again, and a part that asked before is then gone. A deleted comment stayed on the page, and a refusal could be lost. The conversation shown now marks the comment, and the question's own window says when a deletion did not work.
- **Found by the independent review.** A password entered up to five minutes before the check was asked for could pass as the check, if somebody took the request for a password out of the address. The password must now be entered after the question was asked (five seconds are allowed for clocks that differ).
- **Evidence and limits.** Tests of the server, the pages and browser journeys with a stand-in AccessLobby. Not tried: the real AccessLobby, a passkey, staging.

### M-219 addendum · 30 December 2026 · A password entered for another app no longer ends a Matlao session

- **Found by the AccessLobby team** while reading pull request 381 (AccessLobby issue 377). All apps in one browser share one AccessLobby sign-in. A fresh password or passkey for any of them moves its `auth_time`, and Matlao refused the next renewal unless that time was exactly the old one. The member was signed out for no reason. The rule is older than M-219, but M-219 makes it more likely: a member can enter the password for a deletion and not come back in time.
- **Decision.** A renewal accepts the same or a later `auth_time` and still refuses an earlier one, another person, another sign-in or an older token. A session that never had the time still refuses one. This knowingly differs from OpenID Connect Core 12.2, which expects the time of the original sign-in: AccessLobby gives the time of the shared one. Do not change it back to "exactly the same".
- **The session keeps its own time.** The later one never becomes the session's password time, so a password entered for another app gives no staff powers and is not a deletion check.
- **Evidence.** A test for the later time and one for an earlier time. Not tried with the real AccessLobby; the staging check is one renewal after a fresh sign-in to another app in the same browser.

### M-199 addendum · 30 December 2026 · The web server keeps idle connections longer than the proxy in front

**Authority:** AccessLobby's team saw and measured the fault on 29 December after our lesson L-62, and named Matlao among those who should look. A repair, no new rule. Owner path (`ops/Dockerfile.web`): needs the owner's yes on the final commit.

- **Cause.** The same fault as in M-199, one door further out. The proxy in front (Traefik) keeps an idle connection for 90 seconds; Next.js closed it after 6. A request sent just then gets no answer, and a form is not sent again.
- **Decision.** `KEEP_ALIVE_TIMEOUT=95000` in the web image. A test keeps it above 90 seconds.
- **Found by the independent review:** with that setting alone, a connection that is busy when the server is told to stop stays open for 95 seconds after its answer, and Docker ends the program after 10. So `ops/web-connections.mjs`, loaded before Next.js, closes each connection as soon as its answer is out once the stop signal has come, as the API does.
- **Evidence.** The finished Next.js server on a local copy, 2,400 forms sent on purpose around the sixth second: 217 without an answer before, none after. In real use such a moment is rare, and we have not seen a member meet it. Stopping with a request of 1.5 seconds under way: still running after 20 seconds without the file, ended after 1 second with it, and the answer arrived both times.
- **Not tried:** with Traefik itself, or on a server. AccessLobby's trial with Traefik gave 40 of 4,050 before and none after.

## M-220 · 30 December 2026 · A service in a post is part of the post

**Authority:** the owner asked that day for a new design from the ground up for services attached to posts: researched, compared and built, social and beautiful, not a marketplace card, and leading to action. The owner left the design choice to the agent. Everything below is the agent's choice within that request.

**Why the old one did not work.** The feed said "1 service" and nothing else, so nobody could want it. The post page hid the rest in a second tab, as a form. It showed the author a second time, led with a fee and offered two equal buttons.

**Compared:** a tag on the photo; a line in the post; a reply by the maker; the last photo as a cover. **Chosen:** the line in the feed, with the cover as the top of the sheet it opens. The tag covers the work, and Matlao has no point on a photo to tie it to. The reply puts words in the maker's mouth. The cover alone is not seen by those who do not swipe.

- **The line** stands under the caption: the name, then "Book with Esi · from GH₵450 · 6 hr · comes to you · ★ 4.9 (23)". Only what the seller has said appears. The words change with the step that is really possible: Book with, Ask, Ask for a price, Ask to buy.
- **No button and no label in the feed.** In [a study of 152 people](https://pmc.ncbi.nlm.nih.gov/articles/PMC12380683/) the call-to-action button and the advertising label were what made people look away from sponsored posts.
- **The sheet** opens over the post and has its own step in the history, so the phone's Back closes it ([bottom sheets, NN/g](https://www.nngroup.com/articles/bottom-sheet/)). One filled button: Book, or Ask when it takes no bookings. The booking fee is a sentence beside it.
- **A price is always shown when there is one**, and the rating always with its number ([Baymard](https://baymard.com/blog/user-perception-of-product-ratings)).
- **"Ask for this look" (M-173)** is not shown beside a service of the same maker, because asking is in its sheet. Old links to it open the sheet. Posts with a product or nothing attached keep it.
- **Names and descriptions typed all in capitals are shown in sentence case.** Nothing stored changes.
- **The first message is already written** and can be changed, as M-173 does.
- **Measured** with `offer_opened`, so that bookings and questions can be compared with the number of people who looked.
- **Not done:** a tag on the photo, booking inside the sheet, and the same line for services found in Explore.
- **Limits of the research:** no public figures were found for how LinkedIn, Facebook, TikTok, travel, vehicle or home repair sites perform with this. That the new design leads to more bookings is an expectation, not a result.

### M-220, second part · 30 December 2026 · The post comes first, and anybody's service can be shared

**Authority:** the owner in the project thread, 30 December 2026, 22:00 UTC, after seeing the first part, before it was released. The owner's words: "Do not assume that every service attached to a post belongs to the person who created that post"; "The post must remain the central social experience"; "attaching someone else's service feels just as natural and polished as attaching one's own service"; "Reconsider the design from the ground up if necessary. Do not simply patch the existing design". How it is done below is the agent's choice and open to change.

**Replaces:** the rule "one own product or service per post" for services (AGENTS.md); and from the first part, the tinted line under the caption, its words "Book with …" in the feed, the high sheet, and the author's photo as a stand-in for any service. Products stay as they were: only on their owner's posts.

**What was found.** Nobody could share somebody else's service. The only service of another person on a post was one its provider had added themselves (Plus and above, M-037). The first part also made the service the largest thing to press on a card, while the way into the post was only the caption, the date and the empty space.

- **Three openings, each with its own look.** The post: its photo, its words and "View post" or "View all 12 comments" on every card, also in the full photo. The service: one row at the foot of the card, below the conversation, behind a thin line, without a box, a colour or a button. The provider: "Offered by … View profile" in the sheet. The row is one link with one destination ([Baymard on hit areas](https://baymard.com/research-articles/hit-areas-in-visual-elements): one hit area for each element on a phone, and lines that show what belongs together).
- **One form for everybody.** "By Kojo Barber", and when the author is somebody else "Recommended by Ama" after it. The provider always comes first. The sheet, the picker and the Services tab use the same rows for one's own service and for somebody else's.
- **Recommending** starts from any service ("Recommend this in a post") or from a post of one's own, in Studio's third step or on the post. The choice is kept in the draft and published with the post. It is open on every plan, because the author gives attention and gets none of the money. One choice for each post.
- **The provider keeps the say.** They are told once for each post that everybody can open, also when it opens later, and can take their service off; the author cannot put it back there. Mastodon chose the same for quoted posts: tell the person, and let them withdraw ([Mastodon](https://blog.joinmastodon.org/2025/02/bringing-quote-posts-to-mastodon/)). A block either way hides it. When either person deletes their account, the notices that name them or their service go too (M-177). Bookings, messages and reviews stay the provider's. Staff can remove it after a report, and both hear of it.
- **Payment is said openly.** An author who is paid or given something ticks a box, and people read "Paid partnership" in the feed and in the sheet. [Instagram requires such a label](https://help.instagram.com/android-app/1109894795810258) for the same reason. These do not count as recommendations.
- **No borrowed photos.** The photos of a post never stand for somebody else's service. A provider without photos gets a plain cover with their name.
- **Several people, one service.** The sheet says "Recommended by 3 people on Matlao", one for each member with a public post.
- **"Ask for this look" (M-173)** goes to the author, so it stays on a post that recommends somebody else.
- **A fault from before:** people could not ask about a service that its provider had added to a post, because the message still waited for a staff approval that M-037 had ended. Repaired.
- **Database:** migration 0168 adds the kind `recommended`, the payment mark and the day a provider took it off, and allows one author's choice for each post.
- **Not done:** asking the provider before a recommendation appears; a share of the booking for the person who recommends (the owner has not decided on such earnings); posts without a photo, which Matlao does not take, although the row was tried on one.

### M-220, third part · 31 December 2026 · Every provider decides whether others may recommend their services

**Authority:** the owner in the project chat, 31 December 2026, 08:21 UTC, on the open choices of the second part. Any plan can recommend: "yes lets do this too". The provider is told and can take their service off, but is not asked first: "okay lets do this also". A paid recommendation says "Paid partnership": "okay lets do this". A provider's setting "Let others recommend my services" starts on: "yes on". These four are now the owner's decisions.

- **The setting** is in Settings beside "Questions about your looks", and "Take your service off this post" points to it. Migration 0169, on for every account, because nobody could choose before.
- **Off** (agent's choice): nobody can add the member's services to a post, the search leaves them out, "Recommend this in a post" is not shown, and services already in other people's posts are not shown. On again brings those back. It works as "Let others promote my posts" does. For an organization its owners and editors can change either one (that refusal wrongly said only the owner could); people who may only look do not see the setting. The member's own posts, and services they put in somebody's post themselves, do not change.
- Each choice is written in the audit record, as M-148 needed when it changed what accounts start with.
- **"Let others promote my posts"** should start on, the owner said again the same day. It has since 23 December (migration 0116, M-148); members who had switched it off kept that. Nothing to build.

### M-220, fourth part · 31 December 2026 · A provider's own service on somebody else's post

**Authority:** the owner in the project chat, 31 December 2026, 08:26 UTC: "other users can attach their service to others' posts. you have not shown me how it will look it in this new design." Earlier owner rules kept: the author's own service comes first, "Service from" is kept apart from "Post by", and nothing says that the provider made the pictured work.

**Found:** the server has allowed this from Plus since M-037, but no page let a provider do it, no page held the author's Pro switch, the author was never told, and the feed said nothing about other providers (EA-269).

The agent chose, and the owner may change:

- **In the feed**, one line of words below the author's row, "Similar services from Akosua and 2 others". It has no photo or price, because those would compete with the author's own service, and it opens the post, not a provider.
- **On the post**, "Similar services" below what the author chose, with a sentence that names the post's author and says the photos may not be the providers' work. Each row says "Service from …". The sheet says who added it to whose post.
- **Adding** is a quiet button under Services. "How does it fit this post?" is read by staff only, when somebody reports the service. Below Plus the button says from which plan.
- **The author** is told once for each provider and can report the service. The switch "Let other providers add their services to this post" is on their own post from Pro, as M-037 set it.
- The feed counts exactly the services that the list under the post shows: same areas, blocks, hidden or deactivated providers, plan and switch. The rule for service areas now has a form that reads many posts at once.
- **Unchanged:** Plus and Pro only outside the post's area, Max and Ultra also inside it, one service for each provider on a post, no staff approval.
- **From the independent review:** a provider whose profile is hidden, or whose service is reported and held, cannot add it, so no author hears of something nobody can see. A recommendation that the provider's setting hides no longer stops them adding the service themselves; it then counts as theirs, and one placement for each provider remains, so a service they had added before the author recommended it follows the setting until they add it again. Switching the setting on tells them of recommendations that went public while it was off. What was done is said where it stays, and the keyboard goes there.
- **From the review of release 14:** a new write limit, `attachment`, covers putting somebody else's service in a post one already has, and one's own service on somebody else's, because each tells a person (a service sent with a new post counts as a post): 10 an hour and 20 a day, and 5 a day for an account's first day (agent's numbers, changed under Admin › Limits). Promote offers "Count enquiries about" only for services that the post shows, and a running campaign is charged for an enquiry only while the post still shows that service. The read of service areas no longer goes through every place.
- **Open for the owner:** authors below Pro cannot keep other providers off a post, only report or block them.

## M-222 · 31 December 2026 · Profiles and selling pages, after the first staff test

**Authority:** the owner approved the plan that followed the first staff test on staging, 31 December 2026, 09:34 UTC, and asked for it to be built, tested and put on staging at once. matlao.com is not part of that approval. The wording and the details below are the agent's choice and open to change.

- **A profile picture is public.** Matlao took any ready photo, also one that only its owner may open, and other people then saw an empty place. Now a photo that others can't open is taken only after "Your profile picture is seen by everyone. Make this photo public?". A photo that follows its post is served as a public one, as before, so the editor says "Everyone can see your profile picture" above the choice. Nothing else is made public by itself: a member who already has such a picture reads on their own profile that others see their initials, and decides. The library warns before the picture is made private again. When a picture fails to load, initials show.
- **Photos in the product and service form** are pictures, can be uploaded there, and a photo that is not public asks the same kind of question, because a visitor would otherwise see an offer without it.
- **Links to a part of a page** arrive there, also when the part loads late. One helper does it for every link (`hash-arrival.ts`), and stops the moment the person scrolls, touches or types.
- **A plan's saving** is rounded to the nearest percent. This replaces rounding down (M-098), which showed 19% and 9% for prices set to save 20% and 10%.
- **The install bar** is one line, leaves its own height free under the page and is not shown in the Shop. This narrows M-053 once more, as M-154 did. "Install Matlao" also stands under More.
- **Take bookings** begins with "Taking bookings: On" or the steps left. "On" is said only when the server's own public answer shows a service that can be booked. Opening hours are a step only on plans that have them, and never hold up "On", because bookings work without them.
- **Prices:** the profile's button says "Services and prices", "Products and prices" or both. A booking fee reads "From" when there is more than one. Three free times are shown instead of four.
- **Moderation's introduction** says "Every change needs a reason, and every decision is recorded", not "Every decision needs a reason" as planned: closing a report without action asks for none.

## M-227 · 31 December 2026 · Launch content after the staff test: app icon, rankings and fields

**Authority:** the owner in the project chat, 31 December 2026, 09:34 UTC, approved the plan made from the staff test of 30 December and asked for it to be built and put on staging the same day. matlao.com still needs its own approval.

- **App icon.** The installed app showed the letter M of an earlier design, while every page shows the woven mark. All four images and `monogram.svg` are now drawn from the same lines as `BrandMark` in `apps/web/src/components/Icon.tsx`. This replaces the earlier note that the v7 icon files are kept. The woven mark itself is unchanged.
- **How devices get it.** The icon addresses carry `?v=2`, because icons are kept for a week and the app worker keeps its own copies. The next time an icon changes, raise that number in the manifest, `layout.tsx`, `link-preview.ts`, `offline.html` and `app-sw.js` together, and raise `VERSION` in the worker. When an installed app takes the new icon is decided by the phone. An iPhone keeps the old one until Matlao is added to the Home Screen again.
- **Rankings.** With nothing published, the page says "Rankings open soon". Invented rankings stay on staging, marked "Test data".
- **Fields of inspiration.** The page speaks to members: what is open, what is not, and that saved fields are kept on the device. It does not say that saved fields decide what opens next, because nobody counts them. The internal reasons for each field are no longer shown.

## M-226 · 31 December 2026 · A promotion's estimate comes from the prices alone, and its limit is said before paying

**Authority:** the owner in the project thread, 31 December 2026, 09:23 UTC, on issue 9 of the staff test of staging: "it should be based on the lower and upper likely limits of what the amount being paid can buy according to the established pricings and it should be made clear that the reach will not reach the estimate if the number of actual views are [not] got from the locations and interest". The plan with the details was approved at 09:34.

**Replaces**, for promoted posts only, the owner's wish of 21 December (M-132) that buyers see numbers from real traffic. Sponsored pages keep theirs, because their price is worked out from expected views.

**Found:** the budget step showed 500 to 3,000 views, and the payment step added about 21 "likely" views from measured visits. Two methods, and the smaller number came last.

- **One range, from the prices.** The most is when people only look; the fewest is when everyone also opens the post, or sends an enquiry if those are counted. It is the same at both steps. The payment step uses the prices of the server's own answer, and says so when an admin changed them in between. While the post's own answer is on its way no range is shown, because it could still change.
- **The limit is said beside it**, before paying, also for several posts at once and on "How promoting works".
- **The quote holds no forecast from visits** any more, so it also asks the database less. Only a refusal says how many people explored the place.
- **One of the two refusals ends:** a budget that buys more views than last week's visits is accepted, and the words say what may happen. The other stays, as the approved plan says: a place that fewer than `minimumWeeklyViewers` (20) people explored in a week cannot be paid for, and the page offers the whole country.
- Prices, reservations and what a payer is charged did not change.

## M-225 · 31 December 2026 · Accounts curated by Matlao can be followed from the start

**Authority:** the owner approved the staff testing plan in the project chat, 31 December 2026, 09:34 UTC, with its recommendation on this point. **Changes** the Free follow rule (20 outgoing follows before new followers) for curated accounts only.

- **Why:** curated accounts are there to welcome new members, who could not follow them. On staging fewer than 20 accounts existed, so a new member could not reach the number either.
- **Members keep the rule.** The refusal now says it in full: "This member can receive new followers after following 20 people. They are at 14. We’ve told them someone wants to follow." The last sentence is left out when they switched notices about followers off. Their own notice says how far they are.
- **Unread enquiries** (agent's choice, EA-307): a conversation is new while its notice is unread, so opening either one settles both, and no column was added.

## M-223 · 31 December 2026 · One "Ashaley Botwe, Accra"

**Authority:** the owner approved the plan made after the staff tests, 31 December 2026, 09:34 UTC ("I approve this plan. build, merge and deploy everything as soon as possible"), which keeps the spelling "Ashaley Botwe". For staging; a production release needs its own yes.

**Found:** Matlao's own list of places said "Ashale Botwe". The weekly import knew the neighbourhood as "Ashaley Botwe" and as "Ashalebotwe" and added both. Posts and services of one neighbourhood were spread over three places, and a search in one spelling missed the others (EA-290).

- **Migration 0172** keeps Matlao's own place and its id, gives it the right name and keeps the other spellings as search words. Posts, drafts, services, service areas, promotions, sponsorships and import records move to it. Each moved item is written down in the new table `place_moves`, by id only. The counts before and after must agree, or the whole migration is undone. If staff had joined the place to one of another name, nothing changes. An import that is running, or that waits and touches this neighbourhood, is dropped, because it was compared with the old list: staff start a new one.
- **Only certain cases are joined:** the same name in Greater Accra, and close by or confirmed as the same place by the CETECH open places list. Other doubtful places go to the owner as a list. Nothing is guessed.
- **The import** now follows a place that was merged to the one that replaced it, and neither an import nor its rollback changes a merged place. So the duplicates do not come back.
- **When staff join two places** in Admin › Places, sponsorships move too and every name of the place that goes becomes a search word of the one that stays.
- **An address or filter with an old spelling or an old place id** shows the same results as the new one, and a post form or draft that was open meanwhile still saves.
- **Not changed:** sponsor bands still compare the area in an address with the place's present name only; the area words kept with old advertising measurements, which are history, and places that members asked for and staff have not decided on.

## M-224 · 31 December 2026 · Orders and the shop after the staff test

**Authority:** the owner approved the plan of the staff testing review on 31 December 2026, 09:34 UTC, with its recommendations: one email when the payment of an order is confirmed, sold-out products last with a label, and neutral shop wording until the stock is mainly hair. The plan names the issues; how each is solved below is the agent's choice and open to change.

**First part: orders (issues 5 and 7, and G3).**

- **Cancel an order that is not paid.** The provider is asked first, and the order closes only when it plainly says that nothing was paid. Already paid: the order goes on and says so. A payment in doubt, or no answer: nothing changes. Closing and giving the items back is one step in the database, so two presses, or a press and the worker, give them back once. A quantity the member chose again meanwhile stays.
- **Money that comes after cancelling** is found as before (M-143): the order keeps its payment page's address, is asked about for 14 days, and goes to staff.
- **After a day without a payment** a card order gives its items back too, as a MoMo order always did, and the member is told. When a payment is in doubt they are not given back. When the shop's answer says nothing about the payment, it is asked for a second day before the order closes.
- **MoMo** can be cancelled until proof is sent. The button shows only when the connected Medusa says `can_cancel`, so it stays hidden until that shop has the feature. The sentence "Don't send any money" stays until then.
- **`insufficient_inventory`** counts as sold out by its code as well as by its words.
- **Notices name their order** ("Payment received for order 486"), show when they came and open that order. An order without the shop's number uses the short code on its card.
- **One email** when the payment is confirmed, also when staff continue a late one. Migration 0174 keeps a row for each order from checkout, naming who ordered, and it becomes due in the same transaction that marks the order paid. The worker sends it, tries five times, and sends none about a payment older than two days. Simulated orders get none.
- **Not covered:** orders of the older WooCommerce shop still give nothing back when they close, and cannot be cancelled before payment. If the mail provider takes an email but its answer is lost, the email may be sent again, five times at most. A payment of the wrong amount reads as not paid until Medusa settles it; Matlao then hands it to staff. An order placed before this release gets no email.

**Second part: the shop's pages (issues 16, 21, 36, 37 and 38).**

- "Ask the shop" is always in the shop bar, and "Compare (2)" while products are chosen. "In Compare" opens the comparison; removing is a control of its own.
- The payments are called "Pay now with card or MoMo" (recommended) and "Send MoMo yourself", which is three steps. "Check the name before you approve" and the exact amount stay in view because they protect money.
- "station" is added to a name only when the name does not say it. "You have all 3 that are left." and "Delivery time starts when payment is confirmed." are said where the choice is made. A quantity that is not clear asks for "a whole number, such as 10"; very large needs lead to Contact.

**Third part: the front of the shop (issues 24, 25 and 31).**

- **Neutral words** until the stock is mainly hair: "The Matlao shop", "Useful products, delivered in Ghana". "Shop" is what a product without a category is filed under, so it is never shown as a category. In the shop's own order, products with a photo come first. Which products have photos and categories is decided in the shop's product system, not here.
- **Sold-out products come last**, after everything that can be bought, with the label "Sold out" and "Tell me when it's back". `GET /api/shop` sends them as `soldOut`, apart from `products`, so the feed, posts, search in Explore and the site map stay without them. The filter "Show out of stock too" became "Hide sold-out products". Older addresses with `stock=any` still open the shelf.
- **Countries where nothing is sold** read "not open yet" in the list, and an empty shelf offers "Shop in Ghana" in one press. A browser that never chose still starts on Ghana. Why one tester started on Nigeria is not known.
- **Notifications are offered** (EA-309) on the orders page when a payment came in within the last 30 minutes, and once MoMo proof is sent. Never on an ordinary visit.

## M-221 · 31 December 2026 · Voice notes play before their words are ready, and staff can see why an article is missing

**Authority:** the owner in the project chat on 31 December 2026. 09:05 UTC: "audio playback should be able to be possible even before the transcrription is ready." 09:12 UTC: transcripts should be discoverable by search engines and AI search; members should hear that their voice helps their post reach more people and connects them with their audience; no music, silence or empty audio; they should talk as to a friend, someone close or a client, about the post or related thoughts and preferences. 09:34 UTC: the staff testing plan is approved (issues 1, 3, 8, 18, 19 and 42 here).

- **Changes M-018:** a public voice note plays as soon as the post is live. Until its words are there the player says "Transcript is being prepared", or "No transcript yet" when none is on its way. Private narration still never leaves its owner.
- **The words** stand on the post's own page under "In their own words", whole in the page's text and in its structured data, with the recording's address and length. Matlao promises no place in search results.
- **The transcript is saved as soon as it is made**, before the article is written, so a slow or failed article no longer hides it, and one job pays for it once. When the author typed the words, the article still comes from the recording (M-105), but a repeated attempt writes from the author's words.
- **Silence and music:** the recorder tells the member when it hears nothing. A file with under one second of sound is refused before the post goes live. When nobody can be heard speaking (four words or fewer), the post stays up, no article is written and the author is asked for a new recording (agent's numbers). A song with words is not recognised as music.
- **Formatting buttons** in Studio and in the article editor work on the selected words, also with Ctrl or Cmd and B or I.
- **Reasons beside waiting buttons** in Studio, Contact and the staff article panel.
- **Staff articles:** the panel says who locked an article, and account managers keep editing curated posts, as M-020 decided and the server already allowed. The AI writer keeps the first article it writes for a curated post that a manager had already worked on; it used to be paid for and thrown away. It lists each AI attempt with its result and cost. After three paid attempts without an article (agent's number) the AI writer stops on that post until somebody adds the words of the voice note or writes the article. An attempt the provider did not answer does not count.
- **Missing transcripts:** staff may write down the words of a live, public voice note that has none. The author is told and it is audited. They can never do this for private narration or change words that exist.
- **Not done:** bold and italic that only partly overlap leave a loose mark; replacing the recording of a live post; telling songs from speech; a transcript for a post beyond its plan's monthly articles, unless staff add it.

### M-225 addendum · 31 December 2026 · Two-step sign-in is set up in the same tab

Issue 15 of the staff test; same approval, 09:34 UTC. Migration 0176.

- The person goes to AccessLobby's own set-up page and comes back to the page they were on, still acting for the same account or organisation. The reminder now also shows while acting for an organisation, because it protects the person.
- **It is not a sign-in.** The answer is read before every rule about sessions, so staff whose last password is old are not asked again and nobody is signed in or out by it.
- **Only the same person counts.** AccessLobby's page lets somebody else take over ("Not you?"). Then nothing is saved.
- **A session can run out during the set-up** (an app has to be installed first; found by the independent review). The quiet return (M-051) then brings back the same person, and only that person, to the same page and account, also an organisation or an Account page. Where session renewal is off, the person signs in again. Staff whose password limit passes meanwhile enter their password again and start in their own account.
- **Matlao keeps the time of the set-up** (`identities.two_step_set_at`), because AccessLobby's signed claims do not mention the new step until the next sign-in. The outcome passes through the browser, so this time only ends the reminder. It is no proof and must never give a right. A newer password-only sign-in brings the reminder back.
- **Not proven:** the real AccessLobby. Everything ran against stand-ins that follow Keycloak's documented answers.

### M-225 addendum · 31 December 2026 · Notifications are offered after a first enquiry or order

Issue 42 of the staff test, same plan, no migration. The offer comes once for each person on a device, never on arrival, and not when notifications are on, blocked, switched off by staff, or when the member does not want enquiry notices. A device counts as on only while Matlao still sends to it for this account, so the next person on a shared phone gets their own offer; somebody acting for an organisation is not offered to take a device from their own account. The browser is asked only after a press. That it was shown is kept on the device, not on the server (agent's choice).

### M-226 addendum · 31 December 2026 · Sponsoring a page

Issue 41 of the staff test; same approval, 09:34 UTC. The page says why sponsorship doesn't change rankings, that an empty name uses the account's name, the booked days as dates beside the price, and every day that is already taken. Prices and rules did not change.

### M-226 addendum · 31 December 2026 · Real counts during and after a run, and "Change who sees it"

(issue 26 of the staff test; same approval, 09:34 UTC; the owner asked for real counts and for suggestions of another or wider audience at 09:23).

- **Real counts only**, beside the range the budget bought. Something spent reads "less than 1%", never 0%.
- **Where it shows is said** for phones and laptops. Found: a phone shows a promoted post in the Feed only after every sixth post, so staff with a short Feed saw none; and an area promotion shows only in Explore, because no other page knows an area. A promotion for one area without Explore is now refused, as it could never show.
- **"Change who sees it" is free.** The post, prices, dates, counts and charges stay, so staff do not review it again. Chosen instead of cancelling and buying again, which would need a refund and a second review. The refusal for places almost nobody explores applies to a new place, never to widening to the same country.
- **A change is suggested only when Matlao's counts show clearly more visits for it** (at least five and a quarter more) than for the audience chosen now, and no number is promised. Explore openings without a search or filter are recorded apart, because they show nothing paid. When nothing would help, the page says so.
- **Unused money** stays on the promotion as before (M-099).
- No migration. Not decided here: whether services show in Explore promotions, and whether bookings count as results.

### M-223, second part · 31 December 2026 · Finding people and places by typing, and Following for visitors

**Authority:** as above; issues 20 and 30 of the approved plan.

**Found:** the feed's and Explore's filters were long lists to scroll, holding only what came with the page (EA-291). In Explore people stood last, below every photo and the shop, also when somebody's name was typed (EA-292). A visitor who opened Following was asked whose posts they want to see, with no way to sign in there (EA-293).

- **One field** (`PickField.tsx`) for a person and for a place: type the start of the name; a place in any of its spellings. It works with the keyboard alone and says how many matches there are. Escape closes the list, not the filters. A name typed out in full counts without being pressed, also when the connection is slow, unless two share it; other words left in Explore's place field are searched as they are, and in the feed a note says to choose.
- **Results** have the headings People, Services and Posts, each with its number; "24+" means that there are more. People come first when the words are somebody's name: the server says so in `peopleFirst`. A word for a look, a trade or a place that is surely meant is no name by itself, so "Ashale" and "braids in osu" lead with the work, and nobody leads a search for braids by taking the handle @braids. Every typed word must be in the name, so "Benjamin osu" shows Benjamin below. Above the other results four people show, the rest on request.
- **Following** for a visitor says "Follow people to see their new work here", with Sign in and Browse all posts. The address keeps `?feed=following`, so signing in, a refresh and Back return there.
- **Place suggestions** put places on Matlao's own list, then larger ones, before unknown hamlets.
- **Speed:** median of 20 searches on a local PostgreSQL with 23,000 places and 6,000 made-up posts, before and after: "Ashale" 26 and 27 ms, "Benjamin" 12 and 10 ms, "braids in osu" 24 and 25 ms. No page makes a new request when it opens; typing in a field makes one after a short pause. Following opened from an address reads the ordinary feed first, one request more.

### M-226 addendum · 31 December 2026 · What a buyer agrees to when paying for promotions

- **Several at once** use the stamp that plan changes (M-190) and sponsor pages (M-211) already use: the server works everything out again and buys only what the quote showed. The stamp's id is the bundle's id, so asking twice pays once. No migration.
- **A single promotion** keeps its draft, which is made and paid only on the prices and days its summary showed. The server checks this, not the page.
- A page left open during the release: for several at once it is asked to refresh and nothing is charged; for a single promotion it does not send what it showed yet, so only a reloaded page is covered.

### M-226 addendum · 31 December 2026 · Services in Explore promotions, and bookings as results

**Authority:** the owner, 31 December 2026, 13:03 UTC: "yes do this", to showing the service in Explore too and counting bookings in the results. This settles the two points the addendum on real counts left open. At 13:19 UTC the owner also decided that bookings stay free in promotions: "yes. only counted". The seller's new-client booking fee (M-133) is separate and applies as usual.

- **Explore** shows the author's service or product at the foot of a promoted result, with the row of M-220 made smaller, so the post stays the main thing. Opening it counts as opening the post, as it already does between Feed posts. The prices did not change.
- **A booking counts** when a member who saw the promotion booked any of the payer's own services within the promotion's window, the same one as for enquiries, and paid the booking fee. A refunded booking leaves the count. It is worked out from the bookings and views Matlao already keeps, so there is no migration and past promotions show theirs too. All of the payer's services count, not one, because the author may change the service on a post and Matlao keeps no history of that.
- **Only for one's own post or service.** Somebody who promotes another person's post does not see that seller's paid bookings. This was chosen for privacy while building; the owner can change it.
- **Repaired:** an enquiry about a promoted post that is no longer public, that staff flagged, or whose author's profile is hidden is no longer charged.

## M-228 · 31 December 2026 · Matlao's booking fee above GHS 1,000 is 7%

**Authority:** the owner in the project chat, 31 December 2026, 13:19 UTC, on "then 5% on the part above GHS 1,000": "make this 7% instead of 5%".

**Replaces** only that rate in M-133 (21 December). The rest stays: each seller's first 50 new clients free, then 5 a month, then 10% of the service price up to GHS 1,000, at least GHS 5, no cap; returning clients and the seller's own link are never charged. A GHS 3,000 service now costs the seller GHS 240 instead of GHS 200.

- **Two places hold the rate.** The code's own number is 700 now. Saving Admin › Bookings stores every number, so a server with saved settings would have kept 5%: migration 0179 changes a saved 500 to 700. Any other saved number was chosen by staff and stays.
- **Bookings already made keep their fee** (agent's reading, told to the owner). The fee is written on the booking when it is made and never worked out again. A test pays and confirms an old booking after the change.
- **What sellers read** in Bookings › Take bookings comes from the same setting, so it changes by itself. No help, legal or staff page names the rate.
- **Rollback:** set the number back to 500 in Admin › Bookings.

## M-229 · 31 December 2026 · Pages show what is seen first, first, and the speed targets

**Authority:** the owner in the project chat, 31 December 2026: "learn from this" (15:16 UTC), on the CETECH shop's speed work, and "make this better too" (15:19 UTC), on the home page and Explore.

**Targets, for a slow phone** (Lighthouse's slow 4G, processor four times slower): the main content of a page within 2.5 seconds; adding to the bag, and checkout after the address, in about 1 second and 2 at most. Better where possible.

**What was wrong.** A page's first drawing waited for all 15 to 18 style sheets, and those, 230 KB of scripts, a font and every photo near the screen shared one slow connection.

- **Visitors.** The web server sends a public page with the styles it uses inside it. The main photos come next, then the whole sheets and the scripts, then the other photos. A touch or a key starts the scripts at once, and the scripts never wait longer than 1.5 seconds. It changes only a page that looks exactly as expected; any other goes out as Next.js made it. `MATLAO_FIRST_VIEW=off` leaves the order as Next.js made it, without a release; the page still passes through the server's request to itself, which only a revert removes. That request has a door of its own (`ops/web-connections.mjs`), so that a restart cuts nobody off. M-175 had found that putting *all* styles inside the page made it slower; only the used ones are a third of that.
- **Presses before the page works.** Seeing the page about 1.5 seconds sooner while its buttons answer about 0.4 later makes the time in which a press does nothing longer (0.9 to 2.8 seconds on the product page). So every press in that time is kept and done in order once the page runs, not only the last one as since M-175: "One more" and then "Add to bag" puts two in the bag. The same button again counts once, also when the second press comes just after the scripts have started, except where each press counts (`data-each-press`). Choosing something in a form drops the presses before it. A link leaves the page, and the presses with it.
- **Members.** Their pages ask for their first answers as they open instead of after the scripts. Nothing about a member is read on the web server, as M-175 decided.
- **The shop.** Matlao makes two small copies of a product photo and keeps them beside the members' photos. An address exists only for photos of products in the shop, on the shops' own sites, so nobody can have another file fetched. Without a copy within 2.5 seconds members get the original.
- **Not changed.** Checkout still makes its Medusa and Paystack calls one after the other: about 1.5 of the 2.2 seconds of "Pay now" are theirs, and money comes before speed.

**Rejected:** next/image for the shop's photos (the web server would do the work beside making pages, for any address of the allowed sites); reading a member's data on the web server (faster still, but it reverses M-175); loading the scripts before the photo (the photo then comes a second later).

**Rollback:** `MATLAO_FIRST_VIEW=off` for the first part; `MATLAO_SHOP_PICTURES=off` for the photos (not an empty media folder, which would also stop the copies of members' photos); the rest is a revert. No migration (0180 unused).

## M-230 · 31 December 2026 · Three truths kept apart: what was asked for, what exists, and why

**Authority:** the owner in the project chat, 31 December 2026, 15:53 UTC: a complete audit of the project, and records that are "living, up to date regularly enough and not forgotten". Business truth, technical truth and decision history are to be compared continuously, and the latest code must never overwrite the original business intention.

**Replaces** one rule of M-159: "If a document disagrees with the code, correct the document". It still holds for pages that describe the code. It no longer holds for what the owner asked for.

- **One page of requests**, [what was asked for](../knowledge/REQUIREMENTS.md): 23 lines with their decision, code and state. Four are not met as asked: search engines are still kept out (R-103), Matlao's shop asks for sign-in before buying (R-038), how members abroad pay is not settled (R-118), and some limits can't be changed by staff (R-119). None is changed here.
- **A check on every pull request** refuses a decision from M-230 on that this page doesn't name. It can't tell whether a line is true; the reviewer does.
- **Every third day** the lessons task compares the page with what changed and reports only differences. No new scheduled task was added.
- **The private part** (companies, money, other teams' systems, open weaknesses) stays outside this public repository. AGENTS.md says where it starts.
- **Corrected on the way:** our Paystack page said one webhook address for each mode. An account can have several, by Paystack's guide read this day. Read, not tried.

No product code, setting, data or server changed.

## M-231 · 31 December 2026 · Repairs after the second staff test of staging

**Authority:** the owner sent the result of the second staff test on 31 December 2026, 20:53 UTC, under the approval of 31 December, 09:34 UTC, to repair what staff find and put it on staging. About 34 of the numbered items worked. These are the ones that did not, each compared with the code first (EA-340 to EA-348).

- **A sign-in that an open page waits for keeps the account the person acts for.** M-219 did this for a deletion, but only while the old sign-in was still open. AccessLobby can end that one while the new password is typed, and the page's own check, every three seconds, then closes it on our side first. The new sign-in found nothing to continue from. It now also reads one that ended within the last hour. The same holds for every sign-in that returns to `/auth-complete/`. An account the person may no longer act for is left out. We proved the fault and the repair with a test and a browser journey; that it was exactly this order on staging is our reading, not measured.
- **A profile picture is asked about unless everybody has already been shown the photo.** New uploads can be opened by everyone who has the address, so the question of M-222 stayed away for them. The owner did not ask for this wording; staff did.
- **A voice note that is too short is refused on the phone, with its length,** before it uses anybody's data. A file's header can be wrong, so a short one is decoded first; what the browser can't read, or is over 20 MB, goes to the server, whose own check stays.
- **A control that would be refused says so first:** switching into a sample organisation, and a product or service on a curated account's post.
- **Both booking fees stand on the opened service, and on the profile's service card,** when they differ. The Explore card keeps "fee from". This replaces "From GH₵15 to book" of M-222.

**By design, not changed:** Explore shows no promotions when somebody filters by price or home visits, because a paid post is not matched against them; that is now said. The bar at the bottom of a phone 320 pixels wide scrolls sideways; the owner decided on 31 December, 20:54 UTC, to leave it.

**Not built:** views of a promotion for each place it shows. It needs a new column.

No migration, setting or price changed.

### M-172 addendum · 31 December 2026 · One refused file no longer sends an alert

**Authority:** the owner asked what a staging alert about one file was (31 December, 20:18 UTC). Chosen by the agents and told to the owner, who can change it.

- **Why.** Since M-221 a recording without sound is refused, which is Matlao working as meant. It still sent the same alert as a real failure. Alerts that need nothing teach people to ignore the ones that do.
- **Now.** A file refused for its own fault, and a post held back because of its file, alert nobody and are not sent to error tracking. Three or more of a kind within an hour send one alert, at most once an hour: then something of ours may be refusing good files. The number is in the code (`REFUSED_FILES_ALERT`).
- **What counts as the file's fault:** no sound, damaged (ffprobe ends with 1, ffmpeg with 69), too long, too large, a voice note under the plan's minimum, an upload that was never finished. In the log and on the job these are `file_refused`.
- **Unchanged.** What the member reads, and the alert for every other failure: storage, a program that is missing or fails in another way, a file that takes too long to prepare, a file that was not ready within 30 minutes.
- **Known.** One silent recording in a submitted post makes two refusals of different kinds, counted apart. A member who tries three bad files in an hour does cause one alert. If something of ours refused good files on a quiet day, fewer than three in an hour, only the log would show it.

### M-223, third part · 31 December 2026 · The names of eighteen Accra places

**Authority:** the owner filled in the list "Accra place names to check" and sent it back on 31 December 2026, 21:11 UTC. For staging; a production release needs its own yes.

**Found:** the import filed eighteen places under "Medina Estates", its name for Madina. Five of them were on Matlao's list already, some were misspelt and one was no real place (EA-294).

- **Accra** is the town of all of them. The import now shows whatever lies near Madina as Accra too, so the label does not come back.
- **One place instead of two:** Adjiringanor, Dome, East Legon, West Legon, and "La Bawaleshie", the owner's spelling, for Bawaleshie. Every other spelling stays a search word.
- **Names:** Mempeasem, North Dzorwulu and "Parakuo Estate" (singular, as the owner wrote it). Paraku Estate is a different place and is not joined to it. Okpoi Gonno, Otinshi, Ayido, Tesa, Anumle, Nkwantanang, North Legon and Papao keep theirs.
- **Oko** is the Okoman beside Dome and Kisseman. The Okoman in Ga South stays separate. Matlao's own Dome had been given the map position of another Dome, near Amasaman, 16 km west (found by the independent review); it gets its own position back, and the next import adds the other Dome as a place of its own.
- **"Industrial Area"** can't be chosen any more. If something uses it on the day of the release, it stays and the migration says so. North, South and Tema Industrial Area stay.
- **Migration 0181** makes the confirmed places Matlao's own, with a position, and moves everything from the imported copies to them, written down in `place_moves` as in 0172. The counts of every place must agree, or all of it is undone. Where nothing was imported yet, the places are added, so a first import recognises them. A name that staff gave meanwhile is left alone. An import that is running, or that waits and touches these places, is dropped.

## M-232 · 31 December 2026 · One shared place ID beside a delivery address, and members' places for the public list

**Authority:** two decisions of the owner, each made on a decision card on 31 December 2026, 21:52 UTC: "Yes, start after the opening" to one shared place ID beside every delivery address, and "Yes, once staff approve them" to places added by members going into the public places list. The owner had asked to answer and finalize the discussion with the Delivery Engine team.

- **The shared ID.** Shops and ERPNext keep the same ID, `cetech_place_id`, beside the words of an address. It comes from [CETECH open places](https://github.com/WB-DevWorld/cetech-open-places). An address without one stays valid, the customer's words stay on the order, and the ID decides no price, delivery choice or tax. All teams agreed on [the final text, 13 points](https://github.com/WB-DevWorld/POII/issues/446#issuecomment-8266034892).
- **Order of work, after the opening.** The Delivery Engine team publishes its region table, the list of old IDs and the town above an area. Medusa repairs the old ID that stays behind when staff correct an address; no shop sends IDs to its live system before that. Then Matlao builds its part.
- **Matlao's part.** The ID goes into the address's `metadata`, only when the member chose the place from the list. The town stands in `city`, where the area stands today; the area stands first in the second address line, then `; ` and the rest. Next-day and same-day send the region `Greater Accra`. The Medusa and Bridge teams are told before the address lines change.
- **Members' places. Condition: nothing is shared publicly until the terms of service say so.** They don't mention it yet. The list is under the ODbL, so a place once published can't be taken back. Only places approved by staff go, with name, other names, region, district, nearest town, position and how it was checked, never who asked for it. The Delivery Engine's staff decide what enters their list ([issue 358](https://github.com/WB-DevWorld/cetech-woocommerce-delivery-engine/issues/358)).
- **Found on the way, not built.** Where GeoNames and the open list both have a place, the import keeps GeoNames' spelling even when the open list's name is confirmed; the confirmed name should win. The import notes its own day, not the release of the list.

Nothing is built. No code, setting, price or migration changed.

## M-233 · 1 January 2027 · Creators correct their transcripts; the article's AI reads both versions

**Authority:** the owner in the project chat, 1 January 2027, 12:12 UTC. AI mishears. The creator's corrected text is what the public reads; the AI's own text is kept and still given to the article's AI, beside the correction, when the correction came before the article was started. Nothing may be overwritten silently.

- **Three things are kept apart** (migration 0182). `transcript_versions` holds what the AI heard, once for each recording and never changed, and every version by the creator or by staff, with its time. `posts.creator_transcript` is the creator's text. `posts.narration_transcript` is the one shown, the creator's whenever there is one. Each AI article records which two versions it was written from.
- **The article reads both.** They are read in the moment the writer starts. The corrected text decides wherever the two differ. The AI's text only helps to understand it: the writer may not take names of people, contact details, prices or personal matters from it alone, because the creator may have removed them on purpose. A later correction never changes an article that is being written.
- **Before posting,** Studio can write the words down so that they are corrected before the article starts. Only when the creator presses, because it sends the recording to the AI before there is a post. It is made once for a recording and used again when the post goes live, so it costs nothing more. (A recording without a voice that is never posted is missing from the month's AI total in Admin.) Posting without it works as before.
- **After posting,** the creator corrects the words on the post's own page. The article stays as it is. When it was written before the correction the creator is offered a new one. It needs a press and a yes, counts as one of the month's AI articles (once for each correction, also when it is tried again), and replaces the article only when it is ready. An article the creator edits meanwhile wins. A new article waits for the creator's approval again.
- **Only the author sees** the AI's text and the earlier versions. They are deleted with the post or the recording and are in the download of the account's data.

**The agents' choices,** which the owner can change: the button in Studio instead of doing it for everybody; a new article counts towards the month; no public label that a transcript was corrected.

**Limits.** Posts from before keep their text as a version, without a time, at their first correction; they are not filled in beforehand. Older articles don't say which version they used. A recording on a live post still can't be replaced.

**Rollback:** revert the code. The table and the two columns can stay.

## M-240 · 1 January 2027 · One controlled way of taking software updates, for every project

**Authority:** the owner in the project chat, 1 January 2027, 19:06 UTC: updates are checked and applied automatically and on a schedule, with four levels (fully automatic, automatic after testing, approval required, restricted), as a capability for the whole group. Each project keeps its own policy and its own control over releases. "Do not simply enable automatic updates everywhere."

- **Where things are.** The shared rules and the stop for everybody are in `WB-DevWorld/Monitoring-Stack`, `updates/`. The list of projects stays private. Matlao holds a policy (`.github/update-policy.json`) and a small workflow, pinned to a commit of the shared rules.
- **Dependabot finds, our keeper decides.** Dependabot is already used by six projects. Renovate can do more, but needs write access to every project and would replace what exists. The old `dependabot-auto-merge.yml` never started since 2 December, knew no levels, hours or pauses, and is removed.
- **Matlao's policy (the agents' choice, which the owner can change):** levels 1 and 2 merge to `main` by themselves, one in a run, Monday to Thursday from 01:15 to 06:00; level 2 after 4 days; security repairs on any day. Framework packages count one level higher. The sign-in and database libraries (`jose`, `pg`, `drizzle-orm`) always wait for approval.
- **Unchanged:** M-138 (owner paths wait for the owner, so base images and workflows are level 3) and M-139 (every release of matlao.com is approved by the owner). Updates reach staging with Matlao's next release, because teams take turns on that server.
- **When it goes wrong:** the tests of `main` run again after each merge; if they fail the keeper stops and opens an issue. It does not revert by itself, because GitHub does not test a pull request made with a workflow's token. Staging goes back to the version before when a release fails; that existed already and does not undo a database change.

**Limits.** The real merge, the tests it starts and the record branch are proven only with a made-up GitHub in tests, and by a read-only run over the two open updates. Servers, Docker, Dokploy and the WordPress shops are not covered yet.

**Rollback:** remove the workflow. Dependabot goes on proposing.

## M-237 · 1 January 2027 · Shown clips are limited by their short side and by their weight

**Authority:** task T06 of the four-country launch audit, started by the project's coordinator after the owner chose on 1 January to open in four countries on one day. The limits are the audit's; the details are the agent's and can be changed. Replaces the video size named under M-031.

- **What was wrong (VERIFIED on staging's own clips).** Only the width was limited, to 1280. A wide clip became 1280 × 720, but an upright one, as phones film, stayed 1080 × 1920 and had no limit on its weight.
- **Now:** at most 720 pixels on the short side and 1600 on the long side, never enlarged, with a ceiling of 2 Mbit/s for the picture. 1600 lets a tall phone screen keep its 720 across; a very wide clip may be a little larger than before, under the same ceiling.
- **Colours are always 8-bit.** Newer phones can film in 10-bit colours. The old settings kept them (VERIFIED with a made clip), and many phones and browsers cannot play such H.264 files.
- **Measured** on staging's 35-second upright clip: 21.9 MB with the old settings, 9.6 MB with the new ones, and it took less time to make. Another upright clip of 18 seconds went from 10.9 to 5.0 MB, a wide one of 43 seconds from 14.4 to 11.6 MB.
- **Not done:** clips already prepared keep their file. A second, smaller copy for Data Saver is the next step, if wanted. The frame rate is left as filmed.

**Rollback:** revert the code. No stored file depends on it.

## M-234 · 1 January 2027 · Audit of a launch in four countries with the shop off

**Authority:** the owner asked on 1 January 2027, 13:02 UTC, for an audit and a plan, with no change of architecture and no disruptive test. This entry records what is being considered. **It decides nothing.**

- **Under consideration:** opening in Ghana, Nigeria, Kenya and South Africa at the same time as a social platform. The shop is off, is kept, and can return without a rebuild. Plans, promoted posts, featured accounts and advertising of our own apps and services keep working.
- **Still in force until the owner answers:** "all of Ghana at once" of 28 December 2026, plan payments through Medusa (M-150), and Rankings content after the launch (19 December 2026).
- **Two separate questions.** Whether Matlao can technically launch, and whether it is commercially and operationally ready, are answered apart. The report and its roadmap are with the owner, outside this public repository.
- **What the audit proposes, each waiting for the owner:** the social app free in all four countries on one day, with sales in Ghana first; plan payments straight through Paystack while the shop is off; local price lists; outside links for our own ads, approved by staff; featured places sold one by one only later.
- **Kept whatever is chosen:** one Matlao with one database for all countries; payment never moves a place in a ranking (M-132); turning the shop off never turns off plans or Promote (M-218).

Documents only. No code, setting, price or migration changed. EA-354 to EA-359 were reserved and are not used.

### M-234 addendum · 1 January 2027 · All four countries open free, with sales in Ghana first

**Authority:** the owner chose "All four free, sales in Ghana first" on a decision card, 1 January 2027, 18:18 UTC.

- **Decided.** The social app opens in Ghana, Nigeria, Kenya and South Africa on one day, with the shop off. Plans, promotions and ads sell in Ghana first, then in the other countries one by one.
- **Replaces** "all of Ghana at once" of 28 December 2026 (M-212 addendum). There is still no fixed date: Matlao opens when it is ready.
- **Why.** Local payment in the other three countries needs a local business and a bank account, which takes longest. The social app doesn't need it.
- **Not decided by this:** plan payments straight through Paystack (M-150 stays), local price lists, outside links for our own ads, featured places sold one by one, and who pays for the legal check. It approves no release to matlao.com.
- **Follows from it:** paid features need a switch for each country before the opening, checked by the server.

## M-238 · 1 January 2027 · New members say that they are 18 or older

**Authority:** the terms, which the owner approved on 23 December 2026 (M-152), say that members are 18 or older, and nothing asked. On 1 January 2027 the owner decided to open in four countries on one day; the agents then put this on the work list. How it is asked was chosen by the agents.

- **One box on /join/,** "I am 18 or older", empty at the start. Every "Create an account" leads there, also while sign-up is open to all: one page more than before, in exchange for an answer that nobody gives by accident.
- **The server decides.** No profile is made without the answer, whichever way somebody arrives. Somebody new who pressed Sign in comes back to the same box and finishes with one press; that page asks for no code and closes for no country, because the server checked both first. An invite code is not used up before that.
- **Before AccessLobby, not after,** so that nobody makes an account there only to be turned away. AccessLobby itself is not changed: it serves other apps, with rules of their own.
- **An address that already holds the answer does not count.** The browser says whether the visit came from Matlao. This stops a link that answers for somebody; it can't stop a person who says something untrue.
- **Kept:** the time of the answer (`identities.age_confirmed_at`), in the member's own copy of their data. No date of birth: it would be more personal data, and no better proof. Somebody who doesn't tick the box leaves no record. The time goes when a deleted account is removed for good.
- **Members from before are not asked** and have no time. Somebody who comes back after their account was deleted joins again, so they are asked again.

**Open, for the owner and a lawyer:** whether saying so is enough in Ghana, Nigeria, Kenya and South Africa, or a country wants more; and whether members from before should be asked too. Nothing here says that the law is met.

**Privacy notice 1.3** names the answer. Its words are the owner's to approve, with the exact commit.

**Rollback:** the previous release ignores the two new columns of migration 0185. Roll back the web app and the API together: an older Join page doesn't send the answer, so nobody new could join through the new API.

## M-235 · 1 January 2027 · Plans, promotions and ads are sold country by country, Ghana first

**Authority:** the owner chose "All four free, sales in Ghana first" on a decision card, 1 January 2027, 18:18 UTC (M-234 addendum): the social app opens in Ghana, Nigeria, Kenya and South Africa on one day, with the shop off, and sales start in Ghana, then elsewhere one by one. The owner had asked before that turning the shop off never turns off plans or promotions, and that each has its own control.

- **Three switches for each country:** plans, promotions, and sponsored pages (ads), under Admin › Countries › What is sold where, beside who may join from there. Setting `sales_countries` in `commercial_settings`; no migration. Until an admin saves, only Ghana sells. A setting that can't be read sells nothing.
- **The server refuses the payment,** by card, wallet and plan credit, one or several promotions, extra team seats, and Data & Intelligence plans (both go with plans). The page says "Plans aren’t sold in Kenya yet. Everything free works as usual." Money can't be added to the wallet where none of the three is sold, because wallet money is never paid out; the owner of a connected store still can, for its fees.
- **Nothing already paid or started is touched.** Paid plans, running promotions, free extensions and open payment pages go on. Moving down and cancelling work everywhere. A plan can't be renewed while plans are off in that country.
- **Apart from everything else:** the shop's switches (M-218), who may join (M-129), the countries a promotion can be shown in, and the switches that close a sale for all of Matlao. A country switch can close a sale; it never opens one that is closed everywhere.
- **The sales part of joining.** Where something isn't sold, menus, the profile and the feed's own offers don't suggest it. The free month for invited businesses (M-135) is not a sale and stays.

**The agents' choices,** which the owner can change: both the country a person connects from and the one on their account must sell, so changing a setting opens nothing, and somebody from Ghana can't buy while travelling in a closed country; an organisation without a country goes by the person acting for it; somebody whose country isn't known at all can buy, as they also see Ghana's prices, and that has a switch of its own; accounts curated by Matlao are not held back.

**Limits.** Bookings and a connected store's fees are not part of this. Visitors who aren't signed in may still be offered a look at the plans, which asks them to sign in. Links such as "See plans" beside a limit stay, and the page then says that plans aren't sold there. Somebody with money in the wallet in a closed country can't spend it on what is closed, and an account with a balance can't be deleted; the page then sends them to support, unless an admin has allowed giving up what is left (M-177). Reminders about a plan or seats that end still say to renew, and the page then says it isn't sold there.

**Rollback:** revert the code; the saved setting can stay. To sell everywhere as before without a release, turn the switches on.

## M-236 · 1 January 2027 · Kenya and South Africa: places, phone numbers, Promote audiences and notice times

**Authority:** the owner chose on 1 January 2027, 18:18 UTC, to open the social app in Ghana, Nigeria, Kenya and South Africa on one day (M-234). This prepares it. It releases nothing on matlao.com and sells nothing in a new country. The choices below are the agents'; the owner can change each.

- **Places** (migration 0184). 1,861 places: all 47 counties and nine provinces, the towns, and the everyday names of neighbourhoods in Nairobi, Mombasa, Johannesburg, Cape Town, Durban, Pretoria and Soweto. The neighbourhood names were written by an agent and a local person has to check them. The towns come from GeoNames (CC BY 4.0) with their positions. The large cities alone can't be chosen for a post, as Accra can't.
- **The same name in two cities** stays two places: Rosebank in Johannesburg and in Cape Town. The filter for an area goes by name, as it did, so it shows both.
- **The import** now gives a position to a place without one only when the record lies within 45 km of its city. Before, a namesake far away could match.
- **Phone numbers** are read the way people write them in the member's own country: 024, 080, 07 and 082. An organisation without a country is where the person acting for it lives. When neither is known it counts as Ghana, and then 07… and 08… are asked for again. Anybody elsewhere types the calling code, because a guess could send a private message to a stranger. The shop's delivery phone stays Ghanaian; the shop delivers only there.
- **Promote** offers Kenya and South Africa as an audience, for the whole country, a city such as Nairobi, or an area. A city could not be picked before, in Ghana either. A promotion for a city shows to people who explore that city by its name; one for an area goes by country and name, as it did, so two areas of one name share it: Huruma in Nairobi and in Eldoret. What may be sold in which country is a separate piece of work (M-235).
- **Notice times.** Quiet hours, the daily limit and the daily summary follow each member's clock: the time zone they chose, else the only one their country has, else Accra. An organisation that set neither keeps the clock of the person whose device was added last; with people in several countries it should choose its own. Before, everybody was on Accra's. The hours themselves did not change.
- **Studio** opens the place list on the member's country and gives examples from there. `account.country` in `GET /api/auth/me` carries it.

**Limits.** A member in a country that lists several zones, such as New Zealand or Germany, and who chose none is still on Accra's clock. The neighbourhoods have no position until a place import has run, so “Use my location” finds the towns first. An import that waits for staff when 0184 runs is dropped; a new one has to be started. Where Kenyan or South African places were imported before, Admin › Places › “Merge every imported copy” joins them.

**Rollback:** the steps are at the top of migration 0184. Retire the places, never delete them.

## M-239 · 1 January 2027 · The list of places updates itself when a change is harmless; only the rest waits for staff

**Authority:** the owner in the project chat, 1 January 2027, 19:06 UTC: the check for updates and the update itself should be automatic and on a schedule when it affects nothing and goes well, with control, records, notices and a way back, and never switched on blindly.

**This changes an earlier rule.** Since M-092 (8 and 13 December 2026) staff had to review every import, and nothing changed until they activated it. From now on they review only what may do harm or looks unusual. Everything else in M-092 stays: our own copy of the sources, our own place IDs, staff corrections win, a post needs a fine place.

- **Each week** the worker downloads the sources, compares them and applies the harmless changes in the same step: new places, more names, small corrections, and places that a source dropped and nobody uses. It is recorded in the audit without a person's name, and Admin › Places shows it with examples and Roll back.
- **Waiting for staff, by kind of change:** a new name, town or region for a place that a post, draft, product, service, promotion or sponsorship uses, or for the town it is shown with, a move of more than 2 km, or its removal; any place that moves more than 10 km, can't be chosen any more, or is suddenly a large town, with the neighbours that would be shown as part of it; a place of our own that would get a position more than 15 km from its city, or whose city has none, and then everything that record says; text that doesn't look like a name; what staff rolled back before; the first places of a country; and far more changes in one country than in a normal week.
- **Everything waits** when no earlier import is active, when the changes, new countries aside, are more than 5% of the list (at least 1,000), because then a source is probably broken, or when a last look finds that something in use would lose its place. Then nothing is applied. On a site where no import was ever activated, such as a new one, a person still starts it.
- **What waits never blocks the next check.** The next one looks at it again and replaces it. When staff discard single changes they are not asked about the same ones again. Discarding a whole import only means not now.
- **Notices.** The Overview and the menu count what waits, and the people who get alerts are told once after each check that leaves something. A failed check is told too and tried again a day later.
- **Roll back** no longer takes away a place that somebody uses by now, and what was rolled back comes back only through staff. Places it added that nobody uses are taken out again, also while drafts without a place exist ([L-72](../retrospective/LESSONS_LEARNED.md#l-72)).
- **Migration 0186** adds two columns to the imports, one to their changes and a small table of declined changes.

**The agents' choices,** which the owner can change: it is switched on by default, with a switch in Admin › Places; the limits above, set without having seen many real weeks (`places-safety.ts`). A limit that is too low only gives staff more to look at.

**Limits.** Staff decide everything that waits together, not one change at a time. When they discard a doubtful match, that record does not become a place of its own. A promotion bought in the very second of an update can end up on a place that was just dropped; posts and services can't. Only the last import that changed something can be rolled back. The real downloads can't be reached from the agents' machine; the first real check is on staging.

**Rollback:** switch "Apply harmless updates by themselves" off, or put the code back; the columns and the table can stay.

### M-234 second addendum · 1 January 2027 · A late country follows

**Authority:** the owner chose "Yes, the late one follows" on a decision card, 1 January 2027, 19:45 UTC. It changes the first addendum.

- **Decided.** Countries that pass their checks open free on the same day. A country that isn't ready stays by invitation and opens when it passes. The others don't wait for it.
- **Two gates,** agreed in writing by the other projects' teams on 1 January: the first is for the free app, and includes the privacy and legal check, because personal data is held from the first sign-up. The second is for anything that takes money or moves goods, one country at a time, Ghana first.
- **Not decided by this:** who owns each country, and any release to matlao.com.

## M-241 · 2 January 2027 · Matlao suggests an organisation to businesses

**Authority:** the owner, 2 January 2027, 00:29 and 00:46 UTC, in the AccessLobby project, passed on word for word. Members who are not individuals should be encouraged to use an AccessLobby organisation, which helps with verifying and managing them later. A business that is already here keeps its page, followers and history. From now on any app that makes accounts for something that is neither a person nor an AI uses an organisation in AccessLobby, which knows several kinds.

- **Four places suggest it:** the first question in a new member's feed, the products and services page while it is empty, the plans compared for businesses, and Account, which now says what an organisation is for and where to make one.
- **Always a suggestion.** Nothing waits for it. Somebody who works under their own name is told that they don't need one.
- **Only where organisations are switched on** (`MATLAO_ORGANIZATIONS`), and only to somebody acting as themselves. Staging has it on; matlao.com has it off, so nothing changes there until the owner switches it on.
- **No extra request.** `GET /api/account/links` adds `organizationsUrl`, AccessLobby's page for organisations. It opens in another tab, and Account reads the list again when the person comes back.
- **Honest about today's limit.** Account says that a new organisation starts with an empty page. Keeping an existing business's page was not built yet; see the addendum below.
- **Accounts that are neither a person nor an AI, today.** Curated accounts that staff make or import, and sample organisations on staging, have no AccessLobby organisation. Nothing about them changes here; what the new rule means for them is put to the owner.

**The agents' choices,** which the owner can change: the four places, the words, and no reminder that comes back.

**Rollback:** revert the code. No migration.

### M-241 addendum · 2 January 2027 · A business turns its profile into its organisation's page

**Authority:** the owner, on a decision card, 2 January 2027, 01:12 UTC: "Yes, build it for staging". The page keeps its posts, followers, reviews and handle, and the person gets a new personal profile. matlao.com waits for a separate yes.

- **The account itself is handed over.** It keeps its ID, so nothing published moves, no address changes and nobody has to follow again. The person gets a new account, as after a deletion (M-064). All or nothing, in one transaction.
- **Stays with the page:** everything it published or sells, its followers and reviews, enquiries and bookings it received, plan, wallet, payments and promotions. Also the comments written in its name, and whom it follows, because a Free page needs those for new people to be able to follow it (M-225).
- **Goes with the person:** what they liked, saved, bought and booked, enquiries they sent, reviews they wrote, reports, contacts, messages to Matlao, answers to questions and what was measured about them. Notices about these go along, so that a team does not read them. Blocks count for both, so the organisation's people can read whom the page blocked; the page says that everything that stays can be seen.
- **Every column has an answer.** `profile-to-organization.ts` lists each column of the database that names an account. A test fails when a new one is in no list.
- **Who and when.** Only an owner of the organisation, checked live at AccessLobby, acting as themselves, who read what moves and confirmed that it is them. Not while the account is being deleted, hidden or curated, nor while a payment for a booking or an order is under way, nor when the organisation already has a page with content. An organisation that was opened but never used gives way, and its team, blocks and kind come along; one that is hidden does not.
- **A page still open elsewhere** asks to be reloaded before it writes again, so nothing meant for the business lands on the person's new profile. The request token names the person's own account too once they handed a profile over. For everybody else it stays as it was, so the release itself disturbs no open page.
- **The name.** An organisation's name comes from AccessLobby, as before, so the page takes it. Reviews the person wrote now show their personal name, so the page lets them choose it first.

**The agents' choices,** which the owner can change: comments and follows stay with the page; there is no button to undo it, and the page says so. Both accounts are in the audit record (`organization.profile_moved`), from which staff can work out what happened.

**Limits.** Shop statistics lose their link to the account instead of following the person, because they can't be changed. A request that another device sent in the very moment of the hand-over may still land on the page. When a payment holds the same rows the hand-over gives way and tries again. Tried on a local copy only.

**Rollback:** revert the code; the index of migration 0188 can stay. Pages already handed over stay with their organisation, which the release before this one knows. Once a page has been handed over, leave `MATLAO_ORGANIZATIONS` on: with it off the page stays public, but its owner can't open or change it until it is on again.

## M-242 · 2 January 2027 · Three clean-ups that only list what could go

**Authority:** on 2 January 2027 the owner wrote: "hope all projects have great garbage collection built in. inform all the other projects and teams." The code was read and three gaps were reported to the owner. Building them as lists is the agents' choice. **The owner has not yet said yes to switching one on, to a change on a server or to removing anything.**

**What only grew.** Staging builds again what GitHub has built. On matlao.com's servers no old version is ever removed. Uploads that nobody finished stay in the file storage and in the member's limit.

- **Staging can take GitHub's images** (`MATLAO_IMAGE_SOURCE=github`, off). By the exact commit, kept by its fixed identity. When something is missing or not as expected, staging builds as before. Staging must stay closed to search engines, so a web image that is not marked closed is refused.
- **matlao.com: a list of versions** older than the running one and the two built before it ([old-images.sh](../../ops/split/old-images.sh)). It counts from the version that runs and not from the newest, because after a release that was taken back the newest three are the wrong three.
- **A list of unfinished uploads** older than seven days ([unfinished-uploads.ts](../../apps/api/src/unfinished-uploads.ts)). Found while building it: such a file arrived completely and can still be resumed by its owner. So removing it breaks a promise of the library, and the owner must decide that.

**Rejected:** a removal step behind a switch, because the lists come first and nobody has read one yet; a rule in the storage that empties `incoming/` by age alone, because it can't see who still needs a file; letting Dokploy clean matlao.com's servers, because that also removes volumes.

**Limits.** Nothing was tried on a server. The list of versions cannot know which ones went live. The list of uploads does not see what a finished upload left behind, or hidden older versions. Once matlao.com is open to search engines staging builds again, until GitHub also publishes a closed web image.

**Rollback:** nothing is on. Remove the setting, or revert the code. No migration (0189 unused).

### M-235 addendum · 2 January 2027 · A guessed country stops no payment

- **Why.** Sign-in fills an empty country once from the network (M-129) and never corrects it. Somebody in Ghana who first signed in abroad or through a VPN would have been refused every later payment.
- **Now** a country that was only guessed (`country_source` is `network`) gives way to the country of the request, when there is one. A country the member or staff chose still counts beside it. An organisation without a country goes by its person's in the same way.
- **The answer says how to put it right** where only the account's country is in the way: "Your account says Kenya. If that’s wrong, change it in Account, under Country and currency."
- **Accepted.** Somebody in a closed country who connects through a country that sells can pay, if their own country was only guessed. The guess itself stays on the account, so prices can show in that country's currency until the member changes it. Saving only the currency or time zone leaves a guess a guess. In an organisation only the owner can change its country; an editor who reads the message has to ask them.

### M-241, second addendum · 2 January 2027 · One trip to make or choose an organisation

**Authority:** the owner's request in M-241 that apps encourage organisations. AccessLobby built the trip on its staging (its ORG-005, 2 January, 03:22 UTC).

- **One link instead of two.** Account leads to AccessLobby's page for this app, where somebody makes an organisation or picks one, and shares it. Its address comes with the list of organisations (`choice.url`), as before. The separate link for making one stays only for an AccessLobby without that choice.
- **In the same tab, and back to where they were.** AccessLobby returns people to Matlao's front page and accepts no address from an app. So the tab remembers for an hour that somebody left for this, and the front page then leads them on to their organisations, once. Any other page they open instead stays as it is and ends the trip.
- **No kind is suggested to AccessLobby,** because Matlao doesn't know whether it is a salon, a school or a team.

**Before matlao.com switches organisations on,** AccessLobby must have the same page live. Until then making one isn't possible from that link there.

**Limits.** Not tried with the real AccessLobby yet. If Matlao's launch address at AccessLobby is not the front page, people stay on that page; to be checked in the trial. Somebody whose sign-in ended on the way signs in and lands on their profile instead. Text half typed on Account is lost on leaving, as with any link. Switching windows while AccessLobby's page still loads ends the trip, so they come back to the front page. In the installed app the page may open in a window of its own, which then shows the front page; the app itself reads the list again.

**Rollback:** revert the code. No migration.

## M-243 · 2 January 2027 · Several saved delivery addresses, and none chosen by mistake

**State: taken over by Matlao's team for the build after M-241; waiting for the owner's approval.** The Delivery Engine team reports that on 2 January 2027 the owner asked it that customers of CETECH's shops can keep several addresses and are kept from picking the wrong one, and to settle with Matlao why it has none. That team proposed it in [issue 409](https://github.com/WB-DevWorld/ContentDomains/issues/409) and prepared the code as a draft (pull request 417). Matlao's team holds no message of its own with this wish, and asked that team for the source.

**Why there were none.** Matlao's shop never stored an address apart from an order. Checkout filled itself in from the last order. Medusa was not the obstacle.

- **Where.** In Matlao's own table `shop_places`, not in Medusa. Medusa gets a basket that Matlao fills in and has no customer account for a member, so its address list could not be reached without a second sign-in. **Not chosen:** Medusa's customer addresses; taking addresses from old orders, because nobody asked to keep those.
- **Nothing silently.** A member without saved addresses sees checkout as before. With any, the last order no longer fills in where this one goes: the member picks, or has marked one as usual, and checkout names it in words ("Delivering to: Home") with the whole address before paying. For those members only, this changes the M-151 addenda of 23 and 28 December, where the last order settles delivery and leads straight to Pay. With a usual address they still go straight there.
- **A street and a bus station are two kinds,** each with its own list and its own usual one.
- **An area that is no longer delivered to** stays in the list, can't be picked, and says why.
- **The address in use stays the one.** Once checkout has filled one in, it is asked about again when another device removes it, also when it was the last one; neither the last order nor an address typed earlier takes its place. An address being typed is not replaced by a saved one either. Found by the second review and repaired here. **Known limit:** checkout remembers one picked address, so somebody who goes to Pay by bus and then back to a street picks the street again, or gets the usual one, which the page names.
- **The server has the last word.** Checkout names the saved address as well as its words. If it was changed or removed on another device meanwhile, the order is refused and the bag kept.
- **Private.** Saved only on a press, read by that account alone, in the download, erased with the account. The browser keeps only its ID, and only until the order is placed or the member signs out. An order keeps its own copy.

**The agents' choices:** at most 20 addresses; names of up to 40 characters, never two the same; the shop without a connected store, which asks only for an area in free text, is left as it is.

**Not in it.** The shared place ID of M-232 (R-124), which waits for Medusa's repair; a receiver's name, because Matlao sends the buyer's; adding an address outside checkout.

**Handing a profile to an organisation (M-241).** Saved addresses go with the person, like the bag and the orders.

**Privacy notice 1.4** names them. **Before it is merged:** the owner's approval of the exact commit, because it touches migrations, the shop and account data, and of these words.

**Rollback:** put the code back; the table can stay.

## M-244 · 2 January 2027 · Owners hide or close their organisation's page themselves

**Authority:** the owner asked on 2 January 2027, 11:28 UTC, why an organisation's owner can't close the page without Matlao staff. The coordinating agent had it built as proposed, so that the owner can judge it on staging. **Not yet approved by the owner.** It changes M-063, which left organisations to "closed with staff" and gave no reason.

- **Who:** an owner of the organisation, checked live at AccessLobby. Closing also asks who it is, every time (M-219). The rest of the team reads what was decided and can't change it.
- **Hide:** as for a member who deactivates (M-100). Posts and profile disappear, nobody new can book, and followers and existing bookings stay. An owner shows it again at any time.
- **Close:** 30 days to change their mind, as for a personal account. Unlike a personal account the page is hidden at once, so that nobody follows or books what is going away. The others in the team get a notice on their own profile, also when the page is kept or gone. Any owner can keep it; a page that was hidden before stays hidden then.
- **After 30 days** the same removal runs as for a personal account (M-063, M-079): posts, files, services and followers go, bookings still ahead are cancelled and clients refunded, payment records stay. A confirmed visit whose time has passed stays as it is, also when nobody marked it complete. Wallet money must be spent first, or given up where Matlao allows that (M-177).
- **The organisation stays in AccessLobby** and can start a new, empty page. Nobody is signed out: each person goes on as themselves. The address is held for 30 days for the owner who closed the page.
- **Downloading the page's data** is offered to owners beside it. What the download holds for the others in the team stays as it was (M-216).

**Not part of this:** what happens to a page when its organisation is suspended or closed in AccessLobby. That waits for answers from AccessLobby, and nothing changes there now.

**The agents' choices,** which the owner can change: hidden during the 30 days, one owner is enough, past visits aren't refunded (a personal account that is deleted still refunds them if they were never marked complete; that older rule is unchanged), and the word DELETE isn't asked for, because confirming who it is already guards it.

**Limits.** Clients with a booking after the 30 days hear of it when the page goes, not before. After a backup is put back, a page that was being closed can stay hidden when it is kept (an owner then shows it with one press), its address is then held for nobody, and a page that was still somebody's personal profile in that backup goes as that profile.

**Rollback:** revert the code. No migration. A page being closed then still goes on its day, and its owners can't cancel it on the page; cancel such requests first.

### M-223 addendum · 2 January 2027 · A large city's own areas come before villages of the same name

**Authority:** agent choice under M-223 and M-236. After the first large import on staging, a search for Nairobi, Soweto, Lagos or Kumasi began with villages of that name.

- **The search for a place** now gives, when the words are the name of a large city or region that can't be chosen itself, first five of its areas, then two villages of that name, then ten more areas, then the other villages and areas. The villages stay near the top because Promote shows only eight places and the filters twenty. Only the city's main name counts, not another word for it, so La in Accra is not pushed down by Los Angeles. What lies in the city comes before what only lies in a region of that name, and Matlao's own list comes before imported places.
- **Unchanged:** a name that is no large city in the chosen country, and everything that isn't the whole name. The city itself is still offered where a broad place may be chosen.
- **Cost:** one more read of the database, only for the name of a large city.

**Limit.** In a country that is imported with its towns only, such as Togo now on staging, a large city can have no areas to choose. An admin gets them by adding the country under "Countries to import".

**Rollback:** revert the code. No migration.

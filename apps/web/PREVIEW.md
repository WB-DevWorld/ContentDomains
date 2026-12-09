# Matlao social PWA

Matlao opens on a hair creator’s post. A visitor can explore the photographs, listen to the separate narration, save or discuss the look, browse the creator’s collections and enquire about a relevant service. This release is the private, browser-local reference implementation for the first Hair domain.

## Run the application

Use Node 24 and pnpm 11.19.0.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm test
corepack pnpm build
corepack pnpm typecheck
corepack pnpm verify:export
corepack pnpm dev
```

The included GitHub Actions workflow runs this build and verification sequence on pushes and pull requests and retains the static output for review.

Open the local URL displayed by Next. The production build emits the site into `out/`. The offline service worker runs in a production build on HTTPS or localhost. The responsive review page at `/views/` opens the same application in 1440 × 900 desktop, 834 × 1112 tablet and 390 × 844 phone viewports. Its screen selector lets a reviewer switch between Feed, Explore, Post and services, Creator, Create, Community, Shop, Plans and Activity.

## Guided review

| Start | What to try |
|---|---|
| Home and Explore | Open the first multi-photo post and its narration. Use a style, locality or exact hashtag. Switch between For you, Following and Surprise me. For you uses optional interests, saved styles and follows. Surprise preserves explicit filters. The small mobile chip rail can be hidden. |
| Post and services | Open Soft knotless braids. Compare the credited creator’s pinned offer with another provider’s operating area. Start a local enquiry, switch into that provider’s example account from the account chooser, open Activity and reply. After switching back, check the conversation and original offer price. |
| Social and profiles | Visit a creator’s collection, follow, save, react, comment or make an addressed reply at the third level. Use the overflow control to report or block. View private saves and local receipts through Profile and Activity. Qualified plans support longer bios and public links. |
| Create and Library | Choose an acting account. Upload visual media and separate spoken audio or use permitted camera/microphone capture. Choose a collection, a fine locality and optional private notes. Save and reopen a draft. Publish locally, then edit the same post, reuse its assets or attach an eligible owned offer. |
| Member listings | Create an illustrated product or an eligible service from Profile. Use Monetize on an owned post, or visit another creator’s Services tab to check relevance, operating area, plan, refusal, blocks and placement capacity. The provider can remove their attachment. |
| Official shop | Add a sample item to the bag, pay for goods in the local simulator, request delivery and receive the separate quote. Decline to cancel and start a full refund. Confirm the simulated refund to see the final ledger. Also try eligible pickup. External FLAIROC cards open original destinations. |
| Plans and staff review | Switch plans and billing intervals, review the quoted economics and simulate renewal/expiry. Prepare a campaign for an eligible post, review it under the relevant staff role, inspect its sponsored attribution and exercise the settlement simulation. Max/Ultra have separately metered featured placement rules. |
| Community | Browse 60 explicitly curated preview accounts. The editorial preparation area holds 12 briefs per account and records genuine reviewed media with provenance. Briefs are preparation records. The base community has zero approved original works and zero production logins. |

## What persists

The social catalogue supplies 12 illustrative looks by five fictional creators. Each look has a responsive visual, a separate synthetic example narration and a transcript. The first published example also has a long-form article. Sample photographs are AI-generated hairstyle references. A separate set of fictional commercial examples exercises the attribution and enquiry surfaces. Seed editorial identities start without member products or services.

The demo session is scoped to a browser tab. Account records, media references, drafts, posts, local social activity, entitlements, enquiries and simulated orders live in browser storage. Selected account contexts can exchange published work and replies within the same browser origin. Browser data clearing removes this preview state. Treat the account chooser and staff-role simulator as demonstration controls. Enter fictional test material here.

Fixed catalogue URLs work on other devices that have access to the private site. Newly composed posts have local owner-qualified links. The local prototype stores no real payment credentials and sends no notification emails. The local writing adapter queues a durable job; a separate opt-in can publish a sufficiently detailed, approved public transcript as a transcript edition and notify its creator. The owner can inspect status, unmeasured candidate phrases and retry without overwriting human edits. The reviewer page includes a 101-second audio file, its matching 332-word text and a visual reference for exercising this flow. Real transcription, licensed search metrics, MindMesh orchestration and provider-backed enrichment belong behind the worker boundary.

## Moving this UI into the first real application

The package matches the inspected POII web versions for Next, React, TypeScript, Node and pnpm. POII’s API manifest uses NestJS, pg and Drizzle. The delivered ZIP builds the Next.js UI. The production Matlao API, database and peer services are separate integration deliverables.

- Replace the account simulator with the AccessLobby relying-party session and authorized acting contexts. Enforce ownership, role and cross-account boundaries server-side.
- Store library assets through the B2 adapter, retaining media IDs and usage references for a later DonLoft migration. Implement resumable uploads, server acknowledgement and durable asynchronous processing.
- Store public posts, collections, follows, placements, moderation and enquiry revisions in PostgreSQL. Keep private recordings, private transcripts and source notes outside all public responses. Preserve published URLs across revisions.
- Reconcile licensed keyword evidence and eligible output through an auditable worker. Preserve creator edits, status and retries. Include an equivalent transcript for public audio and captions for meaningful video speech.
- Replace the sample shop and purchase simulations with authorised WooCommerce, order, logistics and payment adapters. Authenticate callbacks, reconcile charge and refund currency, and require dispatch eligibility. Keep existing orders accessible after market switches.
- Connect enquiry and notification adapters to Let’s Roll and CommsMesh when those capabilities are ready. Require a receiving-side acknowledgement for meaningful business outcomes.

The private preview deliberately disables indexing. A production public content origin needs audited canonicals, metadata, licences, consent, takedown/retraction paths and index controls. Run phone/device, screen reader, weak-network, separate-account and restore tests against the integrated application.

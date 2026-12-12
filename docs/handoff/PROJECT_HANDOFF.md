# Matlao project handoff

**Eco MVP of Peers Apps · 11 December 2026 · WB-DevWorld/ContentDomains**

Matlao has a connected social product on protected staging. A member has published a reviewed Hair post and explored it through the owner’s portfolio. The most important unanswered question is what a different person can see. **Keep public launch closed.** Start with the [current next action](IMPLEMENTATION_STATUS.md#exact-next-action) before extending Saved or post detail.

## MANDATORY INSTRUCTIONS FOR THE NEXT AI AGENT

> Continue Matlao in `WB-DevWorld/ContentDomains`. Read [AGENTS.md](../../AGENTS.md) first, then [master memory](README.md), [implementation status](IMPLEMENTATION_STATUS.md) and [decision history](DECISIONS_LOG.md), in order. Follow [SESSION START](README.md#session-start), reconcile the checkout with current GitHub and inspect the relevant source and tests. Use the tracker’s exact next action unless the owner gave a more specific task. Keep these three files current as work changes. Preserve decisions and prior evidence. Complete [SESSION END](README.md#session-end), verify actual saved changes and pass on the [shared instructions](README.md#mandatory-instructions-for-the-next-ai-agent). Never rely on chat alone. If access is missing, obtain the latest files first. If writing is impossible, provide an explicitly unapplied patch.

This guide explains the product, evidence and acceptance work. The [engineering guide](IMPLEMENTATION_GUIDE.md) traces behavior through the code. The [operating guide](OPERATING_GUIDE.md) covers setup through rollback. Record progress once in the tracker.

## Find the right checkout

At the review point, [PR #1](https://github.com/WB-DevWorld/ContentDomains/pull/1) was a draft. `main` provided onboarding. The implementation and full memory were on `feat/production-foundation`. If this has merged, inspect the merged tree. Otherwise use the current integration line. Never reset another contributor’s changes.

```bash
git status --short --branch
git rev-parse HEAD
git log -5 --oneline
git diff --stat
git diff --cached --stat
git fetch origin
git log --oneline --left-right HEAD...origin/feat/production-foundation
git diff --stat ee24f1f...origin/feat/production-foundation
```

The last two commands assume the branch still exists and history is available. To isolate new work, run `git worktree add -b <new-branch> <new-directory> origin/feat/production-foundation` with unused names. Check the new worktree’s instructions before editing. A connector user should resolve the PR head, read every file at that revision, compare intervening commits, then verify the head again before saving. Neither GitHub nor this report can see unpublished local files.

## What success looks like

Hair professionals and people looking for inspiration need a short path from a visual idea to an informed conversation with a relevant provider. A person may post something they neither made nor received, subject to rights. Keep the publisher, credited creator and offering provider distinct. A member should be able to find a look, inspect individual photos, listen when permitted, save privately, view related collections and ask about an eligible service or product.

| Person | Journey and proof of success |
| --- | --- |
| Visitor | Enter a media-led feed, explore by place, open a post or portfolio, then return to the intended action after real sign-in. Check what an application guest sees inside the permitted perimeter. |
| Publisher | Reuse owned media, narrate, select a collection and approved locality, recover an acknowledged draft and submit once. Show processing and human review honestly. Confirm publication and notification. |
| Viewer | Save or remove, follow, comment, report or block. Server state must survive reload and remain isolated across identities. A report receipt means pending review. |
| Provider | Attach an eligible own offering and answer an asynchronous enquiry. Another provider’s service needs distinct eligibility, relevance and review. A listing alone buys no visibility. |
| Reviewer and operator | Use a separately granted identity. Validate evidence, rights and article quality. Preserve audit history, least privilege, recovery points and a compatible way back. |

**Product direction.** Preserve the restored v7 mark, inclusive language, neutral photo numbering, collection-first profiles and real sign-in. Give media, people and conversation priority over article copy, shop prompts and administrative controls. Check touch, keyboard, readable errors, focus return, reduced bandwidth and small screens. Use [v10](../PROTOTYPE-V10-INTEGRATION.md) for target interactions. Implement missing connected capabilities in bounded slices. Demonstration data, prices and plan pickers carry no authority.

**Planning context.** The owner’s 7 December *Peers Apps MVP Master Plan* targeted an initial user release on 17 December and proposed reuse across peer apps. The [9 December architecture](../ARCHITECTURE.md) records an accelerated controlled-release target of 11 December. Neither date establishes acceptance. The 8 December *Matlao Product and Commercial Design v2* describes intended capabilities, including organization publishing, service discovery, enrichment and commerce. Those planning artifacts are outside this checkout. Use the [decisions](DECISIONS_LOG.md) and current owner direction for scope. Ask for the original design before making a decision that depends on an unrecorded commercial term. The team owns approvals. Keep one integration owner for contracts, shared migrations and lockfiles.

## Reconstruct the release without repeating it

Read the newest applicable [operator entry](../STAGING-SETUP-RECORD-2026-12-09.md) from the top. Its filename gives the start date. It contains the component digests, object and record references, counts and compatible rollback location. The following history explains which earlier instructions to retire.

| Milestone | Evidence and interpretation |
| --- | --- |
| Account and publishing | The [login record](../LAUNCH-STATUS.md) and [publication checks](../POST-REPAIR-ACCEPTANCE-2026-12-10.md) describe existing-member access, worker output and human review. The recovery drill covered seven migrations. Preserve the original objects and records. |
| Repair and drafts | `91adc57` failed its web build. `93915bb` passed later. The initial social repair `267e79c` was followed by fixes for false draft conflicts and resurrection after discard. See [recovery](../SESSION-UPLOAD-RECOVERY.md) and the tracker. |
| Explore | API and worker `d1468d4` plus web `20c6bb8` form the previous Explore release. Distinct pins explain why the health revision alone cannot identify a web build. |
| Portfolio | Latest reported staging source `3b7a9d7` across all three components. Migration 0010 added profiles. Owner portfolio and collection checks passed at three widths. The editor opened and closed without a saved edit. |
| Handoff baseline | [Compare application release to Cursor audit](https://github.com/WB-DevWorld/ContentDomains/compare/3b7a9d77e056e5e4be8b988433585162644f1bf5...ee24f1f933e883fdb707f2487f09b69280631152). The differences cover documentation, instructions and memory checks. [CI for the audit](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48792208679) passed. Image publication was skipped. |

Treat setup times as reported. The profile entry’s approximate end time is later than the Git timestamp of the record that introduced it. Verify operator timestamps before deriving a precise incident window. The referenced screenshots are local to the operator. They were unavailable for independent review here.

## Acceptance work in priority order

This is the test plan at the review point. Check the tracker for later completion before acting.

1. **Verify projection privacy first.** Follow the [exact next action](IMPLEMENTATION_STATUS.md#exact-next-action) on disposable data. Check public versus owner fields per post, including pages with multiple items. Keep sensitive findings in an authorized channel. A green existing suite leaves new cases open. Also check direct comments, counts and previews against the intended block policy. Distinguish denial of new contact from retention of prior enquiry history.
2. **When an independent person is available, close the staging gate.** Use the procedure below. No account sharing or widening the access policy. While waiting, continue independent fixture work.
3. **Finish Saved presentation after privacy is addressed.** The comparison below is complete at source level. Start with regression fixtures, then build the tiles and empty states using the current connected session. Agree the missing search and unavailable-item contract before claiming parity.
4. **Treat post detail as a separate change.** Trace [Post.tsx](../../apps/web/src/features/connected/Post.tsx), [PostMedia](../../apps/web/src/features/connected/PostMedia.tsx), [actions](../../apps/web/src/features/connected/PostActions.tsx), [discussion](../../apps/web/src/features/connected/Discussion.tsx) and [offerings](../../apps/web/src/features/connected/Offerings.tsx). Open an individual photo from Saved, deep-link and reload, copy its link, return to the source, exercise narration access and verify an unpublished post stays restricted. Check against the [reference tree](../../references/prototypes/v10/src/features/). Do not infer creator credit.
5. **Qualify launch independently.** Finish self-service registration, email verification, resend and denial, provider revocation and all-app logout. Verify narrower storage permissions, video, disallowed origins, expired signed access, recovery with the current schema and isolated production configuration. Establish terms, privacy, support, abuse response, monitoring and an accountable operator. Use the [operating guide](OPERATING_GUIDE.md) and [launch checklist](../LAUNCH-STATUS.md). Require explicit release authorization.
6. **Track later scope separately.** Library organization, stepped creation, style classification, waveform and low-data media, organization contexts, moderation tooling, automated enrichment, additional domains and commercial systems each need their own acceptance. Keep the first product useful without requiring every future peer integration.

### Run the independent-person check safely

- **Prerequisites.** Obtain a second verified AccessLobby person with explicit admission through the existing Cloudflare Access policy. Use an independent browser profile. Record the source revision, role and expected state. Consult [operational notes](../CURSOR-HANDOFF.md) and [staging checklist](../STAGING-NEXT-STEPS.md). Use approved test data only.
- **Read before writing.** Confirm the expected public Hair post and collection can be seen. Deny another person’s private library, draft, unpublished posts, review sources and private saves. A public rendition can remain visible through an eligible use. Verify that crossing identities after expiry restores no other person’s work. Test same-person recovery separately only if that path changed.
- **Contact.** The connected enquiry UI needs an eligible attachment. Confirm one exists before testing. Obtain approval for any new record or attachment. Test sender, recipient, reply, repeat submission and a pending report. Use a third authorized principal or the existing isolated [nonparticipant fixture](../../apps/api/test/content.persistence.test.ts) for denial. Two participants alone cannot prove that case.
- **Stateful checks.** Test blocking, edits, expiry and removals on disposable data first. Unblocking does not automatically restore follows or placements. Never use the only existing publication as a destructive fixture. Stop on unexpected disclosure. Record redacted outcomes and remaining gates.

### Saved comparison and test cases

The [route](../../apps/web/src/app/saved/page.tsx) selects [ConnectedSaved](../../apps/web/src/features/connected/Destinations.tsx). Compare [v10 Saved](../../references/prototypes/v10/src/features/saved/Saved.tsx), [LookTiles](../../references/prototypes/v10/src/features/saved/LookTiles.tsx) and its [lifecycle tests](../../references/prototypes/v10/tests/saved-lifecycle.test.ts). Keep the following differences explicit.

| Case | Present behavior in source | Pass condition for the next slice |
| --- | --- | --- |
| Guest and empty | Sign-in and signup preserve the return path. An authenticated empty list has plain copy. | Keep the real return path. Add helpful discovery actions and an account-private explanation. Do not imply device-only saves. |
| Populated | Full feed cards with a load-more control. [listSaved](../../apps/api/src/content/content.service.ts) returns published, unblocked saves ordered by save time and post ID. | Use responsive covers and real publisher links. Preserve post and photo navigation, accessible controls and server state after refresh. |
| Search | The API reads cursor and limit. The prototype matches every search term across available text and shows a count, clear and no-match states. | Test a match on page two with no page-one match. Define server search scope and count semantics. Limit claims to available fields. Never label results from loaded pages as the complete collection. |
| Remove and retry | [Scoped events](../../apps/web/src/features/connected/social-scope.ts) hide a confirmed removal. [Paging](../../apps/web/src/features/connected/post-pages.tsx) retains the continuation. Failed reads can retry. | Remove the final visible item with another page available, then load it. On a failed write reconcile with server state. Preserve bookmarks on read errors. |
| Unavailable and changed session | Hidden items are absent from the listing. The prototype can recheck and remove unavailable bookmarks. | Do not infer deletion or reveal blocked metadata. Establish a safe server recheck before cleanup. Reject delayed results after logout, re-entry or an account change. |

Test at 390 × 844, 834 × 1112 and 1440 × 900. Pair [connected contracts](../../apps/web/tests/connected-contracts.test.ts) with [social scope](../../apps/web/tests/social-scope.test.ts), [API persistence](../../apps/api/test/content.persistence.test.ts), real browser checks and `pnpm verify`. Label each result by revision, environment and actor. The reported single post and zero remaining saves cannot prove pagination.

## How to use Cursor’s nine-file audit

[Cursor’s audit](../../cursor-handoff/README.md) was published in `ee24f1f`. Some tables describe a local `7cc059f` working tree and earlier staging. Keep the originals as evidence. Its parallel-maintenance directions are superseded by [AGENTS.md](../../AGENTS.md) and M-010. The current tracker is the only work queue.

| Audit file | Keep | Apply this correction |
| --- | --- | --- |
| [README](../../cursor-handoff/README.md) | The audit’s scope and timeline | Use the four mandatory reads first. Confirm local diffs independently. |
| [Project overview](../../cursor-handoff/PROJECT_OVERVIEW.md) | Personas and intent | A target date carries no release authorization. |
| [Architecture](../../cursor-handoff/ARCHITECTURE.md) | Route and process inventory | Include profile fields, portrait use, blocks and migration 0010. |
| [Implementation status](../../cursor-handoff/IMPLEMENTATION_STATUS.md) | Historical capability inventory | Explore and profile code landed. Use the newest observed scope. |
| [Decision log](../../cursor-handoff/DECISIONS_LOG.md) | Earlier reasons and constraints | Append decisions only to the shared log. Check the migration directory before choosing any new number. |
| [Issues](../../cursor-handoff/ISSUES_AND_KNOWN_LIMITATIONS.md) | Earlier failure modes | Verify each against the code and tracker before reopening it. |
| [Development guide](../../cursor-handoff/DEVELOPMENT_GUIDE.md) | Earlier operating practices | Use the [current commands](OPERATING_GUIDE.md). 0010 is occupied. |
| [Next steps](../../cursor-handoff/NEXT_STEPS.md) | Independent-person test intent | Do not repeat completed draft and owner checks to satisfy stale rows. |
| [AI instructions](../../cursor-handoff/AI_HANDOFF_INSTRUCTIONS.md) | Historical context | Update only the living memory. Keep this dated audit frozen. |

## Before leaving

Record the exact branch, evidence revision, changed paths, tests, omissions, approvals still needed and the first remaining action in [implementation status](IMPLEMENTATION_STATUS.md). Append significant decisions with their reasons. Complete [SESSION END](README.md#session-end). Hand the next person the [mandatory block](README.md#mandatory-instructions-for-the-next-ai-agent) and a link to the saved revision.

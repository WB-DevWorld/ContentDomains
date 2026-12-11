# Matlao implementation status

**11 December 2026 · Integration in review · Public launch unqualified.** Read [AGENTS.md](../../AGENTS.md) and the [master](README.md) first, then the [decisions](DECISIONS_LOG.md) after this tracker. The next agent must maintain all relevant files before handoff.

## Evidence baseline

| Scope | Last evidence checked | Limits |
| --- | --- | --- |
| Working line | [PR #1](https://github.com/WB-DevWorld/ContentDomains/pull/1), `feat/production-foundation`. Inspected [profile source 3b7a9d7](https://github.com/WB-DevWorld/ContentDomains/commit/3b7a9d77e056e5e4be8b988433585162644f1bf5) and [operator record 52b2690](https://github.com/WB-DevWorld/ContentDomains/commit/52b2690d66b9702622b09c3e9e9c42415e7e4867). | Resolve the live branch head and compare subsequent changes before working. These are evidence anchors, not the changing HEAD. |
| CI | [Run 48784054626](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48784054626) succeeded for `3b7a9d7`. Verify, disposable PostgreSQL 17 migrations twice, runtime grants, API smoke, API/web builds and web routing passed. | Publish skipped. These are GitHub results for that revision. No application test or live deployment was performed in the memory session. |
| Protected staging | The [latest profile entry](../STAGING-SETUP-RECORD-2026-12-09.md) reports web, API and worker at `3b7a9d7`, migrations 0001–0010, AccessLobby renewal off. One published Hair post at Osu, four media files, no draft or save left after checks. | Operator report only. Consult the latest dated record for exact digests and rollback. Readiness identifies the API. Confirm the other images separately. |
| Production | [Launch gates](../LAUNCH-STATUS.md) remain open. | No production check, permission to deploy, commercial approval or full v10 acceptance follows from this file. |

## Progress and acceptance

Completed means the named check passed in the stated scope. In progress identifies the current workstream. Partial means some journeys are proven. Pending awaits work. Blocked needs a prerequisite. Unverified lacks direct evidence. Record failed attempts separately from the fix and any later retest.

| State | Scope and evidence | Remaining work |
| --- | --- | --- |
| Completed · reported staging | Existing member login, repeat account reuse, ordinary logout/re-entry and restart continuity. [Auth](../../apps/api/src/auth/README.md) · [identity tests](../../apps/api/test/auth.flow.test.ts). | Preserve the existing member, tunnel, key and volume. Separate identity gates below. |
| Completed · reported staging | Four uploads, worker processing/playback, approved locality, one human-reviewed Hair post, notification and isolated encrypted recovery drill. [Worker](../../apps/api/src/worker.ts) · [review](../../apps/api/test/admin.review.test.ts) · [setup record](../STAGING-SETUP-RECORD-2026-12-09.md). | Do not re-upload, reapprove Osu, republish or restore an old dump over live data. Production recovery remains separate. |
| Completed · single member | Server-acknowledged Studio draft, reload, return, expiry recovery, two-tab conflict and discard. Explore grid, Osu search, empty results and save/remove were observed. [Draft state](../../apps/web/src/features/connected/draft-state.ts) · [Explore](../../apps/web/src/features/connected/ExploreGrid.tsx). | In-flight files and unacknowledged form state have no general reload guarantee. One post cannot exercise live paging. |
| Partial · profile | Migration [0010](../../apps/api/migrations/0010_account_profiles.sql), [profile controller](../../apps/api/src/content/content.controller.ts) and [portfolio](../../apps/web/src/features/connected/ProfilePortfolio.tsx). Owner profile and collection observed at 1440, 834 and 390 widths. Likes and saves toggled and restored. | Editor opened and closed without saving. Guest profile, second viewer, saved edits and live paging remain unverified. Fixture behaviour does not close these checks. |
| In progress · v10 integration | [Reference map](../PROTOTYPE-V10-INTEGRATION.md) and [connected destinations](../../apps/web/src/features/connected/Destinations.tsx). Private saves exist. | Saved presentation and post detail are distinct remaining slices. Library organization, stepped creation, style classification, waveform and data-saver renditions remain open. |
| Blocked · independent acceptance | A second verified AccessLobby identity, explicit admission through the existing access gate and an isolated browser session are required. [Operational handoff](../CURSOR-HANDOFF.md). | Check public visibility, foreign media and private review denial, different-person draft isolation, permitted enquiry/reply and reporting. No shared credentials or broadened policy. |
| Pending · launch | Self-service registration and email verification, provider logout/revocation, narrower B2 runtime permissions, moderation/support and production-specific ingress, identity, storage and recovery. [Operations](../OPERATIONS.md) · [verification](../ACCESSLOBBY-EMAIL-VERIFICATION.md). | Qualify each with its own evidence and approval. Keep production closed to unaccepted journeys. |
| Pending · separate capabilities | Organization publishing, non-Hair domains, automated enrichment, public SEO qualification and complete commerce. [Architecture](../ARCHITECTURE.md). | Preserve human review. Keep billing, paid placements, simulated checkout and cleanup off. |
| Unverified · acceptance | Full v10 parity, cross-account privacy on live staging, public signup, end-to-end production release. | A protected access sign-in screen is not a guest profile. Neither source nor CI proves an observed user journey. |

## Known issues and discrepancies

- The original repair falsely flagged an unchanged draft after re-entry. `570ff00` corrected matching. A stale tab could then recreate a discarded draft. `20c6bb8` fixed that case. The [Explore record](../STAGING-SETUP-RECORD-2026-12-09.md) reports the same-member retests. Different-person cases are still outstanding.
- The launch and operational notes include historical `93915bb` and `267e79c` snapshots. The later Explore release used API/worker `d1468d4` and web `20c6bb8`. The profile report supersedes those running pins. Treat old rollback paths and instructions to repeat checks as historical. Confirm live state before any approved operation.
- Guest profile access was stopped at the access gate. No separate credited-creator field is recorded. The style selector does not filter the observed posts. Do not invent metadata or equate fixture results with live data.

## Exact next action

For an unqualified “continue”, first compare the connected [Saved route](../../apps/web/src/app/saved/page.tsx) and `ConnectedSaved` in [Destinations.tsx](../../apps/web/src/features/connected/Destinations.tsx) with the [v10 Saved reference](../../references/prototypes/v10/src/features/saved/Saved.tsx). Check current branch changes before assuming this slice is open. Record the remaining presentation differences using guest, signed-in empty, populated, remove and account-switch cases. A passing slice preserves server-owned saves and privacy, real sign-in return and empty/error behaviour, with evidence at phone, tablet and desktop sizes. Do not import the preview store.

Use [connected contracts](../../apps/web/tests/connected-contracts.test.ts), [content persistence](../../apps/api/test/content.persistence.test.ts) and [social scope](../../apps/web/tests/social-scope.test.ts). Run the relevant workspace tests and `pnpm verify` for application changes. Handle post detail separately. If the second approved tester becomes available, prioritize the blocked privacy journey under its own authorization.

## Session handoff · 11 December 2026

Established shared agent instructions and the three memory files. Reconciled the Cursor v8 direction with v10 and the older release notes with the profile staging report. See M-001 through M-009. Scope is repository guidance and continuity checks. No application, dependency, migration or deployment change. The [memory check](check-memory.mjs), [Cursor rule](../../.cursor/rules/matlao.mdc), [Claude entry](../../CLAUDE.md), [Copilot entry](../../.github/copilot-instructions.md) and [PR checklist](../../.github/pull_request_template.md) support this protocol.

**Verification before commit.** Both sets of instructions and their relative links passed local checks. A fresh agent with only the staged repository guidance identified the required reading order, working branch, Saved comparison and separate tester gate. The checker accepted a valid append and rejected 12 negative cases in an isolated Git fixture, including missing files, edited history, disabled Cursor loading and a code PR without a tracker change. Native Cursor and Claude sessions were not launched. Check the exact follow-up commit in [Actions](https://github.com/WB-DevWorld/ContentDomains/actions) before citing remote CI. See the exact next action above.

For the next handoff, maintain this tracker and the [decision log](DECISIONS_LOG.md), complete [SESSION END](README.md#session-end), and pass on the [mandatory next-agent instructions](README.md#mandatory-instructions-for-the-next-ai-agent). Record date, branch or evidence revision, changed paths, checks and results, limitations, unresolved issues, decisions and next task.

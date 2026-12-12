# Next steps

Ordered for a new agent on 11 December 2026. Re-read `git status` and the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md` first. If the pin moved, follow the setup record.

## Suggested first task

The 11 December audit snapshot above is historical. Trust the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md` for the host. Explore and the member draft journey are recorded there. Do not recreate them.

The profile and collection portfolio is deployed from `3b7a9d77e056e5e4be8b988433585162644f1bf5` and recorded in the latest section of `docs/STAGING-SETUP-RECORD-2026-12-09.md`. The signed-in owner journey passed. It is not v10-complete.

Saved presentation and post detail are the next separate slices. Do not fold them into the profile commit.

## Priority 0 — do not repeat

- Tunnel, Access application, DNS, and the staging client
- B2 bucket creation
- Osu approval
- The Hair upload and post `92be9097-34dc-4b5c-afd3-44fa697dba69`
- The encrypted recovery drill
- Image rebuild of `267e79c` merely to refresh a report
- Restoring any dump older than the live volume, including `/opt/matlao/backups/matlao-20261211T105139Z.dump`

## Priority 1 — acceptance that needs the operator and a second person

These are blocked on people and Access policy, not on another feed refactor.

| Order | Task | Depends on |
| --- | --- | --- |
| 1 | Member draft save, reload, conflict, and discard on the live Free account | The existing member session. Server support is in `267e79c`. Live journey was not run. |
| 2 | Member like, save, comment, and follow on the existing post, including the Free incoming-follow refusal | Same member. A follow refusal needs a Free account that does not already follow 20 people. With one account, a self-follow is already forbidden. Full refusal proof needs a second account. |
| 3 | Second AccessLobby identity plus an explicit Access allow | Operator. Do not widen the current policy. |
| 4 | With that identity: foreign library and upload denial, private context hidden, public Hair post visible, one enquiry or report, and proof the other person cannot read the enquiry | Tasks 2 and 3. An enquiry needs an offering the rules allow. Third-party attachment approval is not implemented, and quotas are 0. Use an own-offering path that the second person is allowed to contact, or record the enquiry as blocked by that gap. |
| 5 | Different-account recovery: work kept for person A must not appear for person B | Task 3 |
| 6 | Self-service signup and email verification, separate from the assisted first member | AccessLobby policy. Procedure notes: `docs/ACCESSLOBBY-EMAIL-VERIFICATION.md` |
| 7 | Provider and all-app logout | Task 3 is useful here so you do not destroy the only tester without a way back |

Record each as PASS, FAIL, BLOCKED, or NOT RUN in the setup record. Update [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) when a row moves.

## Priority 2 — code that is safe to prepare without a second person

| Task | Why now | Depends on |
| --- | --- | --- |
| Finish the profile portfolio, then Saved and post detail as separate slices | Profile source is in progress. Do not fold Saved into it | The setup record after the profile release |
| Reconcile stale host paragraphs | `LAUNCH-STATUS.md`, the image table in `CURSOR-HANDOFF.md`, and sections 7–8 of `STAGING-NEXT-STEPS.md` still describe `93915bb` as current | Confirm the setup record has not been superseded |
| Add studio draft and health routes to `docs/API-CONTRACT.md` | Callers and the doc have drifted | Read the controllers so the doc matches, including the uncommitted search fields only if that diff lands |
| `*.sql text eol=lf` in `.gitattributes` | Windows CRLF breaks `migrate.ts` checksums against Linux-applied databases | Integration owner. Do not rewrite applied SQL. Adding attributes can change the next checkout's bytes. Prove a local hash of `0009` still equals `27c4b2129f8d816a2de3bf3fa423ceb981972d9f98a9e4b506804f664d7fe15f` after the change, using the git blob, before anyone migrates. |
| Guest and member browser pass on the domains page and empty shop | Confirms they stay honest (device shortlist, nothing for sale) | No new API |

Leave these alone until a gate opens: plan checkout, renewal flag, organization sessions, second content domain, third-party attachment approval, media deletion, AI articles.

## Priority 3 — production, after staging acceptance

Separate issuer, Access application, bucket, backup, and restore drill. Do not copy staging secrets or the host-local registry digest. `docs/OPERATIONS.md` and `docs/LAUNCH-STATUS.md` list the production gaps. The launch-status file is stale about the staging pin and still useful about what must not be sold.

## Dependency sketch

```text
Profile portfolio    -> tests -> contract doc -> CI -> staging record
Live member draft    -> existing account only
Second person        -> foreign privacy, enquiry, different-account recovery
Enquiry              -> an offering path the quotas actually allow
Self-service signup  -> independent of the second tester, still its own AccessLobby work
Production           -> staging journeys you intend to repeat, plus its own recovery
Renewal flag         -> provider replay proof, not UI polish
```

## What "done" is not

- A green `pnpm verify` without a staging journey
- A screenshot of preview mode
- A commit that only updates this handoff
- Redeploying `267e79c`
- Calling the Hair post a finished v10 screen

## After the first task

Write the result into [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and, if the behavior changed, [ARCHITECTURE.md](ARCHITECTURE.md). If you learned a new constraint, add it to [DECISIONS_LOG.md](DECISIONS_LOG.md). If you found a defect, add it to [ISSUES_AND_KNOWN_LIMITATIONS.md](ISSUES_AND_KNOWN_LIMITATIONS.md). Leave the setup record as the place for host evidence, and point this folder at the new section instead of pasting secrets.

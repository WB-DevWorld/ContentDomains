# Matlao's implementation of the platform moderation contract

**Design · 12 December 2026 · Decision [M-036](handoff/DECISIONS_LOG.md#m-036--12-december-2026--moderation-platform-contract-accepted-in-part).**

- **Status.** Five owner decisions are accepted (listed below). Everything else is an open decision (section 10), and its default applies until the owner decides.
- **Not built.** No code, migration or setting changes with this document.
- **Base.** Written against `main` at `8d09f52`, then rebased onto `df1d85c`.
- **Brought onto main 18 December 2026** from draft PR 32 unchanged, as a design record. Later work changed some facts it lists: moderation and reports grew (for example member reports in migration 0038, M-083 appeals), and `main` now ends at migration 0070, so the placeholder numbers in section 11 are out of date. Check the current code before building any phase.

**The platform contract.** This document is Matlao's implementation of that contract. All three documents use the same words and contract names.

- AccessLobby [ADR 024, moderation boundary: a platform contract for AccessLobby and every connected app](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/adr/024-moderation-boundary.md).
- Every app follows the generic [peer moderation guide](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/peers/moderation.md).

## Owner request and decisions

On 12 December 2026 the owner asked: "Also setup all that is needed for all types of account moderation (and every other types of Moderations on Matlao app) and all kinds of moderations on Matlao; ensure they also dont conflict with AccessLobby and ownership or features and fuctions is not breached or duplicated or confused between AccessLobby and Matlao."

The owner then decided, on 12 December 2026 at 09:08 Accra time:

1. **"This should be designed and built for AccessLobby and all apps that connects to it. Especially for our ecosystem of peer apps."** The rules are one platform contract owned by AccessLobby. Matlao is the first ecosystem peer app to implement it.
2. **"Individual and organisation verifications are handled by ZeroTrust Verify. Even other peer app send the task or the individuals and organisations to ZeroTrust Verify for verification and background checks."** Matlao sends verification tasks to ZeroTrust Verify. Matlao never verifies anyone itself.
3. **"Yes hide."**
   - When AccessLobby suspends a person, Matlao hides that person's public content while the suspension lasts.
   - Matlao restores the content when the suspension is lifted.
   - On closure, the content stays hidden permanently, then Matlao's retention rules apply.
4. **"Yes that split."**
   - Matlao staff hear appeals about Matlao's own actions.
   - AccessLobby operators hear appeals about platform-wide actions.
5. **"Yes."** Matlao staff may refer a person to AccessLobby for platform-wide action. Only an AccessLobby operator decides.

## In plain English

Three parties share the work:

- **AccessLobby** decides who a person or organisation is, and whether they may use AccessLobby and therefore Matlao.
- **ZeroTrust Verify** checks whether claims about them are true.
- **Matlao** decides everything inside Matlao: posts, comments, messages, reviews and offerings, and whether an account may post, sell, message or follow here.

Matlao already moderates content. This design adds account moderation inside Matlao:

- warnings and feature restrictions
- a Matlao-only suspension with an end time
- notices and appeals
- reports for every kind of thing
- protections against abusive reporting

If AccessLobby suspends someone, Matlao hides their public content until the suspension ends.

Matlao never suspends anyone in AccessLobby, never verifies a person or organisation and never keeps its own login. When Matlao thinks a person should be stopped everywhere, staff send AccessLobby a **referral** with the person's ID and a category, never the content.

## 1. What exists today

Verified in code at `8d09f52` and rechecked at `df1d85c`.

| Area | Where | What it does |
| --- | --- | --- |
| Content moderation | [`moderation.policy.ts`](../apps/api/src/admin/moderation.policy.ts), [`0015_moderation.sql`](../apps/api/migrations/0015_moderation.sql), [`0019_moderation_more.sql`](../apps/api/migrations/0019_moderation_more.sql), `POST /admin/moderation/:kind/:id` | Staff (`admin` or `moderator`) can flag, unflag, return to draft, hide, restore or delete these targets: posts, offerings, comments, profile photo and bio, reviews, and reported private messages. Each action needs a reason from a fixed list and the current version. History is kept in `moderation_actions`. Owners get a notice for hide, draft, restore and delete (M-020, M-024, M-026). |
| Member reports | `content_reports` and `POST /posts/:id/reports`; `message_reports` and `POST /enquiries/:id/messages/:messageId/report` | Members can report posts and private messages. A post report can also name an attached third-party service (`attachment_id`, M-037, [`0027`](../apps/api/migrations/0027_attachments_collection_privacy.sql)). Staff can read a private message only after a participant reports it. Reports are idempotent by `clientRequestId`. |
| Two reason lists | `REPORT_REASONS` in [`content.engagement.ts`](../apps/api/src/content/content.engagement.ts); `MODERATION_REASONS` in `moderation.policy.ts` | Members choose from spam, scam, harassment, hate, sexual content, **child safety**, violence, impersonation, privacy, copyright, misleading and other. Staff choose from a different list with no child-safety, harassment, hate, violence, impersonation or privacy codes. Message reports use the staff list. |
| Blocks | `account_blocks`, `POST`/`DELETE /accounts/:id/block` | A block in either direction hides posts, comments (M-014) and attached services, and stops interaction. |
| Staff roles | `staff_roles` (`admin`, `moderator`, `account_manager`, `finance`, `campaigns`, `shop`), provisioned by an operator | `admin` and `moderator` currently have equal moderation powers, including delete. `account_manager` manages curated accounts only. `finance`, `campaigns` and `shop` have no moderation powers (M-146). Roles are keyed to Matlao `identities`, not to AccessLobby roles. |
| Curated accounts | [`0017_managed_accounts.sql`](../apps/api/migrations/0017_managed_accounts.sql), `POST /auth/switch-account` | Staff with `account_manager` switch into curated accounts. Every request is logged (M-022). Curated accounts have no AccessLobby person. |
| Organisation accounts | [`0021_organisation_accounts.sql`](../apps/api/migrations/0021_organisation_accounts.sql), [`accesslobby.client.ts`](../apps/api/src/auth/accesslobby.client.ts) | Linked to AccessLobby by organisation ID. Membership is rechecked through `accesslobby.memberships.v0.1`. The organisation's kind is self-described in Matlao (M-028). |
| AccessLobby refusals | `accesslobby.client.ts`, [`auth.service.ts`](../apps/api/src/auth/auth.service.ts) | At sign-in, a 401 or 403 from `/v1/me` becomes "AccessLobby did not admit this sign-in". On a receipt check, 401 or 403 is treated as `active:false` and the Matlao session ends. Matlao does not read the `error` code, so a suspension looks like a sign-out, and nothing is hidden. |
| Audit | `audit_events`, `moderation_actions` | Staff actions and switch-ins are recorded. |
| **Missing** | — | See the list after this table. |

What is missing today:

- hiding the content of a person suspended in AccessLobby
- account warnings, feature restrictions and Matlao suspension
- organisation-account suspension in Matlao
- strikes and appeals
- reports for comments, profiles, accounts, offerings, reviews or organisations
- report rate limits and staff permission tiers
- AccessLobby referrals and ZeroTrust Verify tasks
- the suspension that the follow count waits for (M-033)

## 2. Shared vocabulary

The same words as [ADR 024 section 2](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/adr/024-moderation-boundary.md#2-shared-vocabulary).

| Word | Meaning in Matlao |
| --- | --- |
| **Platform standing** | AccessLobby's `active`, `suspended` or `closed` for a person or organisation. Matlao reads it. It never writes it or turns it into a Matlao sanction. |
| **Matlao standing** (platform term: "app standing") | Good, warned, restricted or suspended **in Matlao only**. Matlao's own decision. |
| **Signal hold** | Matlao's record that it hid content **because of** AccessLobby standing. It is not a sanction, and staff never edit it. |
| **Verification** | ZeroTrust Verify's result for a person or organisation. Matlao shows it as AccessLobby reports it and never sets it. |
| **Admission** | AccessLobby's entry grant for Matlao. Not a Matlao moderation tool. |
| **Content action** | Flag, unflag, return to draft, hide, restore or delete one item. This exists today. |
| **Report** | A member telling Matlao about something in Matlao. |
| **Case** | Matlao's own record of a matter. Never shared with AccessLobby. |
| **Referral** | Matlao staff asking AccessLobby to review a person's or organisation's platform standing, using `accesslobby.moderation-referral.v0.1`. |
| **Signal** | What AccessLobby tells Matlao: HTTP refusals today; `organizationStatus` in `accesslobby.memberships.v0.2` (being added in AccessLobby PR #158); `accesslobby.standing.v0.1` (proposed). |
| **Notice** | Matlao telling an account what it did and why. |
| **Appeal** | The account asking Matlao to look again at **Matlao's** decision. |
| **Block** | A member's own safety tool. Not moderation. It never leaves Matlao. |

## 3. Who owns what

| Matter | Owner | Matlao's part |
| --- | --- | --- |
| Person suspended, closed or reinstated everywhere | AccessLobby | React to the signal and hide content while the person is suspended (section 6). Refer when needed (section 7). Send appeals about the suspension to AccessLobby. |
| Sign-in security lock, passwords, MFA | AccessLobby (Keycloak) | None. A failed sign-in is never a sanction. |
| Verification of people and organisations, and background checks | ZeroTrust Verify | Send tasks to ZeroTrust Verify (section 8). Show results only as AccessLobby reports them. |
| Organisation suspension, closure and ownership | AccessLobby | Show the stated kind as "Self-described" unless AccessLobby reports otherwise. React to the signal. Refer misrepresentation. |
| Admission to Matlao | AccessLobby registry; the app owner decides | Not used for moderation (ADR 024 decision 3). |
| Matlao account standing: warn, restrict, Matlao suspension | **Matlao** | Section 4. |
| Organisation account standing in Matlao | **Matlao** | The same sanctions, applied to the organisation's Matlao account. |
| Curated accounts | **Matlao** | The same sanctions, plus curated-account controls. |
| All content, messages, reviews, offerings, profiles and attached services | **Matlao** | This exists; extend the reasons and reports. |
| Reports, cases, appeals about Matlao actions, blocks, staff roles, audit | **Matlao** | Sections 4 and 5. |
| Legal requests about Matlao content | Matlao's data, through the owner's single intake | Answer for Matlao's data only. |
| Child-safety material found in Matlao | Matlao holds it | Hide it at once. Preserve evidence with restricted access. Tell the owner. Refer the person (`child_safety`, urgent). Never send the material to AccessLobby. |

## 4. Matlao account moderation to add

Each item extends an existing table or route where one exists.

### 4.1 Sanctions: warn, restrict, Matlao suspension

- **New table `account_sanctions`** holds the **current** state. A table is needed because `moderation_actions` records history, not state that runs until an end time. Its columns:
  - `account_id`, and `kind` (`warning`, `restriction` or `suspension`)
  - `features`, for restrictions
  - `starts_at`, and `ends_at` (null means until lifted)
  - `reason`, `note`, and `report_id` or `case_ref`
  - `actor_identity_id`
  - `lifted_at`, `lifted_by` and `lift_reason`
- **History stays in `moderation_actions`.** Add `account` to `target_kind`, and add `warn`, `restrict`, `suspend` and `lift` to `action`. Content and accounts then share one history, as M-020 intended.
- **Restrictable features.** Each restriction has an end time.
  - `post`
  - `comment`
  - `sell`: create or edit offerings, and reply to enquiries as the seller
  - `message`: start or reply to enquiries
  - `follow`
  - `review`
  - `report`
- **Matlao suspension.** Every Matlao action is refused. Sign-in still works, so the person can read the notice and appeal (decision 1). While the suspension lasts, their profile and content are either hidden (recommended) or left visible (the default until decided).
- **Enforcement point.** `AuthService.assertMutation` in [`auth.service.ts`](../apps/api/src/auth/auth.service.ts) gains a feature argument. It checks active sanctions in the same transaction. Read-only routes check suspensions and signal holds to decide what is visible.
- **Counts.** Follower counts, people lists and search leave out accounts under a Matlao suspension or a signal hold. This closes the follow-count item from M-033.
- **End times.** A worker job lifts expired sanctions and records `lift` in `moderation_actions`. The check also compares `ends_at` with the current time, so an expired sanction never blocks anyone, even before the job runs.

### 4.2 Organisation accounts in Matlao

- Sanctions apply to the organisation's Matlao account (`accounts.kind = 'organization'`).
- While that account is suspended in Matlao, members cannot act for it. They return to their personal account, as they do when a membership ends (M-028).
- This never changes the AccessLobby organisation or its memberships. If the matter concerns the organisation as a whole, Matlao refers it.

### 4.3 Curated accounts

- The same sanctions and content actions apply. A curated account is never referred to AccessLobby, because it has no AccessLobby person.
- An `admin` can **freeze switch-in** to a curated account during a case (new column `accounts.switch_in_frozen_at`).
- An `account_manager` cannot lift a sanction on a curated account or moderate others' content (decision 9).
- Misuse by a staff member while switched in is an internal staff matter: remove the role in `staff_roles`. Staff are ordinary AccessLobby people, so refer them only on the same grounds as anyone else.

### 4.4 Strikes and repeat history

- A **strike** is either of these, provided it was not reversed on appeal:
  - an upheld hide or delete of the account's content
  - a sanction on the account
- Strikes are computed from `moderation_actions` and `account_sanctions`. There is no separate counter.
- Staff see the account's history and strike count in the moderation panel. Strikes expire after 180 days (recommended).
- Strikes never trigger a sanction automatically (decision 4). The panel suggests a next step, and a person decides.

### 4.5 Notices and appeals

- **Notices.** Reuse `notifications` and `OWNER_NOTICE`. Add notices for warning, restriction, suspension and lift, each with the reason label, the end time and an "Appeal" link. Flags stay internal.
- **New table `moderation_appeals`.** Its columns:
  - `moderation_action_id` (or `sanction_id`) and `account_id`
  - `statement`, up to 2,000 characters
  - `status`: `open`, `upheld`, `reversed` or `changed`
  - `decided_by`, `decided_at` and `decision_note`
- **Accepted split.** Matlao hears appeals about Matlao's own actions only. An AccessLobby suspension is appealed to AccessLobby, and Matlao's notice says so.
- **Rules (recommended):**
  - one appeal per action, within 14 days
  - decided by a staff member other than the one who acted
  - a reversal restores the content or lifts the sanction, and is recorded in `moderation_actions`
  - the result is sent as a notice
- **Routes.** `POST /moderation/appeals` for the affected account. `GET /admin/appeals` and `POST /admin/appeals/:id/decide` for staff.

### 4.6 Reports for everything

- **Extend `content_reports`** instead of adding a table:
  - add `target_kind` (`post`, `attachment`, `comment`, `profile`, `account`, `offering`, `review`, `organization`) and `target_id`
  - make `post_id` nullable
  - backfill `target_kind = 'post'`, or `'attachment'` where `attachment_id` is set (M-037)
- **New route `POST /reports`** with `{targetKind, targetId, reason, details, clientRequestId}`. Keep `POST /posts/:id/reports`, with its optional `attachmentId`, as it is.
- **Keep `message_reports` separate.** A message report unlocks staff access to a private message, which needs its own rule.
- **One reason list.** Merge the member and staff lists into one set of codes, so a report's reason can become the action's reason. This is the list named in the peer guide. It adds `child_safety`, `harassment`, `hate`, `violence`, `impersonation`, `privacy`, `ban_evasion` and `report_abuse` to the staff list. Each code maps to an AccessLobby referral category (section 7).
- **Queue.** `GET /admin/moderation` lists open reports of every kind, oldest and most urgent first. `child_safety` and `violence` go to the top.

### 4.7 Protecting reporting from abuse

- At most 20 reports a day per account, and one open report per reporter and target (recommended).
- The reported account never learns who reported it.
- Many reports from new or linked accounts against one target are grouped as one item, not counted as many.
- A reporter with many dismissed reports is shown lower in the queue. Nothing happens to them automatically. Staff may restrict their `report` feature with reason `report_abuse`.
- Members can report and block in one step.

### 4.8 Staff role separation

Recommended permissions (decision 3). Today `admin` and `moderator` are equal.

| Action | `moderator` | `admin` | `account_manager` |
| --- | --- | --- | --- |
| Content actions (exist) | Yes | Yes | Curated accounts' content only, as today |
| Warn; restrict for up to 7 days | Yes | Yes | No |
| Restrict for longer; Matlao suspension | No | Yes | No |
| Decide appeals about Matlao actions | Yes, if not the original actor | Yes, if not the original actor | No |
| Freeze curated switch-in | No | Yes | No |
| Refer to AccessLobby (staff may refer, accepted; which staff is decision 8) | No | Yes | No |
| Send a verification task to ZeroTrust Verify for a member | No | Yes | No |
| Act on their own account or an account they manage | No | No | No |

### 4.9 Audit

- `moderation_actions` records every content and account action.
- `audit_events` records appeals, referrals, verification tasks, report dismissals, switch-in freezes and signal holds.
- No action is taken without a reason code.

## 5. Mapping to existing tables and routes

| Need | Extend | New |
| --- | --- | --- |
| Account action history | `moderation_actions`: add `account` to `target_kind`; add `warn`, `restrict`, `suspend` and `lift` to `action` | — |
| Current sanctions with end times | — | `account_sanctions` |
| Reports of every kind | `content_reports`: add `target_kind` and `target_id`, keep `attachment_id`; new `POST /reports` | — |
| Private message reports | `message_reports` (unchanged) | — |
| Reasons | Merge `MODERATION_REASONS` and `REPORT_REASONS` | — |
| Notices | `notifications`, `OWNER_NOTICE` | — |
| Appeals | — | `moderation_appeals` and three routes |
| Enforcement | `AuthService.assertMutation` | — |
| Staff panel | `/moderation/` page, `GET /admin/moderation`, `GET /admin/moderation/:kind/:id` (add `account`) | `POST /admin/accounts/:id/sanctions`, `POST /admin/sanctions/:id/lift` |
| Curated controls | `accounts`: add `switch_in_frozen_at` | — |
| Referrals | — | `moderation_referrals`: Matlao's copy of what it sent (AccessLobby referral ID, status, Matlao case reference) |
| AccessLobby standing copy and signal holds | — | `accesslobby_standing`: person or organisation ID, standing, `until`, `fetched_at`. A labelled copy that staff never edit. Content is hidden while it is `suspended` or `closed`. |
| Verification tasks | — | `verification_tasks`: Matlao's record of tasks sent to ZeroTrust Verify (subject ID, aspect, ZeroTrust Verify reference, time). Results are read from AccessLobby, never stored as Matlao's own decision. |

## 6. Reacting to AccessLobby signals

| Signal | How Matlao sees it | What Matlao does |
| --- | --- | --- |
| Session ended, sign-out elsewhere, authentication invalidated | Receipt check returns 401 or `active:false` (exists) | End the Matlao session (exists). This is not a sanction, and nothing is hidden. |
| Person suspended in AccessLobby | `/v1/me` returns 403 `identity_suspended` at sign-in or on any bearer call; receipt check returns 401 | End sessions (exists). Read the `error` code and say "Your AccessLobby account is not active". **Hide the person's public profile and content** with a signal hold (accepted). Do **not** create a Matlao sanction. |
| Person suspended or closed while not signed in | `accesslobby.standing.v0.1` (proposed, ADR 024 section 4.3) | Store the standing in `accesslobby_standing`. If suspended, hide the content while the suspension lasts. If closed, hide it permanently, then delete or anonymise it under Matlao's retention rules. Until this signal exists, Matlao can only hide content for people it sees being refused. |
| Person reinstated | Standing is `active`; sign-in works | Remove the signal hold. Never lift Matlao's own sanctions, and never restore content that Matlao staff hid. |
| Organisation suspended | Today: the organisation disappears from the projection. Pending: `organizationStatus: "suspended"` in v0.2 (AccessLobby PR #158). | End "acting for" (this already happens for a missing membership). With v0.2, show the organisation account as "unavailable". |
| Organisation closed | Proposed standing signal | As for a suspension, then Matlao's retention rules. |
| Entry denied | `/v1/application-entry` returns 403 | No access (exists). This is not a sanction. |
| Verification result | `typeStatus` in memberships v0.2 | Show "Self-described", "Verification pending", "Verified by ZeroTrust Verify" or "Not verified" exactly as reported. Grant nothing for it unless the owner decides otherwise later. |

When Matlao moves to `accesslobby.memberships.v0.2` for organisation kinds (M-028), it requests the version that includes `organizationStatus`.

## 7. When Matlao refers to AccessLobby

Matlao refers only when the matter concerns the person or organisation as a whole, never one item of content. Staff may refer (accepted). Which staff may do so is decision 8; the recommendation is `admin`.

| Matlao reason or finding | Referral category | Urgent |
| --- | --- | --- |
| `child_safety` | `child_safety` | Always |
| Credible threat (`violence`) | `violent_threat` | Always |
| `scam`, or fraud across accounts or apps | `fraud_or_scam` | No |
| `impersonation` of a real person | `impersonation` | No |
| New accounts that evade a Matlao suspension | `ban_evasion` | No |
| An organisation pretending to be a body it is not | `organisation_misrepresentation` | No |
| Signs of a taken-over account | `account_compromise` | No |
| Fake or bulk accounts (`spam`) | `spam_or_fake_account` | No |
| Sustained `harassment` or `hate` across apps | `harassment_or_hate` | No |
| Exploitative `sexual_content` | `sexual_exploitation` | No |

**What Matlao sends:**
- the AccessLobby person or organisation ID (from `identities.accesslobby_person_id` or `accounts.accesslobby_organization_id`)
- the category
- a neutral summary of at most 500 characters
- Matlao's case reference
- the urgent flag

**What Matlao never sends:** content, media, message text, screenshots, the reporting member's identity, email addresses or phone numbers.

Matlao keeps acting on its own content while a referral is open. Only an AccessLobby operator decides the outcome.

## 8. Verification through ZeroTrust Verify

- **Who starts a task.** When an organisation owner asks for verification, or a member asks about themselves, Matlao sends the task to ZeroTrust Verify with the AccessLobby organisation or person ID. Staff may also send a task when they need a check during a case (decision 13).
- **ZeroTrust Verify's part.** It handles consent, evidence and background checks under its own intake contract, which is not defined here.
- **How results arrive.** For organisations, the result reaches AccessLobby through the proposed verifier-only `accesslobby.verification-result.v0.1`. Matlao reads it as `typeStatus` in memberships v0.2. Person verification is proposed in AccessLobby and not built.
- **What Matlao stores.** Only its task record (`verification_tasks`). It stores no documents, registration numbers or background-check results.
- **Self-described kinds.** The kind Matlao stores today (M-028, `self_described_in_matlao`) stays self-described. When AccessLobby has a kind, AccessLobby's value and status win, and Matlao offers the owner the copy described in M-028.

## 9. What Matlao must never do

- Suspend, close, warn or restrict an AccessLobby person or organisation, or change memberships or roles there.
- Verify a person or an organisation's kind or name.
- Run background checks itself.
- Show anything as verified that AccessLobby does not report as verified.
- Keep a second login, password or credential store, or sign anyone in outside AccessLobby.
- Revoke AccessLobby admission grants as a moderation tool (ADR 024 decision 3).
- Copy AccessLobby's standing into `account_sanctions`.
- Treat a 401 as a suspension.
- Send content, private messages, evidence or reporter identities to AccessLobby.
- Read or write AccessLobby's database, or let AccessLobby read Matlao's.
- Automatically lift its own sanctions because AccessLobby reinstated someone.
- Leave a suspended person's public content visible once Matlao knows of the suspension.
- Refer a curated account.

## 10. Owner decisions for Matlao

**Accepted on 12 December 2026:**
- the platform-wide contract
- ZeroTrust Verify as the verifier
- "Yes hide." (content of a person suspended in AccessLobby)
- "Yes that split." (appeals)
- "Yes." (staff may refer)

The decisions below are **open**. Each recommendation is a recommendation only.

| # | Decision | Recommendation | Default if undecided |
| --- | --- | --- | --- |
| 1 | What a **Matlao** suspension does to the account's public profile and content | Hide them, shown as "account unavailable", matching the owner's answer for AccessLobby suspensions. Allow sign-in only for the notice and appeal. | Actions blocked; content stays visible |
| 2 | Restrictable features | `post`, `comment`, `sell`, `message`, `follow`, `review`, `report` | The same list |
| 3 | Staff permission tiers | The table in section 4.8 | `admin` and `moderator` stay equal, as today |
| 4 | Strikes | Computed history, 180-day expiry, no automatic sanctions | History shown, no expiry, no automatic sanctions |
| 5 | Appeals of Matlao actions | One per action, within 14 days, decided by a different staff member | The same |
| 6 | Report limits | 20 a day, one open report per target | The same |
| 7 | One reason list for members and staff | Merge, adding the codes in section 4.6 | Two lists, as today |
| 8 | Which staff may refer to AccessLobby | `admin` only | `admin` only |
| 9 | Curated-account controls | `admin` freezes switch-in; `account_manager` cannot lift sanctions | The same |
| 10 | Child-safety handling | Hide at once. Preserve evidence with access limited to `admin`. Notify the owner. Refer urgently. The owner takes legal advice on reporting duties in Ghana, Nigeria and other markets. | Hide and preserve; no external report until the owner decides |
| 11 | Retention of reports, cases, evidence and signal holds | Decide with legal advice | Keep; no deletion job |
| 12 | Whether anything in Matlao depends on a verified status | Nothing for now; show the status only | Nothing |
| 13 | Who may send verification tasks to ZeroTrust Verify | The organisation owner, or the person themselves, from settings. Also `admin` during a case, with the subject's consent collected by ZeroTrust Verify. | Owner or person only |

## 11. Phased plan

Estimates are in focused engineering days. They exclude review wait, CI, staging and owner decisions.

Migration numbers are the next free ones at build time. `main` now ends at `0027_attachments_collection_privacy.sql` (M-037), so the placeholders below start at `0028`. The integration owner allocates the real numbers (AGENTS.md). The migrations are named here, not written.

| Phase | Scope | Migration (named, not written) | Effort | Depends on |
| --- | --- | --- | --- | --- |
| M1 | Read AccessLobby `error` codes. Add signal holds that hide a suspended person's content on 403. Keep a copy of AccessLobby standing. | `0028_accesslobby_standing.sql` | 2–4 | "Yes hide." (accepted) |
| M2 | Sanctions, enforcement in `assertMutation`, the lift job, notices, the staff panel, the follow-count fix and the curated freeze | `0029_account_sanctions.sql` | 6–10 | Decisions 1–3 |
| M3 | Reports for every target, `POST /reports`, merged reasons, report limits and grouping, report-and-block | `0030_report_targets.sql` | 4–7 | Decisions 6–7 |
| M4 | Appeals of Matlao actions, strike history, staff permission tiers | `0031_moderation_appeals.sql` | 5–8 | Decisions 4–5 |
| M5 | Standing polling for people who are not signed in; display of v0.2 `organizationStatus` and `typeStatus` | None beyond M1 | 2–3 | AccessLobby ADR 024 phases 1–2 and PR #158 |
| M6 | Referral client and records, ZeroTrust Verify task records, child-safety runbook | `0032_referrals_and_verification_tasks.sql` | 3–5 | AccessLobby ADR 024 phase 4; ZeroTrust Verify's intake contract; decisions 8, 10 and 13 |
| | **Total** | | **22–37** | |

M1 comes first because the owner's "Yes hide." decision applies now. M1 to M4 need nothing new from AccessLobby. M5 and M6 wait for the matching AccessLobby phases and for ZeroTrust Verify.

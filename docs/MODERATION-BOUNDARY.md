# Matlao moderation and the AccessLobby boundary

**Proposed design · 12 December 2026 · Decision [M-036](handoff/DECISIONS_LOG.md#m-036--12-december-2026--moderation-boundary-with-accesslobby-proposed).** Nothing here is built or accepted. Written against `main` at `8d09f52`, rebased onto `7085a68`. Every choice is an open owner decision (section 9), and its default applies until the owner decides. No code, migration or setting changes with this document.

Companion record: AccessLobby [ADR 024, moderation boundary between AccessLobby and peer apps](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/adr/024-moderation-boundary.md) (proposed, branch `docs/adr-024-moderation-boundary-20261212`). Both documents use the same words and contract names.

## Owner request

On 12 December 2026 the owner asked: "Also setup all that is needed for all types of account moderation (and every other types of Moderations on Matlao app) and all kinds of moderations on Matlao; ensure they also dont conflict with AccessLobby and ownership or features and fuctions is not breached or duplicated or confused between AccessLobby and Matlao."

## In plain English

AccessLobby decides who a person or organisation is and whether they may use AccessLobby at all. Matlao decides everything that happens inside Matlao: posts, comments, messages, reviews, offerings, and whether an account may post, sell, message or follow here.

Matlao already moderates content. This design adds **account** moderation inside Matlao: warnings, feature restrictions, a Matlao-only suspension with an end time, notices, appeals, reports for every kind of thing, and protections against abusive reporting.

Matlao never suspends anyone in AccessLobby, never verifies an organisation and never keeps its own login. When Matlao thinks a person should be stopped everywhere, it sends AccessLobby a **referral** with the person's ID and a category, never the content. AccessLobby decides.

## 1. What exists today

Verified in code at `8d09f52`.

| Area | Where | What it does |
| --- | --- | --- |
| Content moderation | [`moderation.policy.ts`](../apps/api/src/admin/moderation.policy.ts), [`0015_moderation.sql`](../apps/api/migrations/0015_moderation.sql), [`0019_moderation_more.sql`](../apps/api/migrations/0019_moderation_more.sql), `POST /admin/moderation/:kind/:id` | Staff (`admin` or `moderator`) flag, unflag, return to draft, hide, restore or delete posts, offerings, comments, profile photo and bio, reviews and reported private messages. Each action needs a reason from a fixed list and the current version. History in `moderation_actions`. Owners get a notice for hide, draft, restore and delete (M-020, M-024, M-026). |
| Member reports | `content_reports` (posts only), `POST /posts/:id/reports`; `message_reports`, `POST /enquiries/:id/messages/:messageId/report` | Posts and private messages only. Staff can read a private message only after a participant reports it. Idempotent by `clientRequestId`. |
| Two reason lists | `REPORT_REASONS` in [`content.engagement.ts`](../apps/api/src/content/content.engagement.ts); `MODERATION_REASONS` in `moderation.policy.ts` | Members choose from spam, scam, harassment, hate, sexual content, **child safety**, violence, impersonation, privacy, copyright, misleading and other. Staff choose from a different list that has no child-safety, harassment, hate, violence, impersonation or privacy codes. Message reports use the staff list. |
| Blocks | `account_blocks`, `POST`/`DELETE /accounts/:id/block` | Either direction hides posts, comments (M-014), attached services and stops interaction. |
| Staff roles | `staff_roles` (`admin`, `moderator`, `account_manager`), provisioned by an operator | `admin` and `moderator` currently have the same moderation powers, including delete. `account_manager` manages curated accounts only. Keyed to Matlao `identities`, not to AccessLobby roles. |
| Curated accounts | [`0017_managed_accounts.sql`](../apps/api/migrations/0017_managed_accounts.sql), `POST /auth/switch-account` | Staff with `account_manager` switch into curated accounts; every request is logged (M-022). Curated accounts have no AccessLobby person. |
| Organisation accounts | [`0021_organisation_accounts.sql`](../apps/api/migrations/0021_organisation_accounts.sql), [`accesslobby.client.ts`](../apps/api/src/auth/accesslobby.client.ts) | Linked by AccessLobby organisation ID. Membership rechecked through `accesslobby.memberships.v0.1`. Kind is self-described in Matlao (M-028). |
| AccessLobby refusals | `accesslobby.client.ts`, [`auth.service.ts`](../apps/api/src/auth/auth.service.ts) | Sign-in: `/v1/me` 401 or 403 becomes "AccessLobby did not admit this sign-in". Receipt check: 401 or 403 is treated as `active:false` and the Matlao session ends. The `error` code is not read, so a suspension looks the same as a sign-out. |
| Audit | `audit_events`, `moderation_actions` | Staff actions and switch-ins are recorded. |
| **Missing** | — | Account warnings, feature restrictions, Matlao suspension, organisation-account suspension in Matlao, strikes, appeals, reports for comments, profiles, accounts, offerings, reviews or organisations, report rate limits, staff permission tiers, AccessLobby referrals. The follow count waits for suspension (M-033). |

## 2. Shared vocabulary

Same words as [ADR 024 section 2](https://github.com/WB-DevWorld/AccessLobby/blob/docs/adr-024-moderation-boundary-20261212/docs/adr/024-moderation-boundary.md#2-shared-vocabulary).

| Word | Meaning in Matlao |
| --- | --- |
| **Platform standing** | AccessLobby's `active`, `suspended` or `closed` for a person or organisation. Matlao reads it; never writes or copies it as its own sanction. |
| **Matlao standing** | Good, warned, restricted or suspended **in Matlao only**. Matlao's own decision. |
| **Admission** | AccessLobby's entry grant for Matlao. Not a Matlao moderation tool. |
| **Content action** | Flag, unflag, return to draft, hide, restore or delete one item (exists). |
| **Report** | A member telling Matlao about something in Matlao. |
| **Case** | Matlao's own record of a matter. Never shared with AccessLobby. |
| **Referral** | Matlao asking AccessLobby to review a person's or organisation's platform standing: `accesslobby.moderation-referral.v0.1`. |
| **Signal** | What AccessLobby tells Matlao: HTTP refusals today; `organizationStatus` in `accesslobby.memberships.v0.2` and `accesslobby.standing.v0.1` (both proposed). |
| **Notice** / **Appeal** | Matlao tells the account what it did and why; the account asks Matlao to look again. |
| **Block** | A member's own safety tool. Not moderation. Never leaves Matlao. |

## 3. Who owns what

| Matter | Owner | Matlao's part |
| --- | --- | --- |
| Person suspended, closed or reinstated everywhere | AccessLobby | React to the signal (section 6). Refer when needed (section 7). |
| Sign-in security lock, passwords, MFA | AccessLobby (Keycloak) | None. Never treat a failed sign-in as a sanction. |
| Organisation verification, suspension, closure, ownership | AccessLobby | Show the stated kind as "Self-described". React to the signal. Refer misrepresentation. |
| Admission to Matlao | AccessLobby registry, decided by the app owner | Not used for moderation (ADR 024 decision 3). |
| Matlao account standing: warn, restrict, Matlao suspension | **Matlao** | Section 4. |
| Organisation account standing in Matlao | **Matlao** | Same sanctions, applied to the organisation's Matlao account. |
| Curated accounts | **Matlao** | Same sanctions, plus curated controls. |
| All content, messages, reviews, offerings, profiles | **Matlao** | Exists; extend reasons and reports. |
| Reports, cases, appeals, blocks, staff roles, audit | **Matlao** for Matlao matters | Sections 4 and 5. |
| Legal requests about Matlao content | Matlao data, through the owner's single intake | Answer for Matlao's data only. |
| Child-safety material found in Matlao | Matlao holds it | Hide at once, preserve evidence under restricted access, tell the owner, refer the person (`child_safety`, urgent). Never send the material to AccessLobby. |

## 4. Matlao account moderation to add

Every item extends an existing table or route where one exists.

### 4.1 Sanctions: warn, restrict, Matlao suspension

- **New table `account_sanctions`** holds the **current** state: `account_id`, `kind` (`warning`, `restriction`, `suspension`), `features` for restrictions, `starts_at`, `ends_at` (null means until lifted), `reason`, `note`, `report_id` or `case_ref`, `actor_identity_id`, `lifted_at`, `lifted_by`, `lift_reason`. A table is needed because `moderation_actions` records history, not time-bounded state.
- **History stays in `moderation_actions`.** Add `account` to `target_kind` and `warn`, `restrict`, `suspend`, `lift` to `action`. One history for content and accounts, as M-020 intended.
- **Restrictable features:** `post`, `comment`, `sell` (create or edit offerings, reply to enquiries as seller), `message` (start or reply to enquiries), `follow`, `review`, `report`. Each restriction has an end time.
- **Matlao suspension:** every Matlao action is refused. Sign-in still works so the person can read the notice and appeal (decision 1). Their profile and content are hidden from others while suspended (recommended) or left visible (default until decided).
- **Enforcement point:** `AuthService.assertMutation` in [`auth.service.ts`](../apps/api/src/auth/auth.service.ts) gains a feature argument and checks active sanctions in the same transaction. Read-only routes check suspension for visibility.
- **Counts:** follower counts, people lists and search leave out accounts under Matlao suspension. This closes the follow-count item left open in M-033.
- **End times:** a worker job lifts expired sanctions and records `lift` in `moderation_actions`. Until it runs, the check also compares `ends_at` with the current time, so an expired sanction never blocks.

### 4.2 Organisation accounts in Matlao

- Sanctions apply to the organisation's Matlao account (`accounts.kind = 'organization'`). While it is suspended in Matlao, members cannot act for it and return to their personal account, as they do when a membership ends (M-028).
- This never changes the AccessLobby organisation or its memberships. If the matter is about the organisation as a whole, Matlao refers it.

### 4.3 Curated accounts

- The same sanctions and content actions apply. A curated account is never referred to AccessLobby because it has no AccessLobby person.
- An `admin` can **freeze switch-in** to a curated account during a case (new column `accounts.switch_in_frozen_at`).
- An `account_manager` cannot lift a sanction on a curated account or moderate others' content (decision 9).
- Misuse by a staff member while switched in is an internal staff matter: remove the role in `staff_roles`. Staff are ordinary AccessLobby people; refer them only on the same grounds as anyone else.

### 4.4 Strikes and repeat history

- A **strike** is an upheld hide or delete of the account's content, or a sanction, that was not reversed on appeal. Strikes are computed from `moderation_actions` and `account_sanctions`; no separate counter.
- Staff see the account's history and strike count in the moderation panel. Strikes expire after 180 days (recommended).
- No automatic sanction from strikes (decision 4). The panel suggests a next step; a person decides.

### 4.5 Notices and appeals

- **Notices:** reuse `notifications` and `OWNER_NOTICE`. Add notices for warning, restriction, suspension and lift, with the reason label, the end time and an "Appeal" link. Flags stay internal.
- **New table `moderation_appeals`:** `moderation_action_id` (or `sanction_id`), `account_id`, `statement` (up to 2,000 characters), `status` (`open`, `upheld`, `reversed`, `changed`), `decided_by`, `decided_at`, `decision_note`.
- **Rules (recommended):** one appeal per action, within 14 days; decided by a staff member other than the one who acted; a reversal restores the content or lifts the sanction and is recorded in `moderation_actions`; the result is sent as a notice.
- **Routes:** `POST /moderation/appeals` for the affected account; `GET /admin/appeals` and `POST /admin/appeals/:id/decide` for staff.

### 4.6 Reports for everything

- **Extend `content_reports`** instead of adding a table: add `target_kind` (`post`, `comment`, `profile`, `account`, `offering`, `review`, `organization`) and `target_id`, make `post_id` nullable, and backfill `target_kind = 'post'`.
- **New route** `POST /reports` with `{targetKind, targetId, reason, details, clientRequestId}`. Keep `POST /posts/:id/reports` as it is.
- **Keep `message_reports` separate.** A message report unlocks staff access to a private message, which needs its own rule.
- **One reason list.** Merge the member and staff lists into one set of codes, so a report's reason can become the action's reason. Add to the staff list: `child_safety`, `harassment`, `hate`, `violence`, `impersonation`, `privacy`, `ban_evasion` and `report_abuse`. Map each code to an AccessLobby referral category (section 7).
- **Queue:** `GET /admin/moderation` lists open reports of every kind, oldest and most urgent first. `child_safety` and `violence` go to the top.

### 4.7 Protecting reporting from abuse

- At most 20 reports a day per account and one open report per reporter and target (recommended).
- The reported account never learns who reported.
- Many reports from new or linked accounts against one target are grouped as one item, not counted as many.
- A reporter with many dismissed reports is shown lower in the queue. Nothing happens to them automatically. Staff may restrict `report` with reason `report_abuse`.
- "Report and block" in one step for members.

### 4.8 Staff role separation

Recommended permissions (decision 3). Today `admin` and `moderator` are equal.

| Action | `moderator` | `admin` | `account_manager` |
| --- | --- | --- | --- |
| Content actions (exists) | Yes | Yes | Curated accounts' content only, as today |
| Warn; restrict up to 7 days | Yes | Yes | No |
| Restrict longer; Matlao suspension | No | Yes | No |
| Decide appeals | Yes, if not the original actor | Yes, if not the original actor | No |
| Freeze curated switch-in | No | Yes | No |
| Refer to AccessLobby | No | Yes | No |
| Act on their own account or an account they manage | No | No | No |

### 4.9 Audit

`moderation_actions` for every content and account action. `audit_events` for appeals, referrals, report dismissals and switch-in freezes. No action without a reason code.

## 5. Mapping to existing tables and routes

| Need | Extend | New |
| --- | --- | --- |
| Account action history | `moderation_actions.target_kind` + `account`; `action` + `warn`, `restrict`, `suspend`, `lift` | — |
| Current sanctions with end times | — | `account_sanctions` |
| Reports of every kind | `content_reports` + `target_kind`, `target_id`; `POST /reports` | — |
| Private message reports | `message_reports` (unchanged) | — |
| Reasons | `MODERATION_REASONS` and `REPORT_REASONS` merged | — |
| Notices | `notifications`, `OWNER_NOTICE` | — |
| Appeals | — | `moderation_appeals`, three routes |
| Enforcement | `AuthService.assertMutation` | — |
| Staff panel | `/moderation/` page, `GET /admin/moderation`, `GET /admin/moderation/:kind/:id` (add `account`) | `POST /admin/accounts/:id/sanctions`, `POST /admin/sanctions/:id/lift` |
| Curated controls | `accounts` + `switch_in_frozen_at` | — |
| Referrals | — | `moderation_referrals` (Matlao's copy of what it sent: AccessLobby referral ID, status, Matlao case reference) |
| AccessLobby standing cache | — | `accesslobby_standing` (person or organisation ID, standing, `until`, `fetched_at`); a labelled copy, never edited by staff |

## 6. Reacting to AccessLobby signals

| Signal | How Matlao sees it | What Matlao does |
| --- | --- | --- |
| Session ended, sign-out elsewhere, authentication invalidated | Receipt 401 or `active:false` (exists) | End the Matlao session (exists). No sanction. |
| Person suspended in AccessLobby | `/v1/me` 403 `identity_suspended` at sign-in; receipt 401 | End sessions (exists). Read the `error` code and say "Your AccessLobby account is not active" instead of the generic message. Do **not** create a Matlao sanction. |
| Person suspended or closed while not signed in | `accesslobby.standing.v0.1` (proposed, ADR 024 section 4.3) | Store in `accesslobby_standing`. Suspended: keep content visible by default (ADR 024 decision 2). Closed: hide profile and content, then delete or anonymise under Matlao's retention rules. |
| Person reinstated | Standing `active`; sign-in works | Restore only what was hidden **because of the signal**. Never lift Matlao's own sanctions. |
| Organisation suspended | Today: the organisation disappears from the projection. Proposed: `organizationStatus: "suspended"` in v0.2 | End "acting for" (exists for a missing membership). With v0.2, show the organisation account as "unavailable" (recommended). |
| Organisation closed | Proposed standing signal | As suspended, then Matlao's retention rules. |
| Entry denied | `/v1/application-entry` 403 | No access (exists). Not a sanction. |

When Matlao moves to `accesslobby.memberships.v0.2` for organisation kinds (M-028), it should request the version that includes `organizationStatus`.

## 7. When Matlao refers to AccessLobby

Only for the person or organisation as a whole, never for one item of content. Only an `admin` refers (decision 8).

| Matlao reason or finding | Referral category | Urgent |
| --- | --- | --- |
| `child_safety` | `child_safety` | Always |
| Credible threat (`violence`) | `violent_threat` | Always |
| `scam`, `fraud` across accounts or apps | `fraud_or_scam` | No |
| `impersonation` of a real person | `impersonation` | No |
| New accounts that evade a Matlao suspension | `ban_evasion` | No |
| Organisation pretending to be a body it is not | `organisation_misrepresentation` | No |
| Signs of a taken-over account | `account_compromise` | No |
| Fake or bulk accounts (`spam`) | `spam_or_fake_account` | No |
| Sustained `harassment` or `hate` across apps | `harassment_or_hate` | No |

**What Matlao sends:** the AccessLobby person or organisation ID (from `identities.accesslobby_person_id` or `accounts.accesslobby_organization_id`), the category, a neutral summary of at most 500 characters, Matlao's case reference and the urgent flag.

**What Matlao never sends:** content, media, message text, screenshots, the reporting member's identity, email addresses or phone numbers. Matlao keeps acting on its own content while a referral is open.

## 8. What Matlao must never do

- Suspend, close, warn or restrict an AccessLobby person or organisation, or change memberships or roles there.
- Verify an organisation's kind or name, or show a kind as verified.
- Keep a second login, password or credential store, or sign anyone in outside AccessLobby.
- Revoke AccessLobby admission grants as a moderation tool (ADR 024 decision 3).
- Copy AccessLobby's standing into `account_sanctions`, or treat a 401 as a suspension.
- Send content, private messages or reporter identities to AccessLobby.
- Read or write AccessLobby's database, or let AccessLobby read Matlao's.
- Automatically undo its own sanctions because AccessLobby reinstated someone.
- Refer a curated account.

## 9. Owner decisions for Matlao

All are **open**. Each recommendation is a recommendation only.

| # | Decision | Recommendation | Default if undecided |
| --- | --- | --- | --- |
| 1 | What a Matlao suspension does to the account's public profile and content | Hide them, shown as "account unavailable"; sign-in allowed for notice and appeal only | Actions blocked, content stays visible |
| 2 | Restrictable features | `post`, `comment`, `sell`, `message`, `follow`, `review`, `report` | Same list |
| 3 | Staff permission tiers | Table in section 4.8 | `admin` and `moderator` stay equal, as today |
| 4 | Strikes | Computed history, 180-day expiry, no automatic sanctions | History shown, no expiry, no automatic sanctions |
| 5 | Appeals | One per action, 14 days, a different staff member decides | Same |
| 6 | Report limits | 20 a day, one open report per target | Same |
| 7 | One reason list for members and staff | Merge, adding the codes in section 4.6 | Two lists, as today |
| 8 | Who may refer to AccessLobby | `admin` only | `admin` only |
| 9 | Curated-account controls | `admin` freezes switch-in; `account_manager` cannot lift sanctions | Same |
| 10 | Content of a person suspended in AccessLobby | Follow ADR 024 decision 2 (keep visible; hide on closure) | Keep visible |
| 11 | Child-safety handling | Hide at once, preserve evidence with access limited to `admin`, notify the owner, refer urgently; the owner takes legal advice on reporting duties in Ghana, Nigeria and other markets | Hide and preserve; no external report until the owner decides |
| 12 | Retention of reports, cases and evidence | Decide with legal advice | Keep; no deletion job |

## 10. Phased plan

Estimates are focused engineering days. They exclude review wait, CI, staging and owner decisions. Migration numbers are the next free ones at build time. `0027` is already claimed by the open `feat/attach-privacy-rankings` work, so the placeholders below start at `0028`; the integration owner allocates the real numbers (AGENTS.md). Named here, not written.

| Phase | Scope | Migration (named, not written) | Effort | Depends on |
| --- | --- | --- | --- | --- |
| M1 | Sanctions, enforcement in `assertMutation`, lift job, notices, staff panel, follow-count fix, curated freeze | `0028_account_sanctions.sql` | 6–10 | Decisions 1–3 |
| M2 | Reports for every target, `POST /reports`, merged reasons, report limits and grouping, report-and-block | `0029_report_targets.sql` | 4–7 | Decisions 6–7 |
| M3 | Appeals, strike history, staff permission tiers | `0030_moderation_appeals.sql` | 5–8 | Decisions 4–5 |
| M4 | Read AccessLobby `error` codes; v0.2 `organizationStatus`; standing cache and polling | `0031_accesslobby_standing.sql` | 4–7 | AccessLobby ADR 024 phases 1 and 4 |
| M5 | Referral client and records, child-safety runbook | `0032_moderation_referrals.sql` | 2–4 | AccessLobby ADR 024 phase 3; decisions 8 and 11 |
| | **Total** | | **21–36** | |

M1 to M3 need nothing from AccessLobby and can start once the owner decides. M4 and M5 wait for the matching AccessLobby phases.

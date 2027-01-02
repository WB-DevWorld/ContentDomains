# Known issues and technical debt

What was weak, unproven or unfinished on 23 December 2026 at `4c40f91`, brought up to date on 1 January 2027. Part of the [retrospective](README.md). Small page faults are kept in the [experience audit](../quality/EXPERIENCE-AUDIT.md) and are not all copied here. For the state today check the code and the [implementation status](../handoff/IMPLEMENTATION_STATUS.md).

**How to use it.** Keep each TD number. When something is fixed, move its row to [Fixed](#fixed) with the pull request. "Now" means before or during the pilot.

## Not proven yet

These are gaps in evidence. The code may be right.

| ID | What has not been shown | Why it matters | Evidence | When |
| --- | --- | --- | --- | --- |
| TD-01 | A signed-in order on the launch versions: bag, delivery, payment, stock, dispatch, refund | It is the launch. One order did on staging on 24 December: bus delivery, paid by card on Paystack's test page, read into ERPNext by hand. Next-day delivery, two of one item, Mobile Money, a refund and a plan are still to be tried | [Issue 264](https://github.com/WB-DevWorld/ContentDomains/issues/264) | Now |
| TD-02 | A plan paid through Medusa | Plans cannot open that way before it passes | M-150 | Now |
| TD-03 | Manual Mobile Money, including a rejected payment and a large screenshot through the web server | A size limit could refuse real proof | M-151 | Now |
| TD-04 | Bookings, ads, surveys and data plans used by a signed-in person | They were tested by code only | EA-039, M-132 to M-135 | Before each is promoted |
| TD-05 | A real waitlist email from request to arrival, and mail after the library upgrade ([PR 245](https://github.com/WB-DevWorld/ContentDomains/pull/245)) | Invitations depend on it. Admin › Invites › “Send me a test email” is the way to try it (M-212); still to be seen in a real inbox | M-104, M-212 | Now |
| TD-06 | A real suspension arriving from AccessLobby | Safety | [PR 262](https://github.com/WB-DevWorld/ContentDomains/pull/262) | Now |
| TD-07 | A cheap phone, a [screen reader](../quality/SCREEN-READER-SESSION.md). (200% text and keyboard: done on a local copy, 28 December, M-213) | The standard asks for it. Four people who did not know Matlao used staging without help on 30 December ([L-64](LESSONS_LEARNED.md#l-64)) | EA-029, EA-030, EA-045, EA-047 | Now |
| TD-08 | Capacity on the real servers with real amounts of data | Measured on 29 December with an empty database and signed-out visitors only, without an error. With 100,000 members there are figures from a local copy only | M-116, M-198, [PR 374](https://github.com/WB-DevWorld/ContentDomains/pull/374) | Before opening sign-up |

## Delivery and running

| ID | Issue | Effect | Suggested fix | When |
| --- | --- | --- | --- | --- |
| TD-10 | 89 browser journeys run on every pull request (M-176, M-196), at phone width only, and in Safari's engine when a journey changes. None runs on staging after a release | A fault in the real sign-in, storage or payment service still waits for a person | The same journeys after each staging release, once TD-11 is solved; add wider screens | Next |
| TD-11 | No automation identity on staging | Signed-in checks wait for the owner | The check is built and off (M-197). Set it up as in [operations](../OPERATIONS.md#signed-in-check-of-staging-m-197): the owner makes the two accounts | Now |
| TD-13 | Alerts are built (M-172) and the server scripts report since 26 and 27 December. Until people are named, the admins are told by email if the server can send it. One real alert of staging reached the owner on 31 December; none of matlao.com has been seen to arrive yet | An alert that does not arrive helps nobody | Name the people in Admin › Alerts on both sites and send a test ([steps](../OPERATIONS.md#logs-request-ids-and-alerts)) | Now |
| TD-14 | Staging builds from source; production uses finished images | Staging does not prove the exact production package | Release the same image to both | Later |
| TD-16 | Staging's backups are kept only on that server | Loss of the server loses them. Production's are copied elsewhere | Copy off the server, or accept in writing that staging can be lost | Later |
| TD-17 | The status page and decision log are about 1,000 KB (630 KB on 23 December), and many rows still say "In review" after their release | Slow starts, wrong statements, conflicts | [R-05](RECOMMENDATIONS.md#r-05) | After the release |
| TD-70 | The second copy of uploaded originals is built (M-172) but not switched on | A lost bucket loses every original | The owner chooses a second store; then its bucket and key go into the settings ([steps](../STORAGE.md#the-second-copy-of-members-files)) | Before opening sign-up |
| TD-72 | The public code has no licence file | Nobody else may reuse it, which may not be what is meant | The owner decides; say it in the README | Later |
| TD-73 | Recovery is written and practised with made-up data (17 seconds, M-172), but not with a real backup on a real empty server | The first real time still holds surprises: server, images, DNS, sign-in | One command does the practice; it needs a rented server for an hour and the owner's backup key and password ([steps](../knowledge/INCIDENT_AND_RECOVERY.md#practise-with-a-real-backup)) | Before opening sign-up |
| TD-77 | The API's tests are run with `--experimental-strip-types`, and `apps/api/tsconfig.json` leaves them out, so nothing checks their types (tried on 25 December: the type check does not pass with them included, mostly because the built files have no type descriptions) | A test can use a function wrongly and still pass | Produce the type descriptions, then check the tests in CI | Later |
| TD-80 | The check from outside depends on GitHub's schedule, which ran it 10 times in 56 hours instead of about 110 (28 December). matlao.com and staging now look at each other every minute instead (M-172 addendum) | If both servers, or Cloudflare, are down at once, nobody is told for hours | See the first look work on both sites after the release. A monitor on a third server is optional and needs the owner's yes | Later |
| TD-85 | Cloudflare rewrites the email addresses in our pages and needs a script to put them back. Without scripts, Help and the privacy notice show "[email protected]" (seen on matlao.com, 29 December; the addresses are right in a normal browser) | A program that reads our policies finds no email address there. The WhatsApp number and the contact page are still there | Mark the addresses in the page so that Cloudflare leaves them alone, or switch the setting off there; then look again without scripts ([L-59](LESSONS_LEARNED.md#l-59)) | Later, small |
| TD-86 | A connection that was opened and never used holds up the stop of the web server, and of the API by the same mechanism (local copy, 2 January; not seen on a server) | At a release the old web server can wait until Docker ends it, 10 seconds by default, and the API up to 60. Running requests were answered before. How often it happens is unknown; browsers do not reach these servers directly, a proxy stands between | In `ops/web-connections.mjs` and `apps/api/src/keep-alive.ts`: from the stop signal on, close each second the connections from which nothing was read. Tried: 1.0 second. Add a test with a limit | Later |

## Shop and money

| ID | Issue | Effect | Suggested fix | When |
| --- | --- | --- | --- | --- |
| TD-24 | Whose balance a refund of a split payment comes from is not confirmed by the provider. Matlao assumes its own, so a seller owes back their share of every refunded booking (M-211 addendum) | If Paystack takes it from the seller itself, they would pay twice until the switch in Admin › Bookings is turned off | Written answer from the provider | Before bookings with money |
| TD-25 | The shop reads at most 1,000 products from each Medusa store | Later products would not appear | Paging and search at the source (`apps/api/src/shop/medusa.ts`) | Before a large catalogue |
| TD-27 | Hiding a product waits for every connected store | Slow staff action | Hide first, refresh afterwards | Later |
| TD-28 | Cards do not renew by themselves. Extra seats can be bought but are switched off ([PR 282](https://github.com/WB-DevWorld/ContentDomains/pull/282)) | Members must act each month | Build after plans are proven | Later |
| TD-83 | Deleting an account closes its unpaid bookings, and a seller's unpaid payment to Matlao, without asking Paystack first (`content/account-data.ts`, read in the code, 28 December) | A payment made moments before could be missed; Paystack's own message can still recover a booking or a seller's payment | Ask Paystack before closing | Before bookings take real money |

## Product and content

| ID | Issue | Effect | Suggested fix | When |
| --- | --- | --- | --- | --- |
| TD-30 | "Hair" is written into the article prompt, the ready list and shop defaults | A second subject would get hair articles | Per-subject settings and a readiness list; review `feat/content-domains-extension` | Before a second subject |
| TD-31 | Rankings have no researched, published lists | An empty promise on a main menu item | Publish a few well-sourced lists, or say "coming" | Now |
| TD-32 | Data plans describe reports that do not exist | Trust | Keep checkout closed | Before selling |
| TD-33 | Policies are in force without a lawyer's review. The owner accepted this on 23 December (M-152) | Legal risk, especially on returns | One review of all texts, when the owner chooses | Later |

## Code

| ID | Issue | Effect | Suggested fix | When |
| --- | --- | --- | --- | --- |
| TD-40 | Very large files: `content.service.ts` 3,036 lines, `shop.service.ts` 2,205, `promotion.service.ts` 1,450 (1 January; each about a fifth to a third longer than on 23 December) | Conflicts and slow review | Split by journey when next changed | Later |
| TD-41 | 37 style files, 495 hard-coded colours, unused old styles (EA-010, EA-012) | Inconsistent look, surprises from order | Tokens, one file per part, delete unused | Later |
| TD-42 | Most database tests run in an in-process database (49 of 71 API test files mention it) | Rights and version differences can hide | Run persistence tests on PostgreSQL 17 as the runtime role | Now for new tests |
| TD-43 | Some web tests only look for words in source files | They pass while the page is wrong | Replace with tests that act, starting with money pages | Later |
| TD-45 | Library updates wait: [PR 367](https://github.com/WB-DevWorld/ContentDomains/pull/367) and [PR 369](https://github.com/WB-DevWorld/ContentDomains/pull/369). The workflow that should have merged small ones never started ([L-26](LESSONS_LEARNED.md#l-26)) | Slow drift, and a safety repair could wait unseen | [PR 404](https://github.com/WB-DevWorld/ContentDomains/pull/404): a policy with levels, tests and hours. It needs the owner's yes. Keep the test database at the servers' major version | Now |

## Privacy and safety

| ID | Issue | Effect | Suggested fix | When |
| --- | --- | --- | --- | --- |
| TD-50 | Git history still holds operational details removed from current files (M-141) | Public knowledge | Treat them as public; change what depends on them being secret | Now |
| TD-53 | Built (M-177, and M-203 for wallet money given up before a restored backup; that switch is off until the owner has legal advice): the text of deleted accounts, posts, comments, collections and files is erased, also for earlier deletions. Left: names and emails inside `audit_events`, which the app may not change by design | Staff audit records can hold a name or email | A lawyer says how long audit records are needed | After legal advice |
| TD-52 | No rule for how long original uploads are kept, and the storage clean-up for downgraded plans only records | Cost and privacy | The owner's rule, then a job with a dry run | Later |

## Conflicts found in the notes

| ID | Conflict | What we did |
| --- | --- | --- |
| TD-60 | EA-131 named two different findings: the wallet tick in [PR 276](https://github.com/WB-DevWorld/ContentDomains/pull/276) and shop descriptions in [PR 277](https://github.com/WB-DevWorld/ContentDomains/pull/277) | Settled on 24 December: the shop keeps EA-131 and the wallet finding is EA-133 |
| TD-61 | EA-028 says the browser security policy only reports. `apps/web/next.config.ts` enforces it (M-085, [PR 110](https://github.com/WB-DevWorld/ContentDomains/pull/110)) | Corrected in the audit with this folder |
| TD-62 | The status page still pointed at [PR 1](https://github.com/WB-DevWorld/ContentDomains/pull/1) and 11 December as the current state | Corrected with this folder |
| TD-64 | The parity report of 12 December ([Document 6](../design/06-V10-PARITY-RECHECK-2026-12-12.md)) was written before most of the later work merged and is still easy to quote | Read it as history. A fresh comparison on staging has not been recorded as complete |
| TD-63 | [AGENTS.md](../../AGENTS.md) and [DELIVERY.md](../DELIVERY.md) said agents turn on auto-merge while the repository setting was off | Settled on 26 December: the setting is on |

## Fixed

| ID | Fixed by |
| --- | --- |
| TD-26, same-day delivery could be chosen after closing time | In source on 26 December (M-151 addendum, EA-093), wherever Medusa sends its hours: same-day leaves the list once it can't arrive today. Medusa's production has to send them before the shop opens |
| TD-44, a test could fail when the clock passed a minute | 31 December, [PR 386](https://github.com/WB-DevWorld/ContentDomains/pull/386): the comments in it are counted by the hour |
| TD-15, migrations were not checked for long locks | In source on 28 December (M-194): a check with the tests, and a short wait for a table in use. A rehearsal on a restored copy stays a step of each production release ([database](../DATABASE.md#how-it-is-tested)) |
| TD-51, new tables had to be remembered for the download | In source on 28 December (M-193): a test lists every table that names an account. Deleted text has its own test since M-177 |
| TD-22, a sponsorship was charged at a price that was not compared with the one shown, and a repeated request could pay twice | In source on 28 December (M-211): the booking carries the stamp of the price that was shown. Released on 29 December. Paying for several promoted posts at once still has no request key (EA-078) |
| TD-74, a paid booking could be marked expired while payments were switched off | In source on 28 December (M-211), with a test for bookings and for what sellers owe Matlao. Released on 29 December. Not yet tried with the real Paystack |
| TD-81, a started sign-in ended after 10 minutes, while AccessLobby's confirmation link works for 30 | In source on 26 December (M-188): 45 minutes for signing in and joining. Not yet tried on staging with a real email |
| TD-82, "12,50" typed as a price was saved as GHS 1,250 | In source on 26 December (M-188): refused beside the field |
| TD-12, GitHub did not enforce the merge rules | 26 December: the ruleset is on, seen with [PR 342](https://github.com/WB-DevWorld/ContentDomains/pull/342) ([delivery](../DELIVERY.md#switching-it-on)) |
| TD-71, secret scanning, push protection and Dependabot alerts were off | 26 December: switched on with the same script |
| TD-78, quick events on one pull request could cancel a merge check and hold back staging | M-172 follow-up, 25 December: no concurrency group; the checker reads again after it wrote |
| TD-79, a failing hourly erase of deleted text was only in a log | M-172 follow-up, 25 December: told in Admin › Alerts from the second failure in a row |
| TD-20, launch products showed code marks in their descriptions | [PR 277](https://github.com/WB-DevWorld/ContentDomains/pull/277), 24 December. Not yet looked at on staging for this record |
| TD-21, a plan could start from a test payment if modes were mixed | [PR 275](https://github.com/WB-DevWorld/ContentDomains/pull/275), 24 December |
| TD-23, the wallet kept the agreement tick when the amount changed | [PR 284](https://github.com/WB-DevWorld/ContentDomains/pull/284), 24 December |
| TD-75, `DATABASE_POOL_MAX` could be set on a server and reached no container | 28 December (M-217): `ops/compose.yml` hands it on; a test reads the finished Compose file |
| TD-76, the browser journeys ran in Chromium only | 28 December (M-196): they also run in WebKit, Safari's engine, when a journey changes, each Monday and by hand. A failure there does not stop a merge |

# Matlao retrospective and shared lessons

What was built between 7 and 23 December 2026, what it taught us, and what the next person or AI agent should do with it. Written for someone who was not there. The owner asked for it on 23 December 2026 and asked for it to be renewed every three days (M-155). On 25 December the owner asked for more: write lessons down as they happen, read what other teams learned, and tell them what is new.

**It is a dated record, not the live status.** For what is true today read the [implementation status](../handoff/IMPLEMENTATION_STATUS.md), and for the reason behind a rule read the [decision log](../handoff/DECISIONS_LOG.md). If this folder disagrees with either, or with the code, they win: correct this folder.

## Where to start

| You want to | Read |
| --- | --- |
| Start work here as an AI agent, or brief one | [AI agent guide](AI_AGENT_GUIDE.md), after [AGENTS.md](../../AGENTS.md) |
| Know what happened, piece of work by piece of work | [Project history](PROJECT_HISTORY.md) |
| Know how well it went, honestly | [Project retrospective](PROJECT_RETROSPECTIVE.md) |
| Avoid repeating a mistake | [Lessons learned](LESSONS_LEARNED.md) |
| Start a similar product | [What we would do differently](WHAT_WE_WOULD_DO_DIFFERENTLY.md) |
| Know why the system is shaped this way | [Technical decisions](TECHNICAL_DECISIONS.md) |
| Know what is weak or unfinished | [Known issues and technical debt](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) |
| Decide what to do next | [Recommendations](RECOMMENDATIONS.md) |
| Use what other teams learned, or tell them something | [Lessons from other teams](FROM_OTHER_TEAMS.md) |

Ease-of-use lessons are kept in the [cross-app learning record](../quality/CROSS-APP-LEARNING.md) (XL numbers) and are not repeated here.

## Ten things to remember

1. **Merged is not tested.** At the time of writing, no real signed-in order had gone from Matlao through the launch versions of every system, although most of the shop was merged and earlier versions had taken test orders. See [L-01](LESSONS_LEARNED.md#l-01).
2. **Give automation its own test sign-in on the first day.** Its absence is the main reason signed-in checks stayed open. See [L-02](LESSONS_LEARNED.md#l-02).
3. **Run tests with the same limited database role as the live app.** Tests with full rights passed twice while staging failed. See [L-03](LESSONS_LEARNED.md#l-03).
4. **Write money rules as worked examples and get a yes before the first migration.** See [L-04](LESSONS_LEARNED.md#l-04).
5. **List what the business needs before choosing a platform.** Three shop designs were recommended in one evening, and the code of the last one moved to another repository four days later. See [L-05](LESSONS_LEARNED.md#l-05).
6. **Search what the owner already supplied, and the code, before you say something is missing.** See [L-06](LESSONS_LEARNED.md#l-06).
7. **Agree the merge order first and ask for the owner's approval last.** Approvals belong to one exact commit. See [L-07](LESSONS_LEARNED.md#l-07).
8. **Measure with realistic amounts of data.** Speed faults were invisible until a copy held a million posts. See [L-08](LESSONS_LEARNED.md#l-08).
9. **Never let a slow or failing partner stop your own page.** See [L-09](LESSONS_LEARNED.md#l-09).
10. **One short live status, or it goes stale.** See [L-10](LESSONS_LEARNED.md#l-10).

## How sure we are

| Label | Meaning |
| --- | --- |
| **Fact** | Read in the code, Git, a pull request, the decision log or a thread. The source is named. Statements without a label in the history are facts of this kind |
| **Conclusion** | Our reading of several facts. It could be wrong |
| **Recommendation** | Advice. Not a decision until the owner or the decision log says so |

"On staging" means that version was released there. It does not mean that somebody used the feature signed in, unless the text says so.

## What was reviewed

Reviewed at commit `4c40f91` on `main`, 23 December 2026, and completed on 24 December with the project chat, the stored files and the status rows.

| Source | How much |
| --- | --- |
| Git history | All 716 commits on `main` listed. Selected changes opened, not every diff |
| Pull requests | All 277 listed with state and title: 257 merged, 14 closed without merging, 6 open. Descriptions and changes read for the ones cited |
| Issues | The one plain issue, [264](https://github.com/WB-DevWorld/ContentDomains/issues/264) |
| [Decision log](../handoff/DECISIONS_LOG.md) | Read completely |
| [Implementation status](../handoff/IMPLEMENTATION_STATUS.md) | Every row and handoff opened. Long ones were read only at their beginning |
| Other documents | Handoff, delivery, quality and cross-app records read; the rest opened where a statement depended on them |
| Code | Structure, sizes and the points cited. This was not a new code review |
| Project threads | All 59 opened, including the one that wrote this. See below |
| Project chat | Every page, 11 to 24 December. Long messages were shortened |
| Private project files: plans, reviews and handoffs of 7 to 11 December | The two most useful (the release review of 8 December and the repair handoff of 10 December) read fully. The other reviews and plans read in part, at least their conclusions |
| Private project files: exported ChatGPT conversations | The owner's messages listed for 15 of them, shortened. The assistant's answers read only in a few places. Research on subjects outside Matlao was not used |
| Private project files: reports of 12 to 20 December | The staging, billing, revenue and commerce reports read in part. Their long evidence annexes were not opened |
| Private project files: screenshots, pictures, archives | Listed, not looked at |
| Tools outside this project (ChatGPT, Cursor, other teams' own project spaces) | **Not available**, except for the exports above and what is in this repository |

The project files are private. Only general lessons from them are repeated here. No production or staging system was inspected, apart from the public status address of matlao.com.

### Threads

Threads are working conversations inside the private project, so they are named here but cannot be linked. "Read" means every message returned was read. In a few of these the owner's very long opening message was cut short by the tool. "Paged" means every page was opened but long messages were shortened.

| Coverage | Threads |
| --- | --- |
| **Read (40)** | Review Matlao fully before taking over · Check every sign-in and join link · Improve Matlao shop design and customer journey · Fix Matlao shop order and delivery gaps · Check Matlao can handle 20,000 daily users · Design Matlao's media storage and delivery · Move Matlao shop to one checkout · Audit the ERPNext, PIM and commerce ecosystem · Gather Matlao marketing and adoption plans · Make invites prominent and build referrals · Move Matlao staging to new AccessLobby · Seed staging with test accounts and posts · Build bookings with deposits and fees · Build Matlao Ads sponsorships and native ads · Choose email providers for the ecosystem · Fix missing images on Matlao staging · Speed up pages with many API calls · Hand off Matlao Medusa shop to CETECH_Medusa · Fix last staging audit leftovers · Review Chameleon UI-UX files and plan · Ready Matlao for global users and payments · Launch Data and Intelligence plans · Add light surveys across Matlao · Set up analytics and hide token on staging · Assess a server for Matlao production · Design how Matlao adds content domains · Complete and perfect Matlao Rankings · Write ERPNext, PIM and commerce handover · Design Matlao's data, analytics and ads stack · Improve Matlao admin and set its principles · Add hair brand rankings per country · Learn from leading commerce and social platforms · Accept AccessLobby's new token format · Make Admin and Rankings tabs scale · Improve member names, handles and staff controls · Finish locations in Studio posting · Redesign the Rankings page · Preserve Matlao's lessons for every team · Audit v10 against staging and set design standards · Match post page and popups to v10 |
| **Paged, long messages shortened (19)** | Get Matlao ready for 26 December (up to the evening of 23 December) · Review and fix Matlao web app · Plan Matlao's next work and cleanup · Make Matlao's quality standard permanent · Review Matlao before first users · Redesign Community pages and Studio · Audit Matlao staging against v10 · Maximise Matlao app installs on every device · Add new delivery options and manual MoMo · Make the Promote page simple to use · Take Matlao plan payments through Medusa · Create Matlao's trust and returns policies · Complete every unfinished Matlao feature · Turn on every switched-off Matlao feature · Get Matlao ready for real users · Build CETECH's Medusa shop for Matlao · Build Matlao's shop, ads and revenue features · Build plans and WooCommerce billing · Rank Matlao's ways to make money |
| **Could not be opened** | None |

## Keeping it current

**The same day:** whoever learns something that would change what the next person does adds the lesson in the pull request that taught it. If it could cost another team money, data or a day, they are [told the same day](FROM_OTHER_TEAMS.md#how-we-share).

**Once a day while work is active,** an agent looks only at what is new since the last date below, here and in the other teams' lessons. A day without anything new adds nothing. Every third day, counted from 23 December 2026, it also does steps 3 and 4 below in full.

1. Read the new commits, pull requests, decisions and threads.
2. Add a lesson only if it is new, tied to something that happened, and useful to someone else. Give it the next L number. Never reuse a number.
3. Move fixed items out of [known issues](KNOWN_ISSUES_AND_TECHNICAL_DEBT.md) with the pull request that fixed them, and close finished [recommendations](RECOMMENDATIONS.md).
4. If a lesson helps every product, add a row to the [cross-app record](../quality/CROSS-APP-LEARNING.md) too.
5. Read the shared issue and the other teams' new lessons. Check each useful one against our code, and write the answer in [lessons from other teams](FROM_OTHER_TEAMS.md).
6. If nothing is worth adding, add nothing.
7. This repository is public. No names, addresses, keys, server details, private conversations or customer information. Say "the owner".

| Edition | Covers up to | Change |
| --- | --- | --- |
| 1 | 23 December 2026, `4c40f91` | First edition. Completed on 24 December from the full project chat, the stored files, the status rows and two threads: L-25 to L-31, the days before the repository, and the test orders that worked |
| 2 | 24 December 2026, `50148c1` | With the knowledge base (M-159): L-32 to L-34, TD-70 to TD-74, TD-23 closed, the day's merges in the history, [reusable patterns](../knowledge/KNOWLEDGE_TRANSFER.md) |
| 3 | 25 December 2026, `d1c8eb2` | L-35 to L-42, TD-75 to TD-77, history section 23, corrected sign-in and order statements, and the first [lessons from other teams](FROM_OTHER_TEAMS.md) |
| 4 | 26 December 2026, `c71f034` on main and release 6 (`dbdf61a`) | L-43 to L-50, history section 24, TD-81 and TD-82 found through other teams' lessons and repaired (M-188), 13 more lessons checked, and what others took from us |
| 5 | 27 December 2026, `d4d79da` | L-51 to L-53, nine more lessons checked, one fault found through AccessLobby and repaired (M-175 addendum) |
| 6 | 28 December 2026, `280e4e8` | L-56 to L-58, seven more lessons checked, and two of them taken over in source (M-172 addendum). L-54 and L-55 come with release 8 |
| 7 | 29 December 2026, `753f9af` | L-59 to L-62, the full text of L-56 and L-57 now that matlao.com has the repair, history section 25, TD-75 and TD-76 closed, TD-85 new, 13 more lessons from other teams checked and one noted to do |
| 8 | 1 January 2027, `a4cf20f` on main and staging | L-63 to L-72 (the first five were added day by day, L-72 with M-239), history section 26, TD-26 and TD-44 closed, TD-45 explained, 27 more lessons from other teams looked at since edition 7, and the requirements compared with the code |

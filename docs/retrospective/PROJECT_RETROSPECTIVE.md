# Project retrospective

An honest look at the first two weeks, 9 to 23 December 2026. Part of the [retrospective](README.md). The events are in the [history](PROJECT_HISTORY.md); the changes we would make are in [what we would do differently](WHAT_WE_WOULD_DO_DIFFERENTLY.md).

## The short answer

In two weeks a prototype became a working product with real accounts, publishing, moderation, a shop, plans and a live site by invitation. The engineering base is sound. The main weakness is proof: far more was built than was used by a real signed-in person from start to finish. The second weakness is coordination: so much was built side by side that a large part of the effort went into merging, numbering, re-approving and correcting status notes.

## What worked well

| What | Why we think so |
| --- | --- |
| **One application and one worker** (M-002) | *Fact:* no service had to be split to reach the capacity measured in M-116. *Conclusion:* separate services would have slowed the first two weeks |
| **Asking the server for every permission** (M-003) | Identity could move to a new AccessLobby address without trusting anything from the browser |
| **Changeable partners behind one interface** | The plan payment route changed twice and the shop backend twice. Plans, orders and pages were kept each time |
| **Additive database changes** | *Fact:* the 30 migrations waiting for production passed a rehearsal on made-up data (the first 27 took under a second), and the older app version still started on the newer database |
| **Written reasons** | The decision log settled several disagreements about what had been agreed, including the one about places (M-088, M-092) |
| **Counting before and after** | Request counts (M-111) and a seeded copy (M-116) turned "it feels slow" into exact causes |
| **Independent review of the exact final version** | It found serious faults that passing tests had missed: five in [PR 248](https://github.com/WB-DevWorld/ContentDomains/pull/248), and in [PR 251](https://github.com/WB-DevWorld/ContentDomains/pull/251) one person's address could have been shown to the next person on the same browser |
| **Agreeing the contract between two pieces of work first** | [PR 246](https://github.com/WB-DevWorld/ContentDomains/pull/246) and [PR 251](https://github.com/WB-DevWorld/ContentDomains/pull/251) were built at the same time against an agreed list of fields, and fitted |
| **Handing over with history and a contract** | Medusa moved to another team with its Git history and a document of every call Matlao makes (M-122) |
| **Saying what was not checked** | Most notes name what was imitated. That is why this review could be written |

## What did not work well

| What | Evidence | Root cause (conclusion) |
| --- | --- | --- |
| **Signed-in journeys stayed unproven** | "Not checked on staging" appears in handoff after handoff. No full order on the launch versions by 23 December | Agents may not type passwords, no test sign-in was made for automation, and until about 23 December the agents' own workspace could not reach staging |
| **Breadth before the main journey** | Ads, bookings, surveys, data plans and currencies were built on 21 December, before a real order. The owner decided to continue income features in parallel | No agreed first journey that had to pass before widening. This is a trade-off, not a fault of the features |
| **Faults that only live rights or live data show** | [PR 118](https://github.com/WB-DevWorld/ContentDomains/pull/118), [PR 224](https://github.com/WB-DevWorld/ContentDomains/pull/224), [PR 270](https://github.com/WB-DevWorld/ContentDomains/pull/270), [PR 277](https://github.com/WB-DevWorld/ContentDomains/pull/277) | Tests ran with full database rights, clean data and stand-in partners |
| **Rework of money rules** | Bookings about four times in an afternoon; promotion refunds M-058 then M-099 then M-100; checkout M-117 then M-124 | Rules were discussed in words, then built, then understood through the result |
| **Merge friction** | [PR 131](https://github.com/WB-DevWorld/ContentDomains/pull/131) lost the race to merge four times. [PR 263](https://github.com/WB-DevWorld/ContentDomains/pull/263) and [PR 269](https://github.com/WB-DevWorld/ContentDomains/pull/269) needed approval again because something else merged first and had to be taken in | Everyone appends to the end of the same files, and approvals belong to one commit |
| **Notes that went stale** | 109 rows still say "In review"; the title of the status page still said 11 December at the time of this review | The status file is also the diary. Nobody owns closing a row after merge |
| **Answers given too early** | Said to be missing or blocked when it was not: organisation types, a production sign-in service, storage keys, a DNS record | The agent looked in one place, or repeated an older note |
| **The owner carried the messages** | The owner copied notes between four teams by hand for days, and repeated approvals for single steps | No shared public status until 23 December, and work that only one person could unblock |
| **Early advice not followed up** | The 8 December review named the main weakness of this project two weeks before we did | Advice was filed, not turned into tracked work |
| **Found late** | Slow shop, missing phone number at checkout, three nearly identical people pages | No one walked through the whole journey as a buyer or a new member until late |

## What surprised us

- **Small operational details stopped more than big designs did.** `ls | head -1`, a stray dot in an address, a full disk and a storage limit each stopped something important.
- **A feature can be merged, green and still impossible to try.** Sample accounts were staff-managed ones, which are not allowed to sell, so seller journeys could not be tested with them (EA-027).
- **Another product's research found our gaps.** Comparing the shop with research written for a different CETECH store led to [PR 247](https://github.com/WB-DevWorld/ContentDomains/pull/247).
- **The most used question was "is everything completed?"** Status words that mean one exact thing are part of the product for an owner who does not read code.

## Mistakes made by the AI agents

Written plainly, because the next agent can make the same ones.

1. The first takeover review had 11 errors or overstatements. The owner asked for it to be done again, reading the material properly.
2. A place catalogue was built from one document although a later decision was more complete.
3. A question from the owner was treated once as an instruction.
4. The owner was asked for a storage key they had already saved, told a key could not read when a daily limit was the cause, and asked for a DNS change they had already made.
5. A sign-out on a shared server also removed a saved login that other apps used.
6. A pull request claimed complete coverage of a standard when four requirements were missing.
7. A lesson saved in shared notes was wrong ("do not fetch before sign-in is known") until the agent who had done the work corrected it.
8. Build times were estimated in months before the code was read; most of the work already existed.
9. Reports let the owner believe that staging matched the prototype when it did not. The owner found the differences by using it: the header, title sizes, a missing data-saver switch, a page nobody could reach from the menus.
10. A prototype's brand colours were changed without being asked.

## What we could not judge

- Whether members understand and like the product. No first-time person has been observed.
- How the site behaves on a cheap phone, with a screen reader, or on a real mobile network.
- Whether production carries the load measured on a local copy.
- Cost per member. Costs were estimated, not measured.
- Work kept only in other tools or other teams' private spaces ([coverage](README.md#what-was-reviewed)).

## Our overall judgement

*Conclusion.* The project was right to build quickly on a simple, well-guarded base. It would have reached a trustworthy launch sooner with one complete signed-in journey proven every day from the first week, and with fewer things under way at once.

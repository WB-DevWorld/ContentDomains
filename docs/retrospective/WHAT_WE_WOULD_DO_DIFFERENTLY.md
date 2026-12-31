# What we would do differently

If Matlao started again from nothing with what we know now. Part of the [retrospective](README.md). Everything under "Better way" is advice, not a decision. "Now" means before or during the pilot, "Later" means after it. The matching actions are in [recommendations](RECOMMENDATIONS.md).

## The order we would build in

1. One page of who the product is for, the one journey that must work, and the money rules as worked examples.
2. Sign-in, a test identity for automation, staging that releases itself, a backup that is restored, and one browser test. Nothing else until these work.
3. Publish a post and see it as a second person.
4. Buy one real thing with test money, from bag to refund.
5. Invite 10 to 20 people. Watch five of them.
6. Only then widen: more payments, promotion, bookings, ads.

## 1. Architecture and planning

- **Could be better:** the shop and the plan payments were chosen before their needs were listed.
- **Why the first way fell short:** three shop designs were recommended in one evening (M-117), the chosen one was built the same night, and it moved to another repository four days later (M-122).
- **Better way:** write down the seller of record, the payment route, who owns products, returns, currencies and stock before comparing platforms. One page is enough. Keep the single app with one worker, and keep partners behind an interface.
- **Benefit:** the comparison is made once, and the first build is the one that stays.
- **When:** now, for the next platform choice (for example payments outside Ghana).

## 2. Code organisation

- **Could be better:** a few files hold too much: `content.service.ts` has 2,332 lines and `shop.service.ts` 1,799. Styles are spread over 37 files.
- **Why the first way fell short:** parallel work met in the same files, and late-loading styles overrode others ([PR 148](https://github.com/WB-DevWorld/ContentDomains/pull/148)).
- **Better way:** split by journey (feed, post, profile; shelf, bag, order), one stylesheet per part with a prefix and tokens only.
- **Benefit:** fewer conflicts, smaller reviews, safer changes.
- **When:** later, one part at a time, whenever that part is being changed anyway.

## 3. Development workflow

- **Could be better:** up to a few dozen threads worked in parallel, and merges raced each other.
- **Why the first way fell short:** each merge moved `main`, could force a waiting branch to take it in (which needs new approvals) and could cancel a release ([PR 131](https://github.com/WB-DevWorld/ContentDomains/pull/131), [PR 140](https://github.com/WB-DevWorld/ContentDomains/pull/140), [PR 269](https://github.com/WB-DevWorld/ContentDomains/pull/269)).
- **Better way:** at most three or four changes waiting to merge, one person who sets the order, small pull requests from fresh `main`, and GitHub's own merge queue if the plan allows it.
- **Benefit:** the owner approves once, and `main` is always releasable.
- **When:** now.

## 4. Technology choices

- **Could be better:** some tools were added before checking what already existed, such as error tracking ([PR 209](https://github.com/WB-DevWorld/ContentDomains/pull/209), then [PR 213](https://github.com/WB-DevWorld/ContentDomains/pull/213)).
- **Why the first way fell short:** a day's setup was thrown away, and the choice had to be explained again.
- **Better way:** begin with a list of what the owner already runs. TypeScript, Next.js, NestJS and PostgreSQL were good choices and we would keep them. Leave large upgrades until after launch.
- **Benefit:** less to run, fewer accounts and bills.
- **When:** now, as a question in every design.

## 5. Components and reuse

- **Could be better:** the same thing was made more than once: two rendering modes, three people pages, similar sign-in text on about 20 pages ([PR 3](https://github.com/WB-DevWorld/ContentDomains/pull/3), [PR 235](https://github.com/WB-DevWorld/ContentDomains/pull/235), [PR 269](https://github.com/WB-DevWorld/ContentDomains/pull/269)).
- **Why the first way fell short:** every correction had to be made in several places, and people met different words for the same thing.
- **Better way:** one list of pages and menu names, one sign-in prompt and one notice pattern from the first week. These now exist (`menu-groups.ts`, `guest-prompt.tsx`).
- **Benefit:** consistent pages, and changes in one place.
- **When:** now for new pages; replace old copies as they are touched.

## 6. Database

- **Could be better:** the app's limited database role was not what the tests used.
- **Why the first way fell short:** staging refused what tests allowed ([PR 118](https://github.com/WB-DevWorld/ContentDomains/pull/118), [PR 224](https://github.com/WB-DevWorld/ContentDomains/pull/224)).
- **Better way:** every database test connects as the running app's role. A new function or table comes with its grants, its place in deletion and download, and an owner for each product or order row, in the same change.
- **Benefit:** a whole kind of fault disappears before merging.
- **When:** now.

## 7. Partners and integrations

- **Could be better:** partner behaviour was assumed and tested against stand-ins.
- **Why the first way fell short:** stand-ins agree with us. Real ones have limits, delays, daily caps, HTML in text and one secret key for every shop on an account.
- **Better way:** for each partner keep a short contract: calls and fields used, what "paid" means, limits, what happens when it is slow, how test and real money are told apart. Run one real call from staging every day.
- **Benefit:** faults show within a day, not on launch day.
- **When:** now for Medusa and Paystack.

## 8. Security and performance

- **Could be better:** a public repository received operational details in handoff notes, and photo delivery could not be cached.
- **Why the first way fell short:** removing details from current files does not remove them from history (M-141); a provider's daily limit blanked staging ([PR 189](https://github.com/WB-DevWorld/ContentDomains/pull/189)).
- **Better way:** scan every push for addresses and keys from day one, and keep operations notes private. Decide on day one which files are public, and give those a permanent address that can be cached. Count requests per page from the first page.
- **Benefit:** no clean-up later, and lower data use for members.
- **When:** the scan now. The rest is already done (M-111, M-118).

## 9. Testing and quality

- **Could be better:** 144 test files and no browser journey test.
- **Why the first way fell short:** every staff page broke on the first staging release ([PR 36](https://github.com/WB-DevWorld/ContentDomains/pull/36)), and the first click-through of staging found about 26 faults.
- **Better way:** five browser journeys that run in CI and again on staging after each release: join, post, find it as someone else, buy, and refund. Add keyboard and accessibility checks to the same run.
- **Benefit:** "merged" gets much closer to "works".
- **When:** now. This is the most valuable single change.

## 10. Documentation and communication

- **Could be better:** the mandatory reading is about 650 KB, and much of the status page was out of date.
- **Why the first way fell short:** a new agent spends a large part of its attention on old notes, then may still quote a wrong one.
- **Better way:** a one-screen status that is replaced, not extended; one file per decision; diaries in pull requests. Keep the reasons.
- **Benefit:** faster starts, fewer false statements and almost no merge conflicts in notes.
- **When:** just after the release, because it touches the files that every open pull request changes.

## 11. Priorities

- **Could be better:** new income features were built while the first order was unproven.
- **Why the first way fell short:** each unproven feature adds to what must be checked, explained and kept working.
- **Better way:** keep a short list of journeys that must be proven before new features start. If the owner chooses to widen anyway, say in one line what that delays.
- **Benefit:** real members and real payments sooner, and better information for the next choice.
- **When:** the owner's choice. The owner decided on 21 December to keep building income features in parallel.

## 12. Working together

- **Could be better:** the owner was asked similar things several times and by several threads.
- **Why the first way fell short:** answers lived in one conversation, approvals were lost when a branch had to take in `main`, and the owner carried messages between teams by hand until public status pages began on 23 December.
- **Better way:** a public status page for every team from the first day, one list of open questions, each with a recommendation and a default. Check yourself before asking. Ask for approval last. Show money rules as examples with real amounts.
- **Benefit:** fewer interruptions, and decisions that hold.
- **When:** now.

## What we would keep

One app and one worker, AccessLobby for identity, permissions on the server, additive migrations, the decision log's reasons, independent review, automatic staging releases with a backup first, public status between teams, and the owner's approval for money, sign-in and production.

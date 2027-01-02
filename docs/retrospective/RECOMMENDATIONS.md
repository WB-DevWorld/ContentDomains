# Recommendations

What to do next, in order, with a clear finish for each. Part of the [retrospective](README.md). These are advice from the review of 23 December 2026. The live next step is always in the [implementation status](../handoff/IMPLEMENTATION_STATUS.md#exact-next-action). Work on money, sign-in, migrations, delivery and production still needs the owner's approval ([rules](../DELIVERY.md#what-waits-for-the-owner)).

## First: finish the launch

### R-01

**Prove one real journey from bag to refund.** Use staging, signed in, with test money: order with card, order with manual Mobile Money, reject one payment, refund one order, and check the stock and the books on the other systems.
*Finished when:* each step has a date, an order number kept privately, and "passed" or a fault. *Closes:* TD-01, TD-02, TD-03.

### R-02

**Release in the agreed order and look at the live site afterwards.** One team at a time. After Matlao's release check sign-in and the invitation page on matlao.com, then the next team goes.
*Finished when:* the live status names the new commit and somebody has signed in on it.
*Done for the release of 29 December 2026:* the owner signed in on it a minute after the move. It stays the rule for each later one.

### R-03

**Look at the last money and shop fixes on staging before opening either.** [PR 275](https://github.com/WB-DevWorld/ContentDomains/pull/275) for plans, [PR 277](https://github.com/WB-DevWorld/ContentDomains/pull/277) for the six launch products. Both merged on 24 December.
*Finished when:* a person has looked at both and written the date.

## Next: make proof cheap

### R-04

**A test identity and five browser journeys.** Join, post, see it as a second person, buy, refund. Run them in CI against a local copy and on staging after each release, at 390 and 1440 px, with keyboard and accessibility checks.
*Finished when:* a deliberately broken checkout turns the run red. *Closes:* TD-10, TD-11, part of TD-07.
*Partly done on 26 December:* browser journeys run on every pull request at phone width (M-176). None buys in the shop. *28 December:* they also run in Safari's engine, and a signed-in check of staging is built (M-196, M-197). It waits for two test accounts that the owner makes (TD-11).

### R-05

**Make the memory small again.** After the release, and in one change while nothing else is open:

1. a status page of one screen: live version, staging version, open pull requests, next action, blockers;
2. one file per decision in a folder, with a generated index, so two people can add decisions without a conflict;
3. older status rows moved to a dated archive;
4. the required reading cut to AGENTS.md, that one screen and the decision index.

The checker `docs/handoff/check-memory.mjs` has to change with it, and it is an owner path.
*Finished when:* a new agent can start after reading less than about 30 KB. *Closes:* TD-17.

### R-06

**Turn on the rules that are only written down.** *Done on 26 December 2026* ([DELIVERY.md](../DELIVERY.md#switching-it-on)). The checks were rebuilt first, because
GitHub never started the old ones and the ruleset would have blocked every merge ([L-26](LESSONS_LEARNED.md#l-26)).
*Finished when:* a pull request without a second review cannot be merged, shown once with a test pull request. *Closes:* TD-12.

### R-07

**Tell a person when something stops.** Alerts for a failed release, a failed backup, no successful run in the expected time, a full disk, and the site not answering from outside. The owner's existing monitoring can carry them (M-128).
*Finished when:* a test failure reaches the owner. *Closes:* TD-13.
*Partly done:* the alerts are built and run on both sites (M-172). One of staging reached the owner on 31 December. matlao.com's still needs a test, and the people need to be named.

### R-08

**Test as the live app.** Persistence tests on PostgreSQL 17 with the runtime role, plus a test that every table with personal data is in deletion and download.
*Closes:* TD-42, TD-51.
*Partly done on 28 December:* a test lists every table that names an account (M-193, TD-51 is closed), and migrations are checked for long locks (M-194). TD-42 is open.

## Then: learn from people

### R-09

**Invite 10 to 20 people and watch five.** Give each one task (join, find a look, ask a provider, buy) and say nothing. Write down where they stop.
*Finished when:* the five most common stops are in the experience audit. *Closes:* most of TD-07.
*Partly done on 30 December 2026:* four people of the staff used staging without help, and what stopped them was repaired the next day (M-219 to M-227, M-231). People who don't work here have not been watched yet.

### R-10

**Publish a little real content before inviting.** A few sourced rankings and enough good posts in the pilot areas. Decide first how staff-made and AI-assisted content is marked.
*Closes:* TD-31.

### R-11

**One legal review of everything at once.** Returns of opened hair, the wallet, sellers' money, data plans, contact details. The owner chose on 23 December not to hold the launch for it (M-152), so this is advice for afterwards.
*Closes:* TD-33.

### R-12

**Prove an existing income feature before adding another.** Order by what members use in the pilot. The owner may choose differently; then record what it delays.
*Closes:* TD-04 one feature at a time.

## When it grows

| ID | Recommendation | Start when |
| --- | --- | --- |
| R-13 | Page and search the shop at the source | The catalogue nears 1,000 products (TD-25) |
| R-14 | Per-subject writer, shop and ranking settings | The owner names a second subject (TD-30) |
| R-15 | The same finished image on staging and production | After the pilot starts (TD-14) |
| R-16 | Repeat the capacity test on the real servers with a realistic amount of data. A first one ran on 29 December with an empty database | Before sign-up opens to everyone (TD-08) |
| R-17 | Split the largest files | Each time one is changed (TD-40) |
| R-18 | Settle how members outside Ghana pay | Before inviting them (M-129) |

## What not to do now

- Do not split the app into services.
- Do not take up major library versions before the launch.
- Do not add another payment route until the present ones have passed.
- Do not add more agents to solve a waiting line. Shorten the line.

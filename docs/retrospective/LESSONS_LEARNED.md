# Lessons learned

Each lesson comes from something that happened in Matlao. Part of the [retrospective](README.md). Ease-of-use lessons are in the [cross-app record](../quality/CROSS-APP-LEARNING.md) and are not repeated. Numbers from XL-009 up arrived there with [PR 276](https://github.com/WB-DevWorld/ContentDomains/pull/276) on 24 December.

- [Main lessons](#main-lessons), L-01 to L-75. In each, *What happened* is fact: the situation, the problem, its cause where it is known, and the outcome. *Do this* is our recommendation.
- [Lessons thread by thread](#lessons-thread-by-thread), one row for each of the project's 59 threads.

Numbers are never reused. New lessons are added at the end of the main list.

## Main lessons

### Proof and testing

### L-01

**"Merged" is five steps away from "it works for a member".**
- *What happened:* most of the shop was merged between 12 and 23 December, but no signed-in order had gone through the launch versions of Matlao, Medusa, Paystack and ERPNext together. Earlier versions had taken test orders ([history](PROJECT_HISTORY.md#test-orders-that-did-work)), which made it easy to believe the new ones worked too. The owner asked several times whether everything was complete, and the answer needed explaining each time.
- *Do this:* use one word for one fact: planned, built, merged, on staging, tested by a person, live. Keep one row per member journey (not per feature) with the last date somebody finished it.

### L-02

**Make a test person for automation on the first day.**
- *What happened:* agents may not type passwords, staging had an extra access wall until 18 December, and the agents' workspace could not reach staging until about 23 December. Signed-in checks waited for the owner again and again (EA-039, EA-047).
- *Do this:* ask the identity team for a staging-only test identity that can sign in without a typed password, cannot exist on production, and can be a buyer, a seller or staff. Note that staff-managed sample accounts may not sell (EA-027), so make a normal seller too.

### L-03

**Test with the rights the live app really has.**
- *What happened:* the sample-data loader wrote to a table the live role may not change. Tests passed, staging refused ([PR 118](https://github.com/WB-DevWorld/ContentDomains/pull/118)). A week later a new database function had no permission for that role, and every list of posts on staging failed ([PR 224](https://github.com/WB-DevWorld/ContentDomains/pull/224)).
- *Do this:* connect to a real PostgreSQL as the runtime role in every database test. Add grants in the same migration that adds the table or function. `scripts/database-acceptance.mjs` now checks part of this.

### L-08

**Load a copy with the amount of data you hope to have.**
- *What happened:* with 1 million posts and 100,000 members on a local copy, the feed managed 4 opens a second and search ran into its 15-second limit. Nothing had shown this before. After the fix the feed managed 72 (M-116, [PR 180](https://github.com/WB-DevWorld/ContentDomains/pull/180)).
- *Do this:* keep a seeding script and run it before any launch and after any change to feed, search or lists. Say clearly that the result is from a copy.
- *Again on 28 December 2026:* the first copy used 87 different words, so every search looked far worse than it would be. Use texts whose words are as common and as rare as real ones, and compare old and new code on the same copy, one after the other: two runs of the same code differed by up to 30% (M-198).

### L-11

**Tests that depend on the clock or on luck will stop everyone.**
- *What happened:* a test that failed about once in 100 runs blocked a staging release ([PR 177](https://github.com/WB-DevWorld/ContentDomains/pull/177)). Another compared fixed dates with the real clock and turned every pull request red on 15 December ([PR 188](https://github.com/WB-DevWorld/ContentDomains/pull/188)). The same kind of fault had stopped everyone two days earlier, from 18:05 on 13 December ([PR 112](https://github.com/WB-DevWorld/ContentDomains/pull/112)). `write-limits.test.ts` can still fail when a minute passes during the run.
- *Do this:* pass the time in as a value. When a test fails by chance, repair it that day; never skip it.

### L-12

**Use the real page, on the real kind of phone.**
- *What happened:* recordings made in the app failed ([PR 135](https://github.com/WB-DevWorld/ContentDomains/pull/135)), iPhone voice memos were refused ([PR 96](https://github.com/WB-DevWorld/ContentDomains/pull/96)) and the camera was blocked by our own setting ([PR 114](https://github.com/WB-DevWorld/ContentDomains/pull/114)). Every automated test had passed.
- *Do this:* keep small sample files from real phones in the test set, and try record, upload and play by hand before calling a media feature tested.

### Partners and money

### L-04

**Write money rules as worked examples and get a yes before you build.**
- *What happened:* the booking fee changed about four times in the afternoon after it was built: a maximum was removed, the base became the service price instead of the booking fee, percentages differed by service, and a list of what sellers owe was added ([PR 221](https://github.com/WB-DevWorld/ContentDomains/pull/221), [PR 227](https://github.com/WB-DevWorld/ContentDomains/pull/227)). Who pays for a refund on a split payment was discovered only after building.
- *Do this:* before the migration, show a small table: price, who pays what, when, what happens on cancellation by each side, and on refund. Use at least five real-looking amounts, including the smallest. Then ask for one yes. The same habit caught a promotion price where the price per view and the price per thousand did not match.

### L-05

**List the needs before comparing platforms.**
- *What happened:* returns, several currencies, company accounts and other sellers came out one by one in conversation, so three shop designs were recommended within about two hours (M-117). The chosen one moved to another repository four days later (M-122).
- *Do this:* first agree who sells, who is paid, who owns each product, how returns work, which currencies, and who runs the system. Only then compare.

### L-09

**A slow partner must never hold up your page.**
- *What happened:* the shop waited for every connected store. One needed 10 to 15 seconds, so about once a minute a visitor waited 15 to 18 seconds. Now the last list is shown at once, a new one is fetched behind it, and the shop shelf waits at most 4 seconds. Some product pages, and the original WooCommerce shop, can still take longer (M-117 addendum, [PR 272](https://github.com/WB-DevWorld/ContentDomains/pull/272)).
- *Do this:* for each partner decide the longest wait, what to show meanwhile, and which steps must have fresh facts. Price and stock are checked again before payment.

### L-13

**"Authorised", "completed" and "paid" are different words in every payment system.**
- *What happened:* a manual Mobile Money order is "authorised" in Medusa at once, before anyone has seen the money (M-151). A refund accepted by Paystack stayed "requested" for ever, because nothing listened for the final answer (XL-003). A payment that arrived after 24 hours was never noticed (EA-058). Matlao could not tell test money from real money ([PR 275](https://github.com/WB-DevWorld/ContentDomains/pull/275)).
- *Do this:* count an order as paid only when the full amount has been captured and read back from the provider. Keep looking for late payments. Carry a test-or-live mark with every payment and refuse a mismatch.

### L-14

**Never ask the buyer to prove a payment that your system can check.**
- *What happened:* a stray dot in a webhook address left a paid order "waiting for payment". An "I've paid, check now" button had been the way out. It was removed, and Matlao now asks the provider by itself ([PR 199](https://github.com/WB-DevWorld/ContentDomains/pull/199), [PR 200](https://github.com/WB-DevWorld/ContentDomains/pull/200)).
- *Do this:* treat the webhook as a hint and a scheduled check as the guarantee. After any change of address, place one test payment and close the browser before it returns.

### L-15

**Put the rule where the shared fact is kept.**
- *What happened:* Matlao stopped offering two old delivery options, but an order placed directly in Medusa still used them and was split between two companies. A first version of one checkout also dropped the tag saying who owns each product (M-124, [PR 212](https://github.com/WB-DevWorld/ContentDomains/pull/212)).
- *Do this:* the system that owns a fact also enforces its rule. For selling, "upstream can say no, Matlao can say no, only upstream can say yes" (M-130). Put an owner on every product and order line from the first day.

### Data and people

### L-16

**A new table with personal data is not finished until deletion and download know about it.**
- *What happened:* bookings, payouts, ads and invoices were added after deletion and download were written, and were missed ([PR 240](https://github.com/WB-DevWorld/ContentDomains/pull/240), XL-005). It nearly happened again with later tables.
- *Do this:* add a test that lists every table with an account column and fails when one is in neither the deletion nor the "kept, because" list.

### L-17

**Match people by the identity provider's own number, never by email, and plan for a change of provider address.**
- *What happened:* when staging moved to a new AccessLobby address, each person got a new, empty account. The administrator would have lost their role and been stopped by the invitation page ([plan](../ACCESSLOBBY-NEW-STAGING-SWITCH.md)).
- *Do this:* that behaviour is right for safety. Before such a change, prepare an invitation code and a recorded way to give the first administrator their role back.

### L-18

**One browser can hold two people.**
- *What happened:* after someone signed in with another account in a second tab, an open bag page kept the first person's address and phone (EA-071, found in review of [PR 251](https://github.com/WB-DevWorld/ContentDomains/pull/251)). It took four rounds of review to close every path.
- *Do this:* tie everything on screen to the current account, and clear it when the account changes. Test with two accounts and two tabs.

### Working together

### L-06

**Look at everything already supplied before you say it does not exist.**
- *What happened:* an agent said organisation types had never been designed; they were in the owner's files. A place list was built from an older document ([PR 126](https://github.com/WB-DevWorld/ContentDomains/pull/126)) although a fuller decision existed ([PR 134](https://github.com/WB-DevWorld/ContentDomains/pull/134)). A status answer on rankings missed planned work because only the code was checked.
- *Do this:* search the supplied files, the decision log, open branches and the code, and say which ones you searched.

### L-07

**Agree the merge order first, review the final commit, and ask for approval last.**
- *What happened:* approvals belong to one exact commit. [PR 131](https://github.com/WB-DevWorld/ContentDomains/pull/131) lost the race to merge four times. [PR 263](https://github.com/WB-DevWorld/ContentDomains/pull/263) and [PR 269](https://github.com/WB-DevWorld/ContentDomains/pull/269) needed a new approval because other work, even notes, merged first and the branch had to take it in.
- *Do this:* tell the others which files you change, test the merge with `git merge-tree --write-tree`, bring in `main`, finish the review, and only then ask the owner.

### L-10

**A status that is also a diary goes stale.**
- *What happened:* 109 rows say "In review" although only 6 pull requests were open. Agents repeated old notes as facts, for example that a merged camera feature was missing.
- *Do this:* replace the live status, do not extend it. Before you repeat a note, check the pull request. Close your own row after your merge.

### L-19

**Check the other team's own record before you say they are blocking you.**
- *What happened:* a team's production service was reported as not live when it had been live for three days, and a task was handed to a thread that could not do it.
- *Do this:* read the owning team's status page and date, then ask one exact question. Between teams, public status pages and "what we need from you" lists worked well on 23 December.

### L-20

**Check for yourself before asking the owner.**
- *What happened:* the owner was asked for a storage key already saved, a key change that was not needed, and a DNS record already set.
- *Do this:* test it, read the exact error, then ask only for what nobody else can do. Give one step at a time and say how you will know it worked.

### Running the system

### L-21

**Small shell habits stop releases.**
- *What happened:* in a script that stops on errors, `ls … | head -1` failed by chance once there were 188 backups. Releases stopped just after the backup, and the backup check stopped too ([PR 270](https://github.com/WB-DevWorld/ContentDomains/pull/270)). The disk was also 99% full.
- *Do this:* avoid cutting a pipe short in scripts with `pipefail`. Check free space before building. Delete old build files. Test scripts with hundreds of files, not three.

### L-22

**If nobody is told, nobody knows.**
- *What happened:* staging did not take [PR 253](https://github.com/WB-DevWorld/ContentDomains/pull/253), and the backup check had stopped, until somebody looked.
- *Do this:* send an alert when a release or backup fails, and also when no success has been seen for a set time. After your own merge, check that staging shows your commit.

### L-23

**Decide which files are public, and give those a lasting address.**
- *What happened:* every photo view made a new private link, so nothing could be cached and a daily provider limit blanked staging ([PR 189](https://github.com/WB-DevWorld/ContentDomains/pull/189), M-118).
- *Do this:* keep originals private. Give finished public pictures names that never change and let the network cache them. Stop serving them when a post stops being public. Watch provider limits.

### L-24

**A shared server and a public repository both need care that a private project does not.**
- *What happened:* signing out of an image store on a shared server removed a login other apps used. Handoff notes in this public repository contained operational details that Git history still keeps (M-141).
- *Do this:* change only your own files, containers and settings on a shared machine. Keep operations notes private, and scan documents as well as code before every push. Give people a file to type a secret into; never repeat it in a chat or a log.

### L-25

**Let teams tell each other directly, in public, instead of through the owner.**
- *What happened:* for days the owner copied messages by hand between the Matlao, AccessLobby, ERPNext and Medusa teams. On 23 December the owner pointed out that every team has a repository and could post its status there. The public status pages began that day.
- *Do this:* on the first day give each team one public page: what is live, what is next, what we need from whom. Send the owner only decisions.

### L-26

**A check that never starts is not a check.**
- *What happened:* the workflows that should enforce the owner's approval and the second review were merged on 21 December and have ended in `startup_failure` in every run we looked at. GitHub blocks their trigger in public repositories unless a setting allows it ([DELIVERY.md](../DELIVERY.md#switching-it-on)). The other checks were green, so it was easy to miss.
- *Do this:* after adding a check, open a pull request that must fail it, and see it fail. Look again after a change at the provider.
- *Once more, 1 January 2027:* another workflow with the same trigger was missed when these were repaired on 26 December. It should have merged small library updates, and every one of its runs since 22 December, about 480, ended before it began. Nobody noticed, because updates that don't arrive look like a quiet week. Its replacement is in [PR 404](https://github.com/WB-DevWorld/ContentDomains/pull/404). After such a fault list every workflow with the same trigger, and ask each automation now and then what it last did.

### L-27

**Do not let one computer be the only way in.**
- *What happened:* some staging work stopped whenever one person's computer was not available.
- *Do this:* let the servers fetch their own releases (as staging now does, M-038), and give automation its own limited access. Keep people for the steps only they may do.

### L-28

**Read the advice you already have before you ask for more.**
- *What happened:* the release review of 8 December already said to prove one real account and one real post first, to keep simulated evidence apart from real evidence, to use separate words for committed, built, deployed and accepted, and to test with a second person. The same lessons were learned again two weeks later (L-01, L-02).
- *Do this:* turn a review's advice into rows with an owner and a finish line, or write down why it is not followed. A review nobody tracks is lost.

### L-29

**The approved design is the target. What the system cannot do yet is work, not a reason to change it.**
- *What happened:* an early instruction said to match the prototype "as closely as the existing real API allows", and the owner refused it: build the missing parts. Before that, prototype v8 changed the brand colours without being asked and looked too much like one well-known app; v9 then felt like a directory. v10 brought the approved mark and colours back.
- *Do this:* list what was approved and may not change. After a redesign, show the differences yourself, including the ones nobody asked for.

### L-30

**The browser may ask twice.**
- *What happened:* the installed app's background worker sent each sign-in visit a second time. The one-time answer had been used, so people who had signed in correctly saw "This sign-in expired". The cause was a speed setting called navigation preload.
- *Do this:* keep sign-in, payment returns and other one-time addresses out of the background worker, and test them with the app installed.

### L-31

**Many merges in a row can stop every release.**
- *What happened:* on 13 December each merge cancelled the checks of the one before, so no version was ever fully checked and staging stood still for about 40 minutes while work went on ([PR 140](https://github.com/WB-DevWorld/ContentDomains/pull/140)). Each release also left the site without a web server for about 17 seconds; changing the order cut that to under 0.6.
- *Do this:* never cancel a run on the main branch. Release the newest version that passed. Measure the gap during a release.

### Added on 24 December

### L-32

**Make lists from the code, not from memory.**
- *What happened:* when every setting the app reads was listed by a script for the first time, 36 were missing from the settings template ([PR 289](https://github.com/WB-DevWorld/ContentDomains/pull/289)). The written list of API addresses had also fallen behind.
- *Do this:* let a script write the lists of addresses, pages, tables and settings, and let CI refuse a change that leaves them old. Keep people for the reasons, which no script knows.

### L-33

**Prefer "unknown" to a likely guess, above all about who may see something.**
- *What happened:* the first generated list marked several public addresses as "signed in only". The person who wrote it had checked samples. An independent reviewer found one kind of case, then four more in the next round ([PR 289](https://github.com/WB-DevWorld/ContentDomains/pull/289)).
- *Do this:* when a tool or a person works something out from patterns, say so on the page. After one wrong case, search for the whole kind, not only the case.

### L-34

**Old pages do not say that they are old.**
- *What happened:* on 24 December the production runbook still said that none of it had been run, six days after matlao.com opened. The operations page still called data download and account deletion unfinished, which had been built.
- *Do this:* change the page in the same pull request as the work. Put a dated line at the top of a page that is no longer kept, with a link to the one that replaced it.

### L-35

**A restored backup also undoes decisions.**
- *What happened:* a backup up to six hours old would have shown removed posts and deleted accounts again, and would have forgotten that a member cancelled a deletion. A practice restore can look perfect and still do this. It came up in a discussion about product data, not in a test. Now each removal is also written outside the database, and an older database gets the removals applied again (M-166, [PR 301](https://github.com/WB-DevWorld/ContentDomains/pull/301)).
- *Do this:* list everything that people may end, withdraw or delete. For each, ask what a restore does to it, and keep that record where the lost database cannot take it along. DonLoft and AccessLobby found the same on their own ([lessons from other teams](FROM_OTHER_TEAMS.md)).

### L-36

**Ask what two people can do at the same moment, not only what one person can do.**
- *What happened:* bookings passed all their tests, and two clients could pay for the same seller at the same time. Each booking was correct; nothing compared it with the others. An audit of the whole journey found it, before real money was switched on (M-167, [PR 307](https://github.com/WB-DevWorld/ContentDomains/pull/307)).
- *Do this:* for everything there is only one of (a time, the last item, a name), write a test with two people and one of it. Let the database refuse the second. Decide what happens to a payment that arrives late.

### L-37

**Write fifty real questions before you improve a search.**
- *What happened:* "braider osu" found nothing, because all words had to stand in one field and a place was not known as a place. After the first repair "braider spintex" was read as a search near Braidu, a town in Nigeria, and that was seen only on staging. A fixed list of fifty searches, written the way people speak, now measures every change. On staging 47 of 50 gave a useful result on 25 December (M-168, M-173, [PR 307](https://github.com/WB-DevWorld/ContentDomains/pull/307), [PR 310](https://github.com/WB-DevWorld/ContentDomains/pull/310), [PR 322](https://github.com/WB-DevWorld/ContentDomains/pull/322)).
- *Do this:* keep the list in the repository and run it on each change. Say who wrote it: ours was written by an agent, because there are no real searches yet. Include towns, prices, misspellings and a search that should find nothing.

### L-38

**Work that strips data must know what it may not strip.**
- *What happened:* making smaller sizes of a photo removed all hidden data, which protects a member's location. It also removed the mark that says "made with AI", so a saved copy no longer said so. Another team asked, and a test with the real tool showed it (M-162, [PR 299](https://github.com/WB-DevWorld/ContentDomains/pull/299)).
- *Do this:* when something is cleaned, resized or converted, write down what must go **and** what must stay, and test both on the finished file.

### L-39

**Passing requests on to another company's service passes on more than you see.**
- *What happened:* to count visits, pages asked our own address, which handed the request to the shared counter. That hand-over would have sent the visitor's cookies too. A review found it. The script now comes through a small route of our own that sends none of the visitor's headers (M-164, [PR 299](https://github.com/WB-DevWorld/ContentDomains/pull/299), [PR 306](https://github.com/WB-DevWorld/ContentDomains/pull/306), [PR 309](https://github.com/WB-DevWorld/ContentDomains/pull/309)).
- *Do this:* before forwarding a request, look at what arrives on the other side. Name what may pass; do not list what may not.

### L-40

**On a shared server, know what brings you back, and which "read-only" commands are not harmless.**
- *What happened:* on 24 December one command that only lists builds crashed Docker on the shared staging server. Docker returned in seconds. The apps of most teams stayed down, ours for about 24 minutes, because the setting `unless-stopped` does not start containers again after such a crash. No data loss is known. `restart: always` does bring them back (M-165, [PR 299](https://github.com/WB-DevWorld/ContentDomains/pull/299), [storage rules](../STORAGE.md)).
- *Do this:* on a throwaway machine, kill only Docker and see what returns. Keep one short list of commands that nobody runs on a shared server.

### L-41

**Before you build for a shared problem, ask who else is building it.**
- *What happened:* when the shared disk was running out of space, six teams each wrote a storage report on the same day. Five were not needed. Matlao withdrew its own, which was finished and tested, and nine teams agreed on one plan in writing (M-160, [the agreement](https://github.com/WB-DevWorld/AccessLobby/issues/367#issuecomment-8046621645)).
- *Do this:* open one shared issue first, name one owner for the tool, and give the others the review. Agreement between AI sessions is not the owner's yes.

### L-42

**When each merge is also a release, join finished work into one tested package.**
- *What happened:* every merge to `main` releases staging, and pull requests that all add to the same two notes files conflict one after another. Seven pull requests and one new change went in together as [PR 299](https://github.com/WB-DevWorld/ContentDomains/pull/299), and three pull requests as [PR 322](https://github.com/WB-DevWorld/ContentDomains/pull/322): one check, one review of the joining, one release.
- *Do this:* let one person or thread join them. Say in the package which commit each part came from, what was joined by hand, and review that part again. The better cure is a separate file for each entry, as AccessLobby does.

### L-43

**Put the time limits of one journey side by side, also those of other systems.**
- *What happened:* a started sign-in was kept here for 10 minutes. The confirmation email that a new member gets from AccessLobby works for 30. Whoever opened it after 11 minutes had made an account and then read "This sign-in expired". Each number looked fine alone. AccessLobby and DonLoft found it first, and reading their lessons showed it here. It is 45 minutes now, with a test that comes back after 31 and after 46 (M-188).
- *Do this:* walk each journey with a clock and write every limit on one list. Put the two that depend on each other in one test.

### L-44

**Read a typed number the way people write it, or ask.**
- *What happened:* the price field for services removed every comma, so "12,50" became GHS 1,250. The wallet's field already refused that. The rule existed and was not used everywhere. A lesson of the ERPNext team made us try it. All three fields use the one reader now (M-188).
- *Do this:* use one reader for every typed amount. Try "12,50", "1,250", "1.250,00" and an empty box in each field.

### L-45

**A partner has three states: it answers, it fails, or it stays silent.**
- *What happened:* one connected shop stopped answering. The first repair handled a failure and showed the last list. A store that stays silent never fails, so every 20 seconds pages waited four seconds again. It took a second repair on the same day (M-117 addenda, [PR 336](https://github.com/WB-DevWorld/ContentDomains/pull/336)).
- *Do this:* test each partner with a stand-in that accepts the call and never answers. A refused connection fails at once and hides this fault. Wait for the slow one behind the page, not in front of the person.

### L-46

**Run the partner's real program on your own machine and go through the bad cases.**
- *What happened:* before the first real sale, the shop was run against the production version of Medusa with a pretend Paystack. Sixteen cases were tried and fifteen were right. In the sixteenth the last piece was sold while somebody was paying: the member kept a working Pay button for a day and staff saw nothing. The same work showed that a card that is declined and then accepted can end without an order ([Medusa issue 98](https://github.com/WB-DevWorld/CETECH_Medusa/issues/98), repaired there on 26 December; M-187, [PR 337](https://github.com/WB-DevWorld/ContentDomains/pull/337)).
- *Do this:* write the list of bad cases first: page closed, message missing or sent twice, too little paid, sold out, declined and then paid. A stand-in of your own only knows what you already thought of.

### L-47

**Prove a new guard twice: it stops the bad change and lets the good one through.**
- *What happened:* the merge check was tested with made-up data and was right. On GitHub it answered "pending" to a complete review, because the workflow's own key is not told who belongs to the organisation. Switched on that day, it would have blocked everybody. It was repaired, seen green on a real pull request, and only then switched on; a trial with a failing test was then reported as blocked (M-172 addenda, [PR 342](https://github.com/WB-DevWorld/ContentDomains/pull/342)). The check from outside had a similar surprise: planned every 30 minutes, GitHub ran it once in 12 hours (TD-80).
- *Do this:* watch the guard answer on real cases before it is required. For anything on a schedule, count how often it really ran.

### L-48

**A confirmation belongs to the question that was asked.**
- *What happened:* deleting a file asked for the password, and after signing in the deletion finished by itself. Two reviews showed that a sign-in made for something else could then finish an old deletion, which cannot be undone. Now the person comes back to the question and presses Delete again (M-186, [PR 340](https://github.com/WB-DevWorld/ContentDomains/pull/340)).
- *Do this:* never let a sign-in, a refresh or the Back button carry out something that cannot be undone. Bring the question back instead.

### L-49

**Look at which picture a phone really loads.**
- *What happened:* small photos had been made for phones, and phones loaded the large ones, about eight times the data. The page named a width that came out one pixel above the small size. Only measuring staging with its real photos showed it (M-180, [PR 334](https://github.com/WB-DevWorld/ContentDomains/pull/334)).
- *Do this:* open the page as a phone with a sharp screen and read the names of the files it fetched. Test the rule with two, three and four screen dots per pixel.

### L-50

**When a server is shared, a merge is a turn on it.**
- *What happened:* each merge to `main` builds on the server that nine teams share. On 26 December one thread merged its own finished change while another team had the turn. Nothing broke. It used the last build of the evening, and the release that was waiting had to be joined, reviewed and approved again ([PR 340](https://github.com/WB-DevWorld/ContentDomains/pull/340), [shared rules](https://github.com/WB-DevWorld/AccessLobby/issues/367)).
- *Do this:* let one thread give the word for every merge, and say so in each thread's first instructions. A rule that only the release thread knows is not a rule.

### L-51

**Test the second visit, with the app's own worker running.**
- *What happened:* an old post link opens at its readable address. From the second visit on it did not, because the app's background worker passes the page on and the browser then marks the request differently. The page itself still opened. Every browser test starts as a first visit, and our journeys even switch the worker off. A lesson of AccessLobby made us try it (M-175 addendum).
- *Do this:* open the page, wait until the worker is in charge, and open it again. If the server reads `Sec-Fetch-…` headers, print them for both visits.

### L-52

**A practice copy must have the same settings as the server, or it leaves something out without a word.**
- *What happened:* the browser journeys ran the real web app without the API's address, which the server's Compose file gives it. The app then simply left the content out of the page and loaded it later, as it should when the API is away. So for two days no journey saw the pages that the server makes, and all were green. A new test that failed on its first step showed it.
- *Do this:* compare the settings of the test set-up with the Compose file, name by name. Where the app has a quiet way out, let one test prove that the main way was taken.

### L-53

**Read the other teams' files with git, not through GitHub's API.**
- *What happened:* on 27 December GitHub refused our API requests for at least 15 minutes: the limit counts for the account, and the sessions of all projects share it. Its own page still showed requests left. `git fetch` kept working, so the lesson files could be read. Why the limit was reached is not known.
- *Do this:* use `git fetch` for reading files and history, keep the API for issues and pull requests, and never ask it in a loop.

### L-54

**Between asking and approving, the world moves. Check again at the moment of the change.**
- *What happened:* a staff request to change a member's plan could wait for days. The member paid for another plan meanwhile, and approving the old request replaced it. The same shape was found twice more: two colleagues answering one message, and a form sent again after a lost answer (M-196).
- *Do this:* store with a request what it was asked about, compare it under the lock when it is carried out, and refuse with a sentence that says what changed. Give every form its own id, so that sending twice is one message.

### L-55

**The browser's number field hides what people type.**
- *What happened:* staff and sellers type "12,50". A `type="number"` field shows it, yet hands the page nothing or 1250, depending on the browser. So a price or a limit was saved that nobody typed. An earlier repair covered only the two price fields where it was first seen; the same fault stood on 17 more files (M-188, M-196).
- *Do this:* use a text box with the number keyboard and check the text yourself. When a fault comes from a kind of field, search for that kind everywhere in the same change.

### L-56

**Take the database away while somebody is saving, and see whether the program is still there.**
- *Where it comes from:* DonLoft's lesson 57, taken over on 28 December 2026 (M-172 addenda).
- *What happened:* our program listened for lost connections on the pool only. While a transaction has a connection, `pg` takes its own listener off it, and Node ends a program when nobody hears an error. So a database restart, or a transaction left idle for 60 seconds, ended the whole API or worker. Docker started it again, but the other requests of that moment were lost. We saw it on PostgreSQL 16, between two steps and during one. After the repair the program went on answering.
- *What remains:* when the connection is lost at the very moment of saving, nobody can say whether it was saved. A repeat number on the request answers that, where there is one.
- *Do this:* with node-postgres, listen for `error` on the pool **and** on every connection you check out, and throw a broken one away. Then end one connection by hand (`pg_terminate_backend`) in the middle of a transaction, on a practice database.

### L-57

**Make a restore fail with invented people, and search every log for one of them.**
- *Where it comes from:* AccessLobby's warning of 27 December 2026, DonLoft's lesson 58 and the Delivery Engine's 99, taken over the next day (M-172 addenda).
- *What happened:* PostgreSQL repeats a refused row, and our two restore scripts passed that on, although one of them promised to print counts only. In four trials with invented people (a double row and a wrong type, each as an ordinary backup and as inserts), a person came on the screen in three, and into the database server's own log in three. A failed migration printed the row as well. For errors about a value that does not fit (class 22), leaving out the details is not enough: the message itself quotes the value.
- *The repair:* the restore lets through only the start of the first error line, and runs with `PGOPTIONS='-c log_min_messages=fatal'`. Our first two filters trusted later lines too. Reviewers fooled both with a line break inside a row.
- *Do this:* let the kind of failure and the table through, never what comes after. A row can hold a line break and imitate a later line, so trust only the start of the first error line. In a Node program look at three places of a database error: `detail`, `where` and the message itself.

### L-58

**A choice box is as wide as its longest option.**
- *What happened:* on phones the delivery step was wider than the screen, and the pay button was cut off, because one option had a long name. Reported by the thread that prepares the release: it was found in Safari's engine, and no Chromium test had shown it. Repaired in release 8.
- *Do this:* give every `select` a largest width of its box, try it with the longest real option, and look at the page in a second browser engine.

### L-59

**Look at your pages with scripts switched off, the way they arrive from the network in front of them.**
- *What happened:* Cloudflare hides email addresses from collectors. It rewrites each one in the page and sends a script that puts it back. The CETECH shop found links there that led nowhere. On 29 December 2026 we looked at matlao.com: with scripts our addresses are right, but without them Help and the privacy notice say "[email protected]". Whoever reads only the page as it arrives, such as a program that checks our policies, finds no email address (TD-85).
- *Do this:* after a release fetch your public pages without a browser and search them for `/cdn-cgi/l/email-protection`. No test on your own computer can show it.

### L-60

**Before you move to new servers, list what the old one did without being asked.**
- *What happened:* matlao.com moved to its own servers on 29 December 2026 in about three minutes without saving, and every table was equal afterwards. Three quiet things needed care. The old server sent http visitors on to https; the new one keeps that door closed, so for a few minutes old http links ended in an error. The bucket's rule that removes old backups covers one folder, and the first backups went to another, where they would have stayed for ever; AccessLobby's team saw it. And two copies of the site with the same keys mean two workers, so the new worker stayed off until the old one had stopped ([PR 374](https://github.com/WB-DevWorld/ContentDomains/pull/374), M-217).
- *Do this:* write down the redirects, timed jobs, removal rules and background workers of the old server, and say for each who does it on the new one. Rehearse on a copy of the data with the app switched off, or it sends messages to real people.

### L-61

**Asking and confirming must be two buttons, and a held key must not press both.**
- *What happened:* the button "Cancel booking" turned into its own confirmation. Somebody who held Enter a moment too long asked and answered in one go, and a client would have lost the fee. A helper that gives keyboard users their place back had the same trap: each time it tried to recognise a safe button by what the page showed, the next Enter did something that nobody chose. Four reviews of the helper found that. The held Enter was found when two finished changes were joined (M-213, M-200). Both were repaired before the release.
- *Do this:* make the confirming button a new one, and put the focus on the question. Give the focus back only to buttons that are marked as safe to press twice. Test by holding Enter.

### L-62

**When two servers keep a connection open, the one that answers must be the last to close it.**
- *What happened:* a request ended in an error 500, "read ECONNRESET". The web server keeps idle connections to the API without a limit, and the API closed them after about 6 seconds. When the API was busy at that moment, it closed a connection on which a request already waited. A first repair of 30 seconds only moved the moment. That this was also the cause in the failed test is likely, not proved (M-199). We told the other teams, and AccessLobby found the same between the proxy in front and the web server. We had repaired one of our two doors and never looked at the other: Traefik keeps connections for 90 seconds, Next.js closed them after 6. Of 2,400 forms sent on purpose at that moment, 217 got no answer; with 95 seconds, none was lost (M-199 addendum).
- *Do this:* walk the whole way from the visitor to the database and compare both sides at every door. For Next.js behind Traefik or Dokploy set `KEEP_ALIVE_TIMEOUT=95000`, and then stop the server while a request is running: without more it waits those 95 seconds and is cut off (ours: `ops/web-connections.mjs`). Let the answering side keep idle connections longer than the asking side does, and close them at once when it is told to stop. Don't repeat failed requests by themselves; something could be done twice.
- *Added on 2 January 2027:* there is a third kind of connection, one that was opened and never asked for anything. Browsers open some ahead of time. [AccessLobby](https://github.com/WB-DevWorld/AccessLobby/blob/main/docs/handoff/LESSONS_LEARNED.md) found that Node waits for those too. Tried here the same day on a local build of our web server, with our own stop file: with such a connection open it was still running after 20 seconds, without one it stopped in 8 milliseconds (TD-86). Try a stop with all three: idle, busy, and never used.

### L-63

**On a slow phone the order of things counts more than their size.**
- *What happened:* a page needed 2.8 seconds to show its photo. The photo was small; it shared the connection with 18 style sheets, 230 KB of scripts and a dozen photos below the screen, all asked for at once. Sending the same things one after the other brought it to 1.7 seconds without removing any (M-229). The score of a simulated slow phone hardly moved, and over HTTP/1 on localhost the difference could not be seen.
- *Do this:* before making files smaller, draw what is asked for when, with real throttling behind HTTP/2. Then decide what must come first, and check that buttons do not answer later than before: our first try made the photo quicker and the buttons almost two seconds slower. A page that is seen sooner is also pressed sooner: decide what happens to presses before the scripts run. We lost all but the last, and a browser test that failed on a slower machine showed it.

### L-64

**Let people who have never seen the product use it without help, before you call it ready.**
- *What happened:* on 30 December 2026 four people used staging without a guide. They finished the main tasks, and still wrote down 44 separate points. All our checks had passed. Our tests know the right button; nobody had asked what a person sees who presses at the wrong moment, waits, or doesn't know the rule. A link to a part of a page jumped before that part was there. A grey button didn't say what was missing. An estimate shrank just before payment. Several people asked for things that already existed. 40 repairs reached staging the next day ([PR 378](https://github.com/WB-DevWorld/ContentDomains/pull/378), M-219 to M-227). AccessLobby and the CETECH shop then went through their own pages with our list, and found several of the same faults.
- *Do this:* four people, a phone or a laptop, no instructions. Ask what they did, what they expected and what they saw. Keep the problem apart from the solution they suggest, and check each point yourself. In tests, press a control and look at the result; that a button is there proves nothing.

### L-65

**A new standard value does not reach a server that has saved the old one.**
- *What happened:* the booking fee above GHS 1,000 went from 5% to 7%. The number stands in the code, but saving the staff page stores every number of that page, also those that nobody changed. A server with saved settings would have gone on charging 5% while the code, the tests and the documents said 7%. Migration 0179 changes a saved 5% to 7% and leaves any other number alone, because a person chose it (M-228, [PR 385](https://github.com/WB-DevWorld/ContentDomains/pull/385)).
- *Do this:* before you change a standard value that people can also set, ask what is already saved. Change only the old standard, write down how to go back, and decide what happens to what was agreed at the old number. Afterwards read the value on the server, not in the code.

### L-66

**After an import, look for one thing under several names.**
- *What happened:* our own list of places held a neighbourhood in one spelling, and the weekly import added it twice more in two others. Its posts and services were spread over three places, and a search in one spelling missed the rest. Joining them once is not enough: the next import would have brought them back (M-223, migration 0172).
- *Do this:* after each import list names that are nearly the same and close together. Join only what is certain, and give the rest to a person who knows the place. Keep the other spellings as search words, note each thing that was moved, and make the import follow the joined entry.
- *Later the same day:* eighteen more places stood under a town that was only the import's own name for another, and our "Dome" had got the map position of a second Dome, 16 km away. The names looked right; an independent review found it by comparing positions (M-223 third part, [PR 392](https://github.com/WB-DevWorld/ContentDomains/pull/392)). Compare the distance to the town as well, and let somebody who lives there read the list.

### L-67

**"Not paid yet" is something only the payment company can say.**
- *What happened:* an unpaid order could not be cancelled, and its goods left the bag for a day. The simple repair would have been to close the order when Matlao's own record says unpaid. But a payment can be made a moment earlier and reach us later. So the payment company is asked first: plainly unpaid closes the order, paid lets it go on, and doubt or silence changes nothing. Closing and giving the goods back is one step in the database, so pressing twice gives them back once. Money that still arrives later goes to staff (M-224).
- *Do this:* give each waiting payment a way out, and ask the company that holds the money before you take it. Test four answers: unpaid, paid, in doubt, none. No real payment has gone through ours yet.

### L-68

**After speeding up a product, measure each kind of page on the running site.**
- *What happened:* on a local copy nearly every kind of page we tried came within 2.5 seconds on a slow phone; the bag as a first page needed 3.8, and a member's post up to 2.9. On staging most did: home went from 2.9 to 1.8 seconds, the shop's first page from 8.1 to 1.8. The profile had become slower, 3.4 instead of 3.1. Its small round picture was the whole photo, 276 KB for 112 pixels, and its first photos were not marked as the first. The local copy had no profile picture, so it could not show this ([PR 395](https://github.com/WB-DevWorld/ContentDomains/pull/395), on staging since 1 January and not measured there again yet). The CETECH shop found the reverse the same week: its page without a photo was the slow one.
- *Do this:* list the kinds of pages, measure each with real content and once with the picture missing, before and after, and write both numbers down. Look at the size of each picture beside the size of its frame.

### L-69

**An alert for something that works as meant teaches people to ignore alerts.**
- *What happened:* since 31 December a voice note without sound is refused, with a clear sentence for the member. The same evening the refusal reached the owner as an alert that looked like a broken server. Now a file refused for its own fault alerts nobody, and three of a kind within an hour send one alert, because then something of ours may be refusing good files (M-172 addendum, [PR 391](https://github.com/WB-DevWorld/ContentDomains/pull/391)).
- *Do this:* ask of each alert who must do what. If the answer is "nothing", write it to the log instead. But don't drop it: many harmless refusals at once are a sign of a fault of your own. Say in the record what such a rule can hide.

### L-70

**Keep what the AI made, what the person made of it, and which of the two was used, apart.**
- *What happened:* AI mishears names. Creators can now correct the words of their voice note, also after posting. One field would have been enough to show the right text, and would have lost the rest: what the AI heard, who changed it, and from which version an article was written. So the AI's text is kept once and never changed, each correction is a version of its own, and each article names the versions it was written from (M-233, [PR 396](https://github.com/WB-DevWorld/ContentDomains/pull/396)). The article's AI reads both, and may not take names, prices or contact details from its own text alone: the person may have removed them on purpose.
- *Do this:* never let a person's correction and a machine's text share a field. Decide which one counts, say what a later correction does to things already made from the earlier text, and never replace those without asking. Delete all versions together when the person deletes the thing itself.

### L-71

**A test that fails once in a hundred times has a reason, and it is often in its own made-up data.**
- *What happened:* two tests failed now and then within two days. One forbids the start of a phone number, "024", in a list; a time in that list ended in ".024Z". The other looked for a deleted service whose name ends in six random letters; the search probably took them for a misspelling of a neighbour's. That second reason is worked out from the code, not seen. Running them again would have been green both times.
- *Do this:* don't press "run again" before you have read which value failed. Take times and numbers out before you search a text for a short word, and give made-up names that can't look like each other. Then count how often the fault could come, and see whether it fits.

### L-72

**"Not in this list" finds nothing when the list holds one empty value.**
- *What happened:* Roll back takes new places away again, except the ones somebody uses. The list of places in use also read drafts, and a draft where nobody has chosen a place yet has an empty one. In SQL, `NOT IN` is then never true. Roll back would have kept every place and still said it had worked. Tests passed, because no test had such a draft. An independent check of the joined build found it before any release (M-239).
- *Do this:* leave empty values out inside the list, or use `NOT EXISTS`. Put one unfinished record into the test data. After a way back, count what really changed.

### L-73

**A value that was only guessed must not refuse anybody.**
- *What happened:* sign-in fills an empty country once, from the network, and never corrects it. That did little harm while the country only chose things such as the currency and which place a search means. Then sales were opened country by country (M-235), and the same value decided who may pay. Somebody in Ghana who first signed in on a journey or through a VPN would have been refused every later payment until they changed it in Account. It was found and repaired on 2 January, before any country was closed on matlao.com (M-235 addendum).
- *Do this:* store beside a value how it came to be there: chosen, set by staff, or guessed. Before you give an old value a new job, ask who wrote it and whether it is good enough for that. Let a guess give way to better knowledge, and let a refusal name the value and say where to change it.

### L-74

**When you move or copy a person's data, give every column an answer and let a test find the new ones.**
- *What happened:* a business can hand its profile to its organisation, and the person gets a new account (M-241 addendum). Everything that names an account had to go one way or the other. Instead of listing what moves, `profile-to-organization.ts` lists each such column as "with the page", "with the person" or "in between". The test reads the columns from the database itself and fails when one is in no list.
- *Do this:* don't keep only a list of what you treat; what was forgotten is not on it. Take the full list from the database, sort all of it, and fail on the rest. It fits deleting, exporting and joining accounts too.

### L-75

**Count what may go from the version that runs, not from the newest.**
- *What happened:* "keep the newest three versions and remove the rest" sounds safe. After a release that was taken back, the newest of the three is the one nobody wants, and a version to go back to is offered for removal in its place. We had written this down on 25 December ([storage](../STORAGE.md)), and the list of M-242 was built that way. It removes nothing by itself. It counts from the running version, and when none runs it offers nothing.
- *Do this:* begin a clean-up rule with what is in use, and keep what stands before it. Try it once in the state after a way back. When the program can't tell what is in use, it removes nothing.

## Lessons thread by thread

What each thread set out to do, the main difficulty, and the advice that follows. How fully each was read is in the [coverage table](README.md#threads). The last column names the main lesson it supports.

### Building and reviewing the product

| Thread | Task | Difficulty | Practical advice | See |
| --- | --- | --- | --- | --- |
| Review and fix Matlao web app | Take over the prototype, review it, finish the connected app | First review contained 11 errors; two versions of each screen doubled the work | Mark each finding "confirmed" or "possible" with a file and line. Remove the second version first | L-06 |
| Audit v10 against staging and set design standards | Compare the prototype with staging | Features thought "off on purpose" were left out, so the result looked too good. Later parts were merged before anyone tried them on staging | List every feature from the source first, and let the owner decide what to leave out | L-06, L-29 |
| Audit Matlao staging against v10 | Click through every page | About 26 faults that tests had not shown | Do a full click-through after the first ten merges, not after a hundred | L-01 |
| Fix last staging audit leftovers | Close the remaining faults | A note called a merged feature missing; a late-loading style undid a fix | Check the current code before fixing. Give styles a clear order | L-10 |
| Review Matlao before first users | Judge readiness | Verdict: not ready for open sign-ups; a pilot of 10 to 20 people | Agree the pilot's size and entry rules before building for everyone | L-01 |
| Get Matlao ready for real users | Finish sign-in, staging and first use | Small faults appeared only in a full journey as staff and member | Walk one whole journey in each role before polishing pages | L-02 |
| Match post page and popups to v10 | Match one important page, remove popups | "Matches" was judged by memory at first | Put both versions side by side at four widths and list the differences | L-12 |
| Redesign Community pages and Studio | Better pages and posting steps | iPhone voice memos were refused | Test uploads with files from real phones | L-12 |
| Redesign the Rankings page | Show the ranked list at once, with pictures | Only 2 of 10 places had a photo with real sample data | Design for missing pictures; label a similar one honestly | L-12 |
| Make Admin and Rankings tabs scale | Arrows for long tab rows, then many countries | The owner asked about 120 countries; a hidden limit of 200 lists would have dropped some | Ask "what if there are 100 times more?" before building a list | L-08 |
| Improve Matlao admin and set its principles | Order 21 staff tabs | Another change to the same tab row was waiting; a one-word "yes" could mean three things | Group by job. When an answer is unclear, ask once with clear choices | L-07 |
| Improve member names, handles and staff controls | Let people change names; give staff safe controls | A page suggested that name changes carried over when they did not; three clashes with `main` | Store where a value came from, so a refresh never overwrites a person's own choice | L-15 |
| Finish locations in Studio posting | Let people post from any area | Built from an older document; the import then copied 50 places | Read all sources first. After an import, look for duplicates | L-06 |
| Complete every unfinished Matlao feature | Work through 95 features | One change merged before its last checks; one release silently did not happen | Wait for every check. Confirm the commit on staging after each merge | L-22 |
| Turn on every switched-off Matlao feature | Switch staging features on | Some were off because an outside account or decision was missing | Record for each switch who can turn it on and what it needs | L-20 |

### Design, quality and ease

| Thread | Task | Difficulty | Practical advice | See |
| --- | --- | --- | --- | --- |
| Make Matlao's quality standard permanent | One standard for every change | The first check only counted ticked boxes; three people pages were nearly the same | Check stable question numbers, and have a person or second agent judge the answers | XL-001 |
| Review Chameleon UI-UX files and plan | Read the owner's design standard and use it | A claim of full coverage missed four requirements | Compare by number, one by one, before saying "all" | L-06 |
| Improve Matlao shop design and customer journey | Clear shelf, product, bag and orders | Review found five blocking faults and a privacy fault between two accounts | Plan review time for money and personal data. Test two accounts in two tabs | L-18 |
| Make the Promote page simple to use | Turn a long form into three steps | Cutting words was not enough; several jobs shared one page | Give each job its own page (XL-009 to XL-012) | XL-009 |
| Check every sign-in and join link | Make each way in clear | The approval was lost twice because other work merged first and had to be taken in | Agree the order first. Keep the person's place through sign-in | L-07 |
| Maximise Matlao app installs on every device | Offer installing on each phone type | The staging access wall blocked the install files; the card covered buttons | Test install outside any access wall. Never cover the work | XL-015 |

### Shop, payments and income

| Thread | Task | Difficulty | Practical advice | See |
| --- | --- | --- | --- | --- |
| Build plans and WooCommerce billing | Plans, prices and payments | A late Mobile Money renewal got stuck | List every date a payment can arrive: early, on time, late, twice | L-13 |
| Build Matlao's shop, ads and revenue features | Shop, promotion, wallet and reports | Refund and permission rules changed several times | Agree examples before building | L-04 |
| Build CETECH's Medusa shop for Matlao | A proper shop backend | Three designs in one evening; stock was one minute behind | List the needs first. Check stock again when the order is placed | L-05 |
| Hand off Matlao Medusa shop to CETECH_Medusa | Move the shop backend to its own team | Matlao still depended on it | Move Git history, write down every call used, keep server details out of the public repository | L-24 |
| Write ERPNext, PIM and commerce handover | Give another team a complete start | Two agents worked in the same repository, and notes disagreed about what was installed | Say who owns what. Mark claims "read in code" or "told" | L-19 |
| Audit the ERPNext, PIM and commerce ecosystem | Read-only check of all systems | No enforced product owner, no returns, no single price engine | Fix ownership first; everything else depends on it | L-15 |
| Move Matlao shop to one checkout | One payment for a mixed bag | The first version narrowed too far and lost owner tags; direct orders avoided the rule | Repeat the rule back in one sentence before building. Enforce it in the shared system | L-15 |
| Fix Matlao shop order and delivery gaps | Follow an order after payment | No phone number, no refund step, late payments ignored | Trace one order to delivery and to refund before calling checkout done | L-13 |
| Add new delivery options and manual MoMo | Real delivery choices and payment by hand | "Authorised" looked like "paid"; one slow store held up the shop | Only captured money is paid. Limit every wait | L-09 |
| Take Matlao plan payments through Medusa | Third payment route for plans | Tested only with a pretend provider; test and real money looked the same | Keep the old route until the new one has passed. Carry a test-or-live mark | L-13 |
| Create Matlao's trust and returns policies | Returns, delivery and protection rules | Legal research changed the first advice on opened hair | Read the law before writing the promise, and say when no lawyer has reviewed it | L-04 |
| Build bookings with deposits and fees | Appointments with a fee | Fee rules changed about four times after building | Worked examples and one yes first | L-04 |
| Build Matlao Ads sponsorships and native ads | Sponsored places and honest reach figures | A missing database permission broke all post lists on staging | Test as the live role. After each release open the feed signed out | L-03 |
| Rank Matlao's ways to make money | Compare ways to earn | Time was guessed in months before the code was read; one price did not add up | Read the code before estimating. Do the sum out loud | L-04 |
| Launch Data and Intelligence plans | Sell research and data | The page sells reports that do not exist yet | Keep checkout closed until the first report is ready | L-01 |
| Ready Matlao for global users and payments | Countries and currencies | The local payment account cannot charge in dollars | Show other currencies as a guide and say what will be charged | L-13 |
| Learn from leading commerce and social platforms | What to copy and avoid | A wallet that pays out, or holding sellers' money, may need a licence | Ask the legal question before the feature. Let a licensed provider hold the money | L-05 |
| Choose email providers for the ecosystem | One plan for all apps | New accounts have low daily limits | Check limits against the first campaign. Keep the sender behind one interface | L-09 |

### Running, speed and data

| Thread | Task | Difficulty | Practical advice | See |
| --- | --- | --- | --- | --- |
| Plan Matlao's next work and cleanup | Clean up and open matlao.com | A stray dot in a webhook address, a key asked for twice, a shared login removed | Check yourself first. Touch only your own things on a shared server | L-20 |
| Get Matlao ready for 26 December | Bring five teams to one launch | Fixed clock times kept slipping | Agree an order of steps, each with a pass condition. Keep a public status page | L-19 |
| Review Matlao fully before taking over | Full independent review | About 200 pull requests in two weeks, no browser tests, rules nobody enforced | Turn on the checks and protections before scaling up the number of agents | L-01 |
| Speed up pages with many API calls | Fewer requests | Pages loaded data before and again after sign-in was known. A wrong rule was saved in shared notes | Count on staging before and after. Let the author check the lesson | L-08 |
| Check Matlao can handle 20,000 daily users | Find the limits | Faults appeared only with a million posts | Seed first, then measure, then fix the slowest thing | L-08 |
| Design Matlao's media storage and delivery | Affordable, fast photos | A shared storage project was still empty | Build behind an interface now; do not wait | L-23 |
| Fix missing images on Matlao staging | Bring photos back | A daily limit, not a code fault; the fix waited two days to merge | Read the provider's exact error. Use standing permission when it covers the case | L-23 |
| Assess a server for Matlao production | Size a server | The choice changed five days later; two old points were reported as open | Date every assessment and close it when the decision changes | L-10 |
| Move Matlao staging to new AccessLobby | Change sign-in address | Everyone would get a new account, and staff would lose access | Prepare the first administrator's way back before the change | L-17 |
| Accept AccessLobby's new token format | Check one changed field | It already worked, but nothing proved it | Pin both forms in a test before the other side changes ([PR 174](https://github.com/WB-DevWorld/ContentDomains/pull/174)) | L-19 |
| Seed staging with test accounts and posts | Sample data for each feature | Live role refused it; sample accounts cannot sell | Test as the live role. Include one normal buyer and one normal seller | L-03 |
| Design Matlao's data, analytics and ads stack | Choose data tools | An error tracker was built, then removed, because one already ran | Ask what already runs. Record decisions in your own database first | L-05 |
| Set up analytics and hide token on staging | Two server settings | The thread could not reach what it needed, and it stalled | Keep access instructions in one private, current place | L-24 |

### Members, growth and content

| Thread | Task | Difficulty | Practical advice | See |
| --- | --- | --- | --- | --- |
| Make invites prominent and build referrals | Invitations and their source | Lost the merge race four times; no email could be sent yet | Hold other merges for a large change. Check the whole path, including the email | L-07 |
| Gather Matlao marketing and adoption plans | Plan the first members | Open choices: how many staff-made posts, how AI use is shown to search engines | Settle these before seeding content, not after | L-20 |
| Add light surveys across Matlao | Short questions in the app | Two places belonged to pages that did not exist yet | Build the question with the page it belongs to | L-01 |
| Design how Matlao adds content domains | Open more subjects than hair | Writer, shop and rankings assume hair | Search for the first subject's name in code and prompts before promising a second | L-15 |
| Complete and perfect Matlao Rankings | Report what is missing | The page is complete, the content is not | Count published real lists, not finished screens | L-01 |
| Add hair brand rankings per country | Rank brands with sources | A pasted AI list counted one brand twice and measured nothing | Treat pasted AI research as leads. Verify each item and say what was measured | L-06 |

### Knowledge

| Thread | Task | Difficulty | Practical advice | See |
| --- | --- | --- | --- | --- |
| Preserve Matlao's lessons for every team | This retrospective | 59 threads and 650 KB of notes are slow to read | Write lessons every few days while they are fresh | L-10 |

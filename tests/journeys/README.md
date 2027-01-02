# Browser journeys

Journeys that use Matlao the way people do, in a real browser at phone width ([M-176](../../docs/handoff/DECISIONS_LOG.md)). They run on every pull request as the check `journeys`. If one fails, the change is not published and does not reach staging.

| Journey | What must work |
| --- | --- |
| [find](find.spec.ts) | A guest searches for a style and a place, sees the service and the look, and opens the maker's profile. A post also stays when an extra part of its page does not load, and a missing part can be loaded again. An old link opens at its readable address, also for a visitor who comes back. Words typed before the page is ready are kept. Results have headings with numbers and people lead for a name; a place and a person are found by typing the start of the name; a visitor signs in from Following and comes back to it. On a small phone the feed's photos reach both edges, their arrows work and the voice note stands under them |
| [ask](ask.spec.ts) | A member asks about a look, the notice opens that conversation, the maker answers, the member reads the answer; the list says what was sent, received and new. After a first message notifications are offered once, and the browser is asked only after a press |
| [recommend](recommend.spec.ts) | A member recommends somebody else's service in a new post; a guest opens the post, the service and its provider, each on its own; the provider is told and takes it off, the post stays, and they switch all recommendations off in Settings (M-220) |
| [service](service.spec.ts) | A guest opens a service over the feed; Back and Escape return to the same place; it leads to Book and is still open on the way back; a member asks with words that are ready to send; the maker sees it as theirs (M-220). A new maker adds a product with two photos uploaded inside its form, one after a lost connection, a visitor sees its photo, and a private photo is made public only after the maker says so |
| [provider](provider.spec.ts) | A provider adds their own service to somebody else's post; a guest finds it from the feed, below the author's own, and opens it; the author is told; the provider takes it off (M-220) |
| [post](post.spec.ts) | A new maker uploads a photo, is told that a two-second recording is too short, uploads a voice note, makes a word bold, publishes, and a guest can see it and play the voice note before it has a transcript |
| [words](words.spec.ts) | A maker corrects the words of a live voice note, a guest reads the corrected ones only, the AI's are kept for the maker, and the article waits for a press and a yes. In Studio the words the AI heard are corrected before posting and never go to another recording (M-233). What the AI heard is written into the database, because no AI service runs here |
| [book](book.spec.ts) | A client books and pays, a second client is refused the same time, the maker confirms, both agree on a later time, the visit is completed, the client reviews it and two weeks later says how it lasted. A maker who declines a paid booking reads first that their share of the refund will be owed to Matlao, and then owes it |
| [page](page.spec.ts) | A maker copies the link to their page; a client without an account sees the look, price and free times, signs in, books one of them and counts as the maker's own client; that time is then gone from the page |
| [portrait](portrait.spec.ts) | A maker's private photo becomes their profile picture, and public, only after they agree and save; a guest sees it, and sees initials when it does not load or is private again; the library warns first and the profile tells the maker |
| [remove](remove.spec.ts) | A maker deletes a wrong upload while making a post, and an older file from the library after confirming it is them; a sign-in made for something else deletes nothing. A member chooses to be asked once a week, deletes on another device without a question, is asked again after seven days and goes back to every time (M-219). Staff acting for a curated account confirm and come back to that account, also when the old sign-in ended meanwhile (M-231) |
| [recording](recording.spec.ts) | A maker deletes a recording made in the app, and the recorder starts afresh |
| [organisation](organisation.spec.ts) | Somebody new is led from the feed to organisations; an owner brings a salon to Matlao, acts for it and returns to their own profile (M-241). The stand-in AccessLobby gives the organisation |
| [pack](pack.spec.ts) | The shop's staff start from the menu, send one order, pack and hand over the next, and find the list as they left it. Staff and the buyer read the day the order was promised for. Two people who press for the same order tell the member once |
| [answer](answer.spec.ts) | Two members write to Matlao. Staff see it on the Overview, find the safety message above the one from a higher plan, and answer it. Shop staff answer a message about an order and see no other message |
| [buy](buy.spec.ts) | A member puts two of a product in the bag, chooses pickup and pays once; staff hand it over and the member's order says so. On the smallest phone two products stand whole beside each other in Compare |
| [cancel](cancel.spec.ts) | A member opens an order from its notification, cancels another one that was not paid, and finds its items in the bag, once (M-224) |
| [shelf](shelf.spec.ts) | At the front of the shop a sold-out product stands last with its label and offers to tell the member; a country without a shop says so and leads back to Ghana (M-224). The sold-out answer is changed on its way to the browser, because the samples never run out |
| [seller](seller.spec.ts) | A maker sets hours and a day off and nobody can book outside them; a decline gives the fee back and a client's own cancellation does not; staff decide a no-show; of eight clients pressing at once, one gets the time |
| [staff](staff.spec.ts) | An old plan request is not approved over what the member paid for since; a price with a comma is refused beside its box; staff add the words of a voice note, and read why the AI writer stopped after three attempts (M-221) |
| [menus](menus.spec.ts) | The account menu, More and the staff list of admin pages show one link a line on a phone, a tablet and a laptop, and the last one can be pressed |
| [link](link.spec.ts) | A look inside a collection shared by link opens for the person who has the link |
| [delete](delete.spec.ts) | A maker deletes a look, then the account, and nothing public is left |
| [access](access.spec.ts) | Pages of a guest, a member and a maker have no fault that axe can find (WCAG 2.2 A and AA) and fit at 200% and 400% zoom and with 200% text; the keyboard keeps its place after a press, also when the answer is slow, a question opens or a link leads on; tabs and plans answer the arrow keys |
| [two-step](two-step.spec.ts) | A member turns on two-step sign-in in the same tab and comes back to the same page: first they cancel, then somebody else finishes it and nothing changes, then it is on and the reminder is gone (M-225) |
| [plan](plan.spec.ts) | A member looks at a plan change and leaves it, upgrades, steps down and cancels; a change that moved while they were reading is refused and shown again |
| [checkout](checkout.spec.ts) | A visitor's bag goes into the account they sign in to; a typed delivery address survives a refresh until the order is placed; after a sign-in ends, the same member finds their things again and another member finds nothing; what a guest picks while the page still asks who they are stays theirs. "Add to bag" adds to what another device put there, and an order whose answer was lost is found. In the first part the delivery choices and the placed order are stand-in answers, because a connected shop needs Medusa |
| [places](places.spec.ts) | A member keeps Home and Work, is asked which one each time, and the order goes to the one they chose, by name; a bus station has a list of its own; the usual address is filled in and named; one is removed from the orders page. An area the shop left can't be picked, and the next person on the phone sees no address (M-243). The delivery choices and the placed order are stand-ins, as in checkout |
| [sponsor](sponsor.spec.ts) | A business books a page at the price it saw; a price that went up is refused and shown again, and a lost answer or a repeated request pays once. An empty name shows the account’s, and a taken day is named beside the price |
| [promote](promote.spec.ts) | A member sees the same range of views at the budget and at the payment, for the whole country and for one area, with its limit beside it; a place almost nobody explored is refused before paying and the whole country is one press away; then the promotion is paid once (M-226). A running one shows its service in Explore, where a member opens and books it; the maker reads the views and the booking Matlao recorded, and its audience is changed at no cost. One or several are paid only at the prices on the summary, and a payment that arrives late is not made twice |
| [availability](availability.spec.ts) | An admin hides the Shop from one country: there the menus, pages and texts show no sign of it, and its pages and addresses answer "not found"; another country keeps it; turned on again, all of it is back (M-218) |
| [sales](sales.spec.ts) | A member in Kenya reads that plans, promotions and sponsored pages are not sold there, and the server refuses the payment by card and by wallet; a member in Ghana is offered the same plan; an admin opens plans in Kenya and the member starts a payment; closed again, that payment can still be finished (M-235) |
| [quick](quick.spec.ts) | A visitor sees a page, its styles and its photo while the scripts are still held back, and it works once they come; photos further down wait, but not when somebody scrolls; a public collection comes with its content, one behind a private link does not; what is pressed before the scripts come is done in order; a visitor’s bag needs no further read; a member’s page asks for its answers as it opens, each once (M-229) |
| [arrive](arrive.spec.ts) | Links to a part of a page, such as the invites on the account page, end at that part on a slow connection, and the page never pulls somebody back (M-222) |
| [join](join.spec.ts) | A visitor creates an account, is asked once whether they are 18 or older, and lands on the page they came from; somebody new who pressed Sign in is asked before a profile is made; a member is not asked again (M-238) |
| [invite](invite.spec.ts) | A member invites somebody on WhatsApp by name and number, in their own words, and finds, invites again and removes them in their contacts; an admin sends a code and sees whom it went to. WhatsApp itself is never opened (M-216). |
| [country](country.spec.ts) | A member who lives in Kenya writes a phone number as at home and finds a Nairobi neighbourhood without choosing the country again (M-236). |

A page error or a server error (5xx) anywhere also fails the journey.

## What is real and what stands in

The web app, API, worker and database rights are the real ones, built as for a server. Three outside services are replaced, all on your own computer:

- **AccessLobby:** `stack/accesslobby.mjs` signs in whoever is named on its page. Matlao's own sign-in code is unchanged and has no test entrance.
- **File storage:** `stack/front.mjs` keeps uploads in memory.
- **Payments:** Matlao's labelled simulated payments (M-056).

Two waits are shortened by changing a date in the test database: the visit's start, and the 30 days before an account is deleted. So the journeys do not prove that the real AccessLobby, storage or Paystack answers.

## Run them on your computer

You need Node 24, pnpm, ffmpeg and an **empty, throwaway** PostgreSQL on the same computer. The tests write people and posts and refuse any other address. Prepare its two roles with `ops/init-database.sh`, as the `journeys` job in [verify.yml](../../.github/workflows/verify.yml) does. Then:

```bash
pnpm install
pnpm --filter @matlao/journeys exec playwright install chromium
DATABASE_URL=<migrator address> node ops/migrate-and-grant.mjs
INTERNAL_API_ORIGIN=http://127.0.0.1:3001 pnpm build
DATABASE_URL=<runtime address> pnpm test:journeys --trace off
```

The `pack`, `buy`, `seller` and `staff` journeys give somebody a staff role, which the app's own login may not do. If your migrator password is not the one in `verify.yml`, set `MATLAO_JOURNEYS_OPERATOR_URL` to the migrator address.

Add a name to run one, such as `pnpm test:journeys --trace off book`. After changing the app, build again: the tests open the built app. Ports 3001, 3010, 3100 and 3110 must be free. Deleting takes about a minute, because it waits for the real worker.

## Safari's engine

Safari, and every browser on an iPhone, runs WebKit. The workflow [Safari journeys](../../.github/workflows/safari-journeys.yml) runs the same journeys in it when a journey changes, each Monday and by hand. It is not a required check. On your computer, install it with `playwright install webkit` and set `MATLAO_JOURNEYS_BROWSER=webkit`. When somebody moves on while a page still loads, WebKit reports the reads it stopped as page errors ("due to access control checks"); for Matlao's own address the journeys pass over those. WebKit has no pretend microphone, so the `recording` journey is left out there. WebKit on Linux is close to Safari but is not an iPhone: microphone, keyboard and installing still need a real one.

## On staging, signed in

[staging/](staging/signed-in.spec.ts) is a separate, smaller check with real accounts and the real AccessLobby (M-197). It reads pages and writes nothing. It runs only from `main`, in [Staging journeys](../../.github/workflows/staging-journeys.yml); [operations](../../docs/OPERATIONS.md#signed-in-check-of-staging-m-197) says how it is switched on.

## When a journey fails

1. Open the failed check. The artifact `failed-journeys` holds a picture of each open page. On your computer it is in `test-results/`.
2. If the app is wrong, fix the app.
3. If the page changed on purpose, change the journey **in the same pull request**. Find things by role and name, never by class or position.
4. Close a window only after its page shows. Chromium's headless shell, the browser of this check, now and then gets stuck when a window closes while it still loads, and the next step waits until the time is up (29 December).
5. Sign people in with `signIn` or `open`. They give each person an address of their own, because Matlao takes only 100 sign-ins a minute from one address. All journeys together need about 156, and on a fast computer the last one was refused (31 December).
6. Never skip a journey, add a retry or lengthen a wait to get a green run. A journey that fails now and then has found something.

# Browser journeys

Journeys that use Matlao the way people do, in a real browser at phone width ([M-176](../../docs/handoff/DECISIONS_LOG.md)). They run on every pull request as the check `journeys`. If one fails, the change is not published and does not reach staging.

| Journey | What must work |
| --- | --- |
| [find](find.spec.ts) | A guest searches for a style and a place, sees the service and the look, and opens the maker's profile. A post also stays when an extra part of its page does not load, and a missing part can be loaded again. An old link opens at its readable address, also for a visitor who comes back |
| [ask](ask.spec.ts) | A member asks about a look, the maker answers in Activity, the member reads the answer |
| [post](post.spec.ts) | A new maker uploads a photo and a voice note, publishes, and a guest can see it |
| [book](book.spec.ts) | A client books and pays, a second client is refused the same time, the maker confirms, both agree on a later time and the visit is completed |
| [book](book.spec.ts) | A client books and pays, a second client is refused the same time, the maker confirms and completes the visit |
| [page](page.spec.ts) | A maker copies the link to their page; a client without an account sees the look, price and free times, signs in, books one of them and counts as the maker's own client; that time is then gone from the page |
| [remove](remove.spec.ts) | A maker deletes a wrong upload while making a post, and an older file from the library after entering the password; a password entered for something else deletes nothing |
| [recording](recording.spec.ts) | A maker deletes a recording made in the app, and the recorder starts afresh |
| [pack](pack.spec.ts) | The shop's staff start from the menu, send one order, pack and hand over the next, and find the list as they left it. Two people who press for the same order tell the member once |
| [answer](answer.spec.ts) | Two members write to Matlao. Staff see it on the Overview, find the safety message above the one from a higher plan, and answer it |
| [delete](delete.spec.ts) | A maker deletes a look, then the account, and nothing public is left |
| [plan](plan.spec.ts) | A member looks at a plan change and leaves it, upgrades, steps down and cancels; a change that moved while they were reading is refused and shown again |
| [checkout](checkout.spec.ts) | A visitor's bag goes into the account they sign in to; a typed delivery address survives a refresh until the order is placed; after a sign-in ends, the same member finds their things again and another member finds nothing; what a guest picks while the page still asks who they are stays theirs. "Add to bag" adds to what another device put there, and an order whose answer was lost is found. In the first part the delivery choices and the placed order are stand-in answers, because a connected shop needs Medusa |
| [sponsor](sponsor.spec.ts) | A business books a page at the price it saw; a price that went up is refused and shown again, and a lost answer or a repeated request pays once |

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

The `pack` journey gives somebody a staff role, which the app's own login may not do. If your migrator password is not the one in `verify.yml`, set `MATLAO_JOURNEYS_OPERATOR_URL` to the migrator address.

Add a name to run one, such as `pnpm test:journeys --trace off book`. After changing the app, build again: the tests open the built app. Ports 3001, 3010, 3100 and 3110 must be free. Deleting takes about a minute, because it waits for the real worker.

## When a journey fails

1. Open the failed check. The artifact `failed-journeys` holds a picture of each open page. On your computer it is in `test-results/`.
2. If the app is wrong, fix the app.
3. If the page changed on purpose, change the journey **in the same pull request**. Find things by role and name, never by class or position.
4. Never skip a journey, add a retry or lengthen a wait to get a green run. A journey that fails now and then has found something.

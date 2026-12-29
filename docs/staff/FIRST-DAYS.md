# The first days

What to watch from the first real payment, and when to stop. RECOMMENDED: the owner has not approved the numbers here yet. Whether Matlao may open at all is decided from the launch tracker's go or no-go list, not from this page.

## Who

One person watches and one is ready to step in, both named before the opening. The watcher needs the Admin role, a Medusa login and a look at Paystack. **The owner decides to pause sales, unless the owner has given that to the watcher beforehand.**

## When to look

| Time | How often | How long |
| --- | --- | --- |
| Hour 1 | All the time. Follow the first order to the end | About an hour |
| Rest of day 1, 8:00 am to 9:00 pm | Every hour | 10 minutes |
| Days 2 and 3 | Four times a day | 10 minutes |
| Days 4 to 14 | Morning and evening | 10 minutes |
| After that | The [daily round](README.md#the-daily-round) | |

At night only the phone alert watches. It works only when somebody is named in **Admin › Alerts** and **Send a test** has arrived on that phone. Until somebody is named, the admins get an email instead, if the server can send mail.

## The look

| # | Look at | Good | Not good |
| --- | --- | --- | --- |
| 1 | matlao.com on a phone, signed in: home, shop, one product | Opens in a few seconds | Error, empty shop, missing photos |
| 2 | Admin › Alerts | "Nothing is wrong." | Any line under Now |
| 3 | **Paystack's payments beside Medusa's orders** | Every payment has one order with the same amount | A payment without an order, or twice |
| 4 | Admin › Shop | Nothing waits longer than its promise | MoMo proof over an hour old, an order to send past its day |
| 5 | Admin › Contact, all topics | Nothing about money or safety unread | The same complaint twice |
| 6 | Moderation and Editorial review | No report older than a day | |
| 7 | Admin › Bookings, once bookings are open | Nothing under Needs a decision | A refund that failed |
| 8 | Once a day: Admin › Insights and Revenue | New members, searches with no results, payments | A sudden drop to zero |

## The first real order

Follow it by hand and write the time of each step:

1. Paystack shows the payment, or the MoMo statement shows the money.
2. Medusa has one order, paid, with the exact amount.
3. The member sees it as paid. Matlao shows it as "To send" or "To pack for pickup".
4. ERPNext has the sales order within about an hour.
5. It is packed, photographed and sent. The member is told.
6. It arrives. Ask the member how it went.

Do the same for the first MoMo payment, pickup, bus delivery and refund.

## When to pause sales

| What you see | Do |
| --- | --- |
| Money taken without an order, twice, or a wrong amount | **Pause.** One case is enough |
| A wrong price or stock on several products | **Pause** |
| A wrong price on one product | Hide that product |
| Somebody sees another person's private things | **Tell the owner at once.** This is worse than a shop fault |
| Two members cannot pay in the same hour | Try it yourself. If it fails for you, pause |
| MoMo checks fall behind by more than 2 hours | Ask the operator to switch MoMo off in Medusa. Cards go on |
| More orders than can be packed in time | Tell the members who are late first. Then pause |
| Site down or nobody can sign in | Tell the operator. There is nothing to pause |

**To pause:** an admin opens **Admin › Shop › Settings**, unticks **Official shop open** and presses **Save shop settings**. Matlao may first ask to confirm it's you. The shop shows no products and takes no new orders. **It does not stop a payment page that is already open,** so keep looking at Paystack for the next hour, and keep packing what was paid. Tick it again to open.

Plans, bookings, Promote and the wallet are not stopped by this: see [stop the harm](../knowledge/INCIDENT_AND_RECOVERY.md#the-first-hour).

## Tell people

- **Owner, at once:** private things seen by others, money taken wrongly, data lost, site down, a child or somebody in danger.
- **Owner, within the hour:** sign-in, posting or paying does not work.
- **Shop system (Medusa) or ERPNext team:** a paid order missing in Medusa at once; missing in ERPNext after two hours.
- **Members who are affected:** what happened, what they should do and when they hear more. The owner approves the words.

## At the end of each day

Write six lines, and keep them outside this repository:

1. Orders paid, sent, handed over, late.
2. Refunds: how many, and why.
3. Payments that did not match, and how each ended.
4. Messages and reports: how many came, how many are open, the oldest.
5. What broke, with the time.
6. The one thing to repair first tomorrow.

After day 3 and day 14, look at the six lines together. Decide whether to invite more people, wait, or repair first. Do not invite more while a payment is unexplained or anything promised is late.

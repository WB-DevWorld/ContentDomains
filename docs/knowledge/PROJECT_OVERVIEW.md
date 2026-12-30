# Project overview

What Matlao is for, who it serves and what is in it. Written on 24 December 2026 from the code, the [decision log](../handoff/DECISIONS_LOG.md) and the owner's planning documents of December. Those documents are private; only their general ideas are given here.

## Why it exists

People find a hairstyle, a room or an outfit they love in a picture, and then get stuck. Who made it? What was used? Can someone near me do it? What will it cost?

**Matlao's answer:** the person who shares the picture explains it in their own voice, and the picture leads to a real person or product nearby. The aim is a short path from "I love this" to a useful conversation with someone who can help.

**The test of success** is not the number of posts. It is a conversation that starts from a picture and gets a useful local reply. (INFERRED from the planning documents. Nobody measures it yet.)

## Who it is for

| Person | Wants |
| --- | --- |
| Someone looking for ideas | See, listen, save, and ask a person nearby |
| Someone sharing | Show and explain their work or a find, and be credited |
| A professional or small business | Be found by people in their area, answer enquiries, take bookings |
| A shopper | Buy hair products and be told honestly about delivery and returns |
| Staff | Keep the place safe, fair and working |

It is for everyone who takes part, not only professionals, and not one gender. Wording and pictures must keep it that way (M-005, M-017).

## Scope

| Area | State on 24 December 2026 | Label |
| --- | --- | --- |
| Posts, voice notes, feed, search, comments, collections, enquiries, moderation | Built and live by invitation | VERIFIED in code; live version since 24 December in [releases](RELEASES.md) |
| Articles written from the voice note | Built; needs AI keys and an admin's switch | VERIFIED in code |
| App on a phone, notices, invitations, account download and deletion | Built | VERIFIED in code |
| Shop | Built, not open. One signed-in order passed on staging on 24 December (bus delivery, Paystack's test page; ERPNext read it in by hand). Other ways to pay and deliver, and a refund, are not tried | VERIFIED ([TD-01](../retrospective/KNOWN_ISSUES_AND_TECHNICAL_DEBT.md#not-proven-yet)) |
| Paid plans, wallet, Promote, ads, bookings, data plans | Built, not charging real money | VERIFIED in code |
| Subjects other than hair | Can be listed; writing and shop defaults still assume hair | VERIFIED (TD-30) |
| Members and payments outside Ghana | Prepared; a decision on payment is open | VERIFIED (M-129, R-18) |

**Outside Matlao on purpose:** passwords and identity (AccessLobby), stock, accounting and fulfilment (ERPNext and Medusa), product data (PIM), and running a payment system.

## What must always be true

These requirements came from the owner. The numbers lead to the full decision.

- A post needs its own voice note of at least 60 seconds (30 on the Ultra plan), a collection, a subject and a small area. Accounts run by staff may post without one (M-020). An article needs 300 useful words that come from what was said. Nothing is invented (M-015, M-018).
- Private voice notes, their text and extra context never appear in public (M-018).
- One product or service on a post, chosen by its author: their own, or somebody else's service they recommend (M-220). Never someone else's product.
- The Free limit of 20 follows applies to new follows only. Nobody loses followers.
- Every price and limit can be changed by an admin (M-050, M-052).
- Nothing is shown as paid, sent or finished until the system that owns the fact says so (M-056, M-119).
- Every page meets the [quality standard](../quality/README.md) (M-136).

## How it earns

Built: plans (M-052, M-131), Promote and ads (M-058, M-132), booking fees (M-133), the shop (M-124) and data plans (M-135). None has taken real money yet. Taking part is free; paid plans add more.

## Who decides

| Matter | Decided by |
| --- | --- |
| Purpose, prices, policies, opening to the public, each production release, anything about real money | The owner |
| Design and engineering within those limits | Whoever does the work, written in the decision log |
| Sign-in rules | AccessLobby's team |
| Products, stock, delivery options | The ERPNext, PIM and Medusa teams, within the owner's rules |

## Where it is going

The order of work is in [recommendations](../retrospective/RECOMMENDATIONS.md): finish the launch, make proof cheap, learn from real people, then grow. The [risk list](RISKS.md) says what could stop it.

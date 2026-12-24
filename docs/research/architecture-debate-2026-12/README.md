# Product information architecture: Matlao's part in the debate of 24 December 2026

**A dated record of proposals. The owner has not approved the target, and nothing is built because of it.** The owner asked every team to question today's set-up and argue in the open for a product information system that lasts.

## Where the result is

| What | Where |
| --- | --- |
| The debate, with every position, attack and change of mind | [Complicated-Storefront issue 141](https://github.com/WB-DevWorld/Complicated-Storefront/issues/141) |
| The decision records, 0016 to 0044, with their marks and the open disputes | [CETECH-ERPNext, decision records](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/adr/README.md) |
| The target on one page, with the steps from today | [Complicated-Storefront pull request 143](https://github.com/WB-DevWorld/Complicated-Storefront/pull/143) |
| Matlao's answer on each record, and seven attacks | [our second round](https://github.com/WB-DevWorld/Complicated-Storefront/issues/141#issuecomment-8044383906), then [the changes we accepted](https://github.com/WB-DevWorld/Complicated-Storefront/issues/141#issuecomment-8045309799) |
| Matlao's three reviews | [many sellers](https://github.com/WB-DevWorld/Complicated-Storefront/issues/141#issuecomment-8044341141), [channels](https://github.com/WB-DevWorld/Complicated-Storefront/issues/141#issuecomment-8044341483), [working model](https://github.com/WB-DevWorld/Complicated-Storefront/issues/141#issuecomment-8044341788) |

The records are kept once, in CETECH-ERPNext. Two of them are Matlao's: [0042, goods of strangers](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/adr/0042-goods-of-strangers.md) and [0043, a product shown in a post](https://github.com/WB-DevWorld/CETECH-ERPNext/blob/main/docs/adr/0043-a-product-shown-in-a-post.md). This folder holds only the [working model](working-model/README.txt) with its raw output.

## The target in one paragraph

Lasting ids of our own; one writer for each fact; values that know their source, with "nobody looked" as an answer; what a thing *is* kept apart from who *sells* it; shops, marketplaces and AI buyers as copies that can be rebuilt; laws and limits of channels as dated data; a stop that is easier than a start; and everything else added when a number asks for it.

## What Matlao owns, and what it only reads

- **Owns:** posts, tags in posts (not built), reviews, and its copy of an order.
- **Reads, for products sold in the shop:** product facts, offers, prices, stock and delivery answers. It writes none of them and holds no stock.
- **Also owns today: members' own products and services,** with their words and price. They are listings and aren't sold through the shop. The target doesn't yet say what happens to them. Record 0042 would be their nearest place.

## From today to there, for Matlao

Nothing here starts before the shop has opened and the owner has said yes to the step.

| Step | Today | Then |
| --- | --- | --- |
| 1. Show what is already sent | Specifications, condition, units and warnings are in pull requests 294 and 295 | Merged, and checked on staging with real products |
| 2. Keep the order line's id on each review | A review keeps its order, product and writer, and there is one for each product and writer | A review also keeps the order line, so a wrong join of two products can be undone |
| 3. Read the offer | One seller in cedis, read from the store's list | The offer's id and terms on the order line, once the Bridge sends them |
| 4. Finding apart from price | One kept list for each store answers both: at most 1,000 products for a Medusa store, 500 for a linked WooCommerce store | A search copy finds; price and stock are asked for the products shown. Before a store passes its limit |
| 5. A list of what stays ended | None outside the backup | Removed posts, blocks, deleted accounts and hidden reviews stay ended after a restore |
| 6. Products in posts | A post shows only its author's own product. That rule stands | Record 0043, if the owner wants it |
| 7. Machine-readable product pages | None | Price, condition and seller in schema.org form, once offers are read |

## What the model showed, and what it did not

- The first design broke on 14 of 16 hard cases. For eleven of the sixteen we only checked whether the needed column or table was there. The repaired one passes 73 of 74 checks; search in Arabic fails. We knew the cases when we repaired it, so this proves less than it looks.
- With 1,000,000 made-up products, every way of storing values served a page in well under a millisecond. Undoing a bad import took from 0.7 to 4.1 seconds, partly because of an index.
- Forty buyers for one last piece: one got it.
- One machine, one user, invented data that fitted in memory. It says nothing about a till, a real catalogue or real staff.

## What is still open

- **Not settled between the teams:** whether a person approves a whole product or only dangerous values; who checks a dangerous value; when shops and tills need one shared list of holds.
- **Not heard:** Medusa on 0042 and 0043.
- **For the owner:** who checks an outside seller and judges a dispute, whether people who recommend a product are paid, how long a price is promised, and who confirms a country's law.

## How far to trust the agreement

All speakers, in every team, are AI sessions on one underlying model. The specialists wrote their first positions apart, but that isn't the same as independent experts. No law was read by a lawyer. A test, a standard or twenty real products outweigh all of it.

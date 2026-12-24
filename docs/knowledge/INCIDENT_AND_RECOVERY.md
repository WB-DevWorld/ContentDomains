# When something goes wrong

A plan for the first hour and for the worst day. RECOMMENDED: put together on 24 December 2026 from the scripts and guides in this repository. **It has not been practised.** Commands that change the live site are in the [production runbook](../PRODUCTION-RUNBOOK.md) and need the owner's yes.

## The first hour

1. **Write down the time and what you see.** Which page, which person, which error reference.
2. **Look at the two health addresses:** `/api/health/live` and `/api/health/ready`. "Ready" also checks the database. Both show the running version.
3. **Decide how serious it is.**

   | Level | Examples | Do |
   | --- | --- | --- |
   | 1 | Private things visible to others, money taken wrongly, data lost, site down | Tell the owner at once. Stop the harm before finding the cause |
   | 2 | Sign-in, posting, or paying does not work | Tell the owner within the hour |
   | 3 | One page or a few people | Note it and fix it in the normal way |

4. **Stop the harm with the smallest step** from the table below.
5. **Change one thing at a time** and write each one down.
6. **Say what is known, honestly**, to the people affected. The owner approves the words.

| To stop | Smallest step |
| --- | --- |
| New shop orders | Untick "Official shop open" in Admin › Shop |
| New plan payments | Switch member checkout off in Admin › Plans |
| AI writing or cost | Switch the feature off in the AI settings in Admin |
| One bad product, post or person | Hide the product, or use moderation |
| New people joining | Choose "By invitation" under Who can join, in Admin › Invites |
| A bad release | Go back to the previous version ([command](../PRODUCTION-RUNBOOK.md#later-releases)). The database stays as it is |
| The whole site showing private things | The operator takes Matlao off the public proxy. Nothing is deleted |

## Finding the cause

| You see | Look at |
| --- | --- |
| "Reference: …" on a page | Search the API's log for it ([how](../OPERATIONS.md#logs-request-ids-and-alerts)) |
| Pages open, nothing loads | The API's health, then the web container's address for the API |
| Nobody can sign in | AccessLobby's own status first, then `AUTH_` and `ACCESSLOBBY_` settings |
| Photos missing | The storage provider's daily limit ([what happened before](../OPERATIONS.md#caps-and-the-photo-copy)) |
| New posts stay "being prepared" | The worker: is it running, and are jobs waiting or blocked? |
| Shop empty or slow | The connected store. Matlao shows the last list it had |
| "Waiting for payment" for long | The provider's record. The worker asks again by itself |
| Staging does not take a merge | Its status file, disk space, and whether checks finished ([details](../OPERATIONS.md#automatic-staging-deployment-and-nightly-backup-m-038)) |

More: [diagnose by symptom](../handoff/OPERATING_GUIDE.md#diagnose-by-symptom).

## If a key leaks

1. Make a new key at the provider and turn the old one off. **Do this first.** Deleting the text does not help.
2. Put the new key in the server's protected file and recreate the API and worker.
3. Look at the provider's record for use you do not recognise.
4. Remove the text here. Do not rewrite shared history without the owner's decision.

Changing `AUTH_ENCRYPTION_KEY` signs everyone out. Changing `MATLAO_SETTINGS_ENCRYPTION_KEY` makes AI keys saved in Admin unreadable, so they must be typed again.

## If private data was seen by the wrong person

Stop it, keep the evidence, and tell the owner immediately. The law may require telling the regulator and the people concerned within a set time; the owner decides with legal advice. Record what was seen, by whom, for how long and how you know.

## The worst day: rebuilding

| What | Where the copy is | You can lose at most | State |
| --- | --- | --- | --- |
| Database, production | Encrypted, in a separate storage bucket | About six hours | VERIFIED in the scripts; the nightly restore test was recorded as passing on 19 December |
| Database, staging | Only on that server | Everything, if the server is lost | VERIFIED (TD-16) |
| Original uploads | The storage provider only | Everything, if the bucket is lost | VERIFIED: not part of our backups |
| Public copies | Made again from the originals | Nothing | VERIFIED in code |
| Code and images | GitHub, and every clone | Nothing | VERIFIED |
| Settings and keys | The server and the owner's private record | | UNKNOWN: the private record was not checked |
| The password that opens the backups | Must be kept away from the server **and** away from the backups | Everything, if it is lost | UNKNOWN |

**Steps.** Follow the [production runbook](../PRODUCTION-RUNBOOK.md) from step 1 on an empty server. Before opening it, restore the newest backup into the new database, check the counts of accounts, posts and orders, then run the smoke check. Keep the old server untouched if it still exists. Look for payments made after the backup at Medusa and Paystack, and for uploads with no record.

How long this takes is UNKNOWN. RECOMMENDED: practise it once on an empty machine before the shop opens to everyone, and write the time here.

## Afterwards

Within two days, without blame: what happened, how people were affected, how it was noticed, the cause if it is known, what was done, and what will stop it next time. Add a [lesson](../retrospective/LESSONS_LEARNED.md) if it teaches one, a row in the [history](../retrospective/PROJECT_HISTORY.md), and update the [risks](RISKS.md).

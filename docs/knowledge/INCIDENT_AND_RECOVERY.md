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
| New plan payments | Untick "Let members buy plans" in Admin › Plans and save. Payment pages already open can still be paid. Plans paid from the wallet, Promote, ads, bookings, top-ups and data plans go on |
| Every new card or Mobile Money payment that Matlao starts, the shop too | The operator notes the present value, empties `MATLAO_BILLING_MODE` in the server's settings and recreates the API and worker. The shop then shows no products of its own and takes no orders. **Spending from the wallet goes on** (plans, Promote, ads, extra seats), so switch the wallet off in Admin › Wallet too. Fees a connected store owes are still taken from its wallet, and an older WooCommerce order can still ask for its delivery payment. A payment page that is already open can still be paid. Plans, top-ups and data plans are checked again when the value is put back; a plan payment through Medusa that waited more than a day goes to staff. **A booking paid meanwhile may be marked expired and not looked at again** (TD-74): compare Paystack's list with the bookings by hand. Put the value back soon |
| AI writing or cost | Switch the feature off in the AI settings in Admin |
| One bad product, post or person | Hide the product, or use moderation |
| New people joining | Matlao is already by invitation, which still lets in anyone with a code. In Admin › Countries set "When the country is unknown", and each country people join from, to "Not open yet". Untick automatic invite emails in Admin › Invites. There is no single switch |
| A bad release | Go back to the previous version ([command](../PRODUCTION-RUNBOOK.md#later-releases)). The database stays as it is |
| The whole site showing private things | The operator takes Matlao off the public proxy. Nothing is deleted. **Copies already on R2 stay reachable at the media address:** remove the wrong ones there and purge Cloudflare's cache too |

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
| Every container is stopped, though the server runs | Docker itself crashed. `docker ps -a`, then start them. Since M-165 they start again by themselves, once the setting is on the server. Never run `docker buildx history` on a server: it crashed Docker on staging on 24 December 2026 |
| Staging does not take a merge | Its status file, disk space, and whether checks finished ([details](../OPERATIONS.md#automatic-staging-deployment-and-nightly-backup-m-038)) |

More: [diagnose by symptom](../handoff/OPERATING_GUIDE.md#diagnose-by-symptom).

## If a key leaks

1. Make a new key at the provider and turn the old one off. **Do this first.** Deleting the text does not help.
2. Put the new key where the old one was used (table below).
3. Look at the provider's record for use you do not recognise.
4. Remove the text here. Do not rewrite shared history without the owner's decision.

| Key | Take care |
| --- | --- |
| AI keys | A key saved in Admin wins over the server's file. Change it in Admin |
| Other partner keys | Change the server's protected file, then recreate the API and worker. A secret shared with Medusa, such as `MATLAO_PLANS_SECRET`, is changed on both sides together |
| Database passwords | The file sets them only when the database is first made. Change the password inside PostgreSQL **and** in the file, or the app is locked out |
| `AUTH_ENCRYPTION_KEY` | End all sessions in the database at the same time. Otherwise people who are signed in see errors until their session runs out ([operations](../OPERATIONS.md)) |
| `MATLAO_SETTINGS_ENCRYPTION_KEY` | AI keys saved in Admin must be typed again. Device notices stop without an error, because the push identity was sealed with the old key: an operator must remove it so that a new one is made, and members must turn notices on again |

Going back a release also brings back the settings file of that release. After changing a key, check that the old one did not return.

## If private data was seen by the wrong person

Stop it, keep the evidence, and tell the owner immediately. Our [privacy notice](../legal/matlao/privacy-notice.md#15-security-and-data-breaches) promises to tell the Data Protection Commission and the people affected as soon as reasonably possible. The owner sends that message, with legal advice. Record what was seen, by whom, for how long and how you know.

## The worst day: rebuilding

| What | Where the copy is | You can lose at most | State |
| --- | --- | --- | --- |
| Database, production | Encrypted, in a separate storage bucket | About six hours | VERIFIED in the scripts; the nightly restore test was recorded as passing on 19 December |
| Database, staging | Only on that server | Everything, if the server is lost | VERIFIED (TD-16) |
| Original uploads | The storage provider only | Everything, if the bucket is lost | VERIFIED: not part of our backups |
| Public copies on R2 | Can be made again from the cleaned files on B2 | Nothing for good | INFERRED. It does not happen by itself: the database still lists the lost copies as made, so an operator must clear that list, and the record that the first copying is finished. Never tried |
| Code and images | GitHub, and every clone | Nothing | VERIFIED |
| Settings and keys | The server and the owner's private record | | UNKNOWN: the private record was not checked |
| The password that opens the backups | Must be kept away from the server **and** away from the backups | Everything, if it is lost | UNKNOWN |

An unencrypted copy of recent production backups also stays on the server for some days ([runbook](../PRODUCTION-RUNBOOK.md#6-backups-and-restore-drill-15-min--no-owner-yes-needed-matlao-only-timers)). If someone broke into the server, assume they have it.

**There is no written and tested command for putting a backup into a new server** (TD-73). An operator must write it and try it on an empty machine first. The [production runbook](../PRODUCTION-RUNBOOK.md) installs an empty Matlao; following it unchanged would get in the way. Know this before starting:

1. Write down the name of the last good backup, and keep a second copy of it.
2. Use the **old** backup password, and the old encryption keys if they are safe. The runbook's step 4 makes new ones, which cannot open the old backup.
3. Restore into an empty database, not one that the migrations have already filled. The logins `matlao_migrator` and `matlao_runtime` must exist first, and `matlao_migrator` must own the `public` schema and the restored tables. The restore test's command drops ownership, so do not copy it unchanged: leave out `--no-owner` and `--no-acl`, and restore as the administrator. Then run the migration step, which also gives the rights again. VERIFIED on 24 December on a developer's machine with PostgreSQL 16 and sample rows, not with the containers.
4. **Remove again what was removed after the backup** (M-166, next section), before the API and the web start.
5. Do not switch on the backup timers (step 6) before the data is back. Otherwise the newest backup is a copy of an empty database.
6. Check the counts of accounts, posts and orders, then run the smoke check, and only then open the site.
7. Look for payments made after the backup at Medusa and Paystack, and for uploads with no record. Keep the old server untouched if it still exists.

### After any restore: what was removed stays removed

A backup is a copy of an earlier moment. Put back, it shows posts, comments, reviews and accounts that were removed later, and it forgets that a member cancelled the deletion of an account. It also shows again what was made private or hidden later: posts, collections and files, profiles, deactivated and suspended accounts, and products staff hid from the shop. So the worker copies every removal, within about a minute, to `removals/<site address>/<day>.json` in the private file storage. The files hold ids, states, times and the code of a hidden shop product or owner: no names, no text, no reasons and no share links. For a block or a person taken off a share list that is the ids of both.

With the restored database running and **the old server's worker stopped for good** (`docker update --restart=no` and then `docker stop` on its container; otherwise it starts again with Docker):

```bash
matlao-deploy-production --yes-production --compose run --rm --no-deps worker node dist/removals.js --check
matlao-deploy-production --yes-production --compose run --rm --no-deps worker node dist/removals.js
```

The first only counts. The second removes the same things again and must end with `REMOVALS UP TO DATE` and `failed=0`. Do not open the site before that. `NOT CHECKED` means the storage could not be read: open nothing, fix the storage settings and run it again.

- **If it is forgotten, the worker does the same when it starts,** and also when a database is put back under a running worker. It sends an alert. But the site may show removed things until it is done, and a bio that a member writes in those minutes can be cleared again, and a setting changed in those minutes counts as the newer choice, so run the command first.
- **A member who asks for deletion on the restored copy and then keeps the account,** before the command has run, keeps the account. Posts, comments and files that an earlier deletion had already removed stay removed.
- **Nobody's account is deleted while the files cannot be read.** Deletions wait and are done later. After ten failed minutes there is an alert.
- **Not covered, do these by hand:** removals in the last minute or so before the server was lost; a photo or bio that was changed or taken away on its own (a profile cleared of both is covered); a name or @handle that was changed; corrected captions and articles; products and services taken off a post; Promote campaigns, sponsorships and featured members that were stopped (check Admin › Ads, Promote and Featured before opening the site); anything staff erased by hand on request (repeat it from the request).
- **A backup from before this record existed** (made before migration 0125 ran) is covered for what was gone when it ran. Reviews that members deleted, blocks they undid and profiles that were cleared between that backup and the migration left no trace. For private and hidden things the same holds for migration 0126, except that people taken off a share list and links that were replaced before it ran are not known.
- **Something put back or opened after the backup** (a hidden post that staff showed again, a post made public, an account that came back) stays as the backup has it. If it is hidden there, staff or the member open it again.
- **Members may have to share some things again.** Something that was shared with chosen people after the backup starts with an empty list, and something that got a new link gets another new one, because lists and links are not in the files. Someone who was added to a list after the backup, or taken off and put back, is not on it. Whether posts follow their collection, and files their post, stays as the backup has it if that was switched on later; choosing "apply to everything" again sets it.
- **Reasons are not in the files.** An account that staff deactivated and a product they hid say that the first reason is not known. Correct them from staff's own notes if needed.
- **Practising:** use a machine without the production storage settings. A worker there would act on the real files.
- **Do not delete the `removals/` files** while a backup from before their day still exists. Nothing deletes them by itself.

How long a rebuild takes is UNKNOWN. RECOMMENDED: practise it once on an empty machine before the shop opens to everyone, and write the time here.

## Afterwards

Within two days, without blame: what happened, how people were affected, how it was noticed, the cause if it is known, what was done, and what will stop it next time. Add a [lesson](../retrospective/LESSONS_LEARNED.md) if it teaches one, a row in the [history](../retrospective/PROJECT_HISTORY.md), and update the [risks](RISKS.md).

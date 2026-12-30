# When something goes wrong

A plan for the first hour and for the worst day. RECOMMENDED: put together on 24 December 2026 from the scripts and guides in this repository. **The rebuild was practised with made-up data on 25 December 2026** ([result](#the-worst-day-rebuilding)); the rest has not been. Commands that change the live site are in the page of [its own servers](../PRODUCTION-SPLIT.md) and need the owner's yes.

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
| Every new card or Mobile Money payment that Matlao starts, the shop too | The operator notes the present value, empties `MATLAO_BILLING_MODE` in the server's settings and recreates the API and worker. The shop then shows no products of its own and takes no orders. **Spending from the wallet goes on** (plans, Promote, ads, extra seats), so switch the wallet off in Admin › Wallet too. Fees a connected store owes are still taken from its wallet, and an older WooCommerce order can still ask for its delivery payment. A payment page that is already open can still be paid. Plans, top-ups and data plans are checked again when the value is put back; a plan payment through Medusa that waited more than a day goes to staff. Bookings, and what sellers owe Matlao, wait too and are checked when the value is put back (M-211). A booking paid more than `sellerAnswerHours` (24) before that, or whose visit has already begun, is then declined and refunded. Put the value back soon |
| AI writing or cost | Switch the feature off in the AI settings in Admin |
| One bad product, post or person | Hide the product, or use moderation |
| New people joining | Matlao is already by invitation, which still lets in anyone with a code. In Admin › Countries set "When the country is unknown", and each country people join from, to "Not open yet". Untick automatic invite emails in Admin › Invites. There is no single switch |
| A bad release | Go back to the previous version ([steps](../PRODUCTION-SPLIT.md#4-release-and-going-back)). The database stays as it is |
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
| Database, production | Encrypted, in a separate storage bucket | About an hour | VERIFIED on 29 December: hourly backups arrive, and one was restored from the bucket as a test |
| Database, staging | Only on that server | Everything, if the server is lost | VERIFIED (TD-16) |
| Original uploads | The storage provider. A second copy once [media-copy.sh](../../scripts/media-copy.sh) is switched on (M-172) | Everything, if the bucket is lost before that; after it, one day | VERIFIED: built and tried between two local stores. **Not switched on:** it needs a second bucket and its key ([what to bring](../PRODUCTION-RUNBOOK.md#6-backups-and-restore-drill-15-min--no-owner-yes-needed-matlao-only-timers)) |
| Public copies on R2 | Can be made again from the cleaned files on B2 | Nothing for good | INFERRED. It does not happen by itself: the database still lists the lost copies as made, so an operator must clear that list, and the record that the first copying is finished. Never tried |
| Code and images | GitHub, and every clone | Nothing | VERIFIED |
| Settings and keys | The server and the owner's private record | | UNKNOWN: the private record was not checked |
| The password that opens the backups | Must be kept away from the server **and** away from the backups | Everything, if it is lost | UNKNOWN |

An unencrypted copy of recent production backups also stays on the workers server, up to 14 days. If someone broke into the server, assume they have it.

**The command is [scripts/recover.sh](../../scripts/recover.sh)** (M-172). It fills an empty server from one backup, encrypted or not: it makes the database and its logins, restores the data with owners and rights, runs the migration step, takes away again what was removed after the backup (from releases that have M-166), and starts the API and the web. The worker stays off until you start it, because it sends emails and checks payments. It refuses a server that already has this project's containers or database volume.

**Time, VERIFIED on 25 December 2026:** 17 seconds from "everything is gone" to a working site with the same rows in all 119 tables. This was on one computer, with 5,000 made-up members and a 1.4 MB backup, and with the images already there. The workflow **Recovery rehearsal** repeats it every Monday and when these scripts change.

**UNKNOWN until it is practised with the real things:** getting a server, installing Docker and the proxy, downloading the images and the backup, changing the address (DNS), and signing in through AccessLobby. Expect those to take most of the time. RECOMMENDED: practise once as below before the shop opens to everyone, and write the time here.

### Practise with a real backup

[scripts/recovery-practice.sh](../../scripts/recovery-practice.sh) does the whole practice on a new, empty, rented server. It installs Docker, downloads the newest backup and the release that matlao.com runs, brings the site back, looks at it, prints the time and wipes the copy. The copy is closed off: no way out to the internet, no address, no worker and no key of any service, so it cannot reach a member, a payment, an inbox or a phone. It only reads from the backup bucket. **matlao.com is not touched.**

*What the owner brings:*

- **A server for about an hour:** Ubuntu 24.04, 2 processors, 4 GB memory, 40 GB disk, with a public IPv4 address. At Hetzner that is a CX23: €0.0088 an hour before VAT (a price list read on 28 December 2026; look at the provider's own page when ordering), so under €1 for the practice. It is billed by the started hour until it is **deleted**; switching it off does not stop the cost.
- **From the password manager:** the address, region and name of the backup bucket, its key id and secret key, and the backup password. If one is missing there, the practice has already found the most important thing: copy it from the server's protected settings into the password manager first.

*Steps, about 30 minutes, most of it waiting (an estimate until it is done once):*

1. Make the server and sign in to it as root.
2. Type `export MATLAO_PRACTICE_PREFIX=daily` first: since 29 December 2026 the backups are in that folder of the bucket. Then paste this one line, and the six answers it asks for. The secret key and the password are not shown.

   ```bash
   until apt-get -qq update; do sleep 10; done; apt-get -qq -o DPkg::Lock::Timeout=300 install -y git && git clone -q --depth 1 https://github.com/WB-DevWorld/ContentDomains.git m && bash m/scripts/recovery-practice.sh
   ```

3. It ends with `RECOVERY PRACTICE PASS backup=… seconds=…`, or with `RECOVERY PRACTICE STOPPED while …`. Give that line to the operator privately, because it counts members. When it stopped, the lines above it can hold a member's data too: do not put them in a public place. To try again: `bash m/scripts/recovery-practice.sh`. On a server with Matlao's settings, containers, or something that answers on a web or database port it says `REFUSED` and changes nothing: **do not delete that server**, it is the wrong one. Before deleting, check the name at the provider: it must be the one you made for this practice.
4. **Delete the server** at the provider.

*What it still leaves out:* the address (DNS), signing in through AccessLobby, the file storage, and taking away again what was removed after the backup. If matlao.com is down, name the release with `--release <commit>`.

The Recovery rehearsal workflow runs this same command against a made-up backup store, with a wrong password first. VERIFIED on 28 December 2026 on one computer: 23 seconds with 500 made-up members and the images already there.

What to do **on one server**; for matlao.com as it is today, see [its split servers](#rebuilding-matlaocom-on-its-split-servers):

1. Write down the name of the last good backup, and keep a second copy of it. Keep the old server untouched if it still exists.
2. Prepare the server with steps 0 to 4 of the [production runbook](../PRODUCTION-RUNBOOK.md), but use the **old** settings file, backup password and encryption keys if they are safe. New ones cannot open the old backup. Leave the runbook's first install (step 5) out: `recover.sh` replaces it.
3. Download the newest `.dump.gpg` and its `.sha256` from the backup bucket into an empty folder.
4. If the file bucket is lost too, do this **before** the next step: copy the files back from the second store: `rclone copy <copy bucket>/current <new bucket>`, then name the new bucket in `B2_*`. The record of what was removed later (`removals/`) is among these files. When the backup knows of such files and none of them is there, `recover.sh` stops before the site starts. If they are lost for good, for example because the only one was newer than the second copy, run it again with `--accept-missing-removals` and check by hand what was removed after the backup. When only some days are missing it goes on and names them. A backup from before the first removal cannot know it, so look for the folder yourself. The second copy can be a day old: check by hand what was removed on the last day.
5. From the folder of the release named in the settings file:

   ```bash
   MATLAO_BACKUP_PASSPHRASE_FILE=/etc/matlao/backup-passphrase bash scripts/recover.sh \
     --env-file /etc/matlao/production.env --project matlao-prod \
     --override ops/compose.production.yml /root/recovery/<name>.dump.gpg
   ```

   It ends with `RECOVERY DONE ... seconds=<n>`, or `RECOVERY STOPPED while ...`. After a stop, find the cause, and remove only what this run made on this new server before trying again.
6. Compare the counts it prints with what you expect, look at the site, and run the smoke check. Then open the address and start the worker (`--compose up -d worker`).
7. Look for payments made after the backup at Medusa and Paystack, and for uploads with no record.
8. Only now switch on the backup and file copy timers. Earlier, the newest backup would be a copy of an empty database.

### Rebuilding matlao.com on its split servers

`recover.sh` puts everything on one server. matlao.com has three ([own servers](../PRODUCTION-SPLIT.md)), so there the same is done by hand, in this order. INFERRED from the move of 29 December 2026, which put a backup back the same way; **the whole of it was never practised.** It needs the owner's yes.

**Only the app or the workers server is lost: put no backup in.** The database is good, and an older backup would take its place. Leave the numbered steps out and make that one server again with the same private address (sections 1 to 3 of the operator page), after the lost one is deleted or off for good, so that there are never two workers. Then:

- **Workers:** put the passphrase file there, deploy workers with `MATLAO_WORKERS=1`, run the schedule "Matlao backup" and check that both schedules are on.
- **App:** run the schedule "Matlao backup", deploy app, and only then point matlao.com and www to it in Cloudflare.
- **Both:** give the new outgoing address privately to the CETECH Medusa team.

**The database is lost or damaged,** alone or together with another server: follow these steps.

1. Note the name of the newest good backup and keep a second copy. It is encrypted in the bucket's folder `daily`, and unencrypted on the workers server in `/opt/matlao-prod/backups` (every hour of two days, then the first of each six hours, up to 14 days). Check it with its `.sha256` before moving or opening it. An encrypted one is opened with `gpg --batch --pinentry-mode loopback --passphrase-file /etc/matlao/backup-passphrase --decrypt --output <name>.dump <name>.dump.gpg`. The servers cannot sign in to each other: copy the opened file to the database server with `scp` through the operator's computer, readable only by root, and compare its `sha256sum` there. It holds members' data, so delete it on the computer at once. If the workers server is lost too, the owner has the passphrase, and the backup from the bucket is opened after step 3.
2. **Nothing may use the database meanwhile.** In Dokploy switch both backup schedules off, set `MATLAO_WORKERS=0` and deploy workers. On the app server remove the running app, because it would find the new database by itself and open the site too early:

   ```bash
   for s in api web; do docker rm -f $(docker ps -aq --filter label=com.docker.compose.service=$s); done
   ```
3. Make a lost server again with the **same private address** (sections 1 to 3 of the operator page). Then make the folders and settings that the later steps need, in this order and only for what is new:
   - **Database server:** deploy the part database, which makes an empty one.
   - **Workers server:** put the passphrase file there, and deploy workers with `MATLAO_WORKERS=0`.
   - **App server:** deploy app once **while the new database is still empty**, then remove its containers again with the lines of step 2. Cloudflare must not point to this server yet.
4. On the database server put the backup in with step 3 of [section 5](../PRODUCTION-SPLIT.md#5-move-matlaocom-owner-yes-in-typed-words). A database that is still there but damaged must not be called `matlao_empty` as in those lines, because that one is deleted later. Rename it to `matlao_damaged`, and keep it until the owner says it may go.
5. If the file bucket is lost too, bring the files back first, as in step 4 of the list above.
6. On the app server, bring the database up to the release and set its rights:

   ```bash
   cd /etc/dokploy/compose/<name of the app service>/code
   docker compose --env-file ops/split/base.env --env-file ops/.env run --rm migrate
   ```
7. Take away again what was removed after the backup, with the commands [below](#after-any-restore-what-was-removed-stays-removed).
8. Compare the counts, run the schedule "Matlao backup" once by hand, and deploy app. If the app server is new, point matlao.com and www to it in Cloudflare. That opens the site. Delete the opened backup on the database server, and wherever else it was opened.
9. If the app or workers server is new, give its new outgoing address privately to the CETECH Medusa team. Look for payments made after the backup at Medusa and Paystack, and for uploads with no record. Then set `MATLAO_WORKERS=1`, deploy workers, and switch both schedules on.

### After any restore: what was removed stays removed

A backup is a copy of an earlier moment. Put back, it shows posts, comments, reviews and accounts that were removed later, and it forgets that a member cancelled the deletion of an account. It also shows again what was made private or hidden later: posts, collections and files, profiles, deactivated and suspended accounts, and products staff hid from the shop. So the worker copies every removal, within about a minute, to `removals/<site address>/<day>.json` in the private file storage. The files hold ids, states, times, whether a deleted member gave up wallet money (never how much), and the code of a hidden shop product or owner: no names, no text, no reasons and no share links. For a block or a person taken off a share list that is the ids of both.

`recover.sh` does this by itself, before the site starts, and stops when it fails; do not pass `--skip-removals` for a real recovery. After any other kind of restore do it by hand.

With the restored database running and **the old server's worker stopped for good** (`docker update --restart=no` and then `docker stop` on its container; otherwise it starts again with Docker):

```bash
# matlao.com, on the workers server, with MATLAO_WORKERS=0 deployed
cd /etc/dokploy/compose/<name of the workers service>/code
docker compose --env-file ops/split/base.env --env-file ops/.env run --rm --no-deps worker node dist/removals.js --check
docker compose --env-file ops/split/base.env --env-file ops/.env run --rm --no-deps worker node dist/removals.js
```

(On a single server that the release script manages: `matlao-deploy-production --yes-production --compose run --rm --no-deps worker node dist/removals.js`, with and without `--check`.)

The first only counts. The second removes the same things again and must end with `REMOVALS UP TO DATE` and `failed=0`. Do not open the site before that. `NOT CHECKED` means the storage could not be read: open nothing, fix the storage settings and run it again.

- **If it is forgotten, the worker does the same when it starts,** and also when a database is put back under a running worker. It sends an alert. But the site may show removed things until it is done, and a bio that a member writes in those minutes can be cleared again, and a setting changed in those minutes counts as the newer choice, so run the command first.
- **A member who asks for deletion on the restored copy and then keeps the account,** before the command has run, keeps the account. Posts, comments and files that an earlier deletion had already removed stay removed.
- **Nobody's account is deleted while the files cannot be read.** Deletions wait and are done later. After ten failed minutes there is an alert.
- **A deleted member who gave up wallet money** (M-203): the money that the backup shows is booked out again. A new `forfeit` line in the ledger after a restore is that.
- **Not covered, do these by hand:** removals in the last minute or so before the server was lost; a photo or bio that was changed or taken away on its own (a profile cleared of both is covered); a name or @handle that was changed; a WhatsApp number that a member removed or changed, in the account or on an order (M-178); corrected captions and articles; products and services taken off a post; Promote campaigns, sponsorships and featured members that were stopped (check Admin › Ads, Promote and Featured before opening the site); anything staff erased by hand on request (repeat it from the request).
- **A backup from before this record existed** (made before migration 0125 ran) is covered for what was gone when it ran. Reviews that members deleted, blocks they undid and profiles that were cleared between that backup and the migration left no trace. For private and hidden things the same holds for migration 0126, except that people taken off a share list and links that were replaced before it ran are not known.
- **Something put back or opened after the backup** (a hidden post that staff showed again, a post made public, an account that came back) stays as the backup has it. If it is hidden there, staff or the member open it again.
- **Members may have to share some things again.** Something that was shared with chosen people after the backup starts with an empty list, and something that got a new link gets another new one, because lists and links are not in the files. Someone who was added to a list after the backup, or taken off and put back, is not on it. Whether posts follow their collection, and files their post, stays as the backup has it if that was switched on later; choosing "apply to everything" again sets it.
- **Reasons are not in the files.** An account that staff deactivated and a product they hid say that the first reason is not known. Correct them from staff's own notes if needed.
- **Practising:** use a machine without the production storage settings. A worker there would act on the real files.
- **Do not delete the `removals/` files** while a backup from before their day still exists. Nothing deletes them by itself.

## Afterwards

Within two days, without blame: what happened, how people were affected, how it was noticed, the cause if it is known, what was done, and what will stop it next time. Add a [lesson](../retrospective/LESSONS_LEARNED.md) if it teaches one, a row in the [history](../retrospective/PROJECT_HISTORY.md), and update the [risks](RISKS.md).

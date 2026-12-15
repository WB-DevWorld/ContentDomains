# Matlao staging setup record — begun 9 December 2026

## Latest follow-up: public profile and collections, 11 December 2026

Observed about 13:03–13:40 UTC on staging `49.12.212.170`. Production was not
contacted. API, worker and web are the same source
`3b7a9d77e056e5e4be8b988433585162644f1bf5` on `feat/production-foundation`,
pull request 1. That source passed
[CI run 48784054626](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48784054626).
The image-publish job did not run because this branch is not `main`. Source,
CI and the deployed images are separate facts.

| Component | Digest | Image ID |
| --- | --- | --- |
| API and worker | `127.0.0.1:5000/matlao-api@sha256:da1966fcf73f5a0d0b1b5d9c1a626518b62c8d349374936adc6f3930b195e80a` | `sha256:2184e747a27516833bfc18c6e2087bac4f47deb133ef16a38559b4d215487822` |
| Web | `127.0.0.1:5000/matlao-web@sha256:cd7a654c514266222b07c40ebd84e3d288741f216a3dd7dbc99124bb4d4c538b` | `sha256:b2dceaed10b50325e72271970905496d2eb5f1d870f5b2f4035fec4b73353231` |

Readiness reports revision `3b7a9d77e056e5e4be8b988433585162644f1bf5`.
`ACCESSLOBBY_SESSION_RENEWAL_ENABLED` remains `false`. `AUTH_MODE` remains
`accesslobby`. Volume `matlao_postgres_data` stayed mounted. Compose recreated
the Postgres container; the named volume and the row counts did not change.
Tunnel `8e1f15a820f5` was not recreated; it has been up since
`2026-12-09T18:27:48Z`.

Migration `0010_account_profiles.sql` applied with checksum
`96ead271e10e10477b2c6fe5f7236c8adbe00e9e55bff7c6d9d78928a873f6da`. Checksums
`0001` through `0009` are unchanged. After deploy the database still held 1
post, 1 published, 4 media files, 0 drafts and 0 saves. Post
`92be9097-34dc-4b5c-afd3-44fa697dba69` remains the published Hair post at Osu
(`f446dea4-cbce-46b9-838b-7a5d798bb552`). Collection
`ff359c81-c804-468d-8695-ce5f9fdfcf2d` is still Braided Hair Ideas. Account
`9892aed1-19a4-4db1-81f2-2581f0753931` is still InHouse User, personal, Free.

Application rollback is `/opt/matlao/rollback/pre-profile-20261211T130343Z`.
Its dump is `/opt/matlao/backups/matlao-20261211T130343Z.dump`, sha256
`688ce33b819c154b8c5112e9f0a3101a0d9c36be456c481b9b73ff7bafc8f6cb`. Do not
restore that dump over the live database. The previous Explore pins remain in
the earlier section below.

The protected browser was already signed in as InHouse User. No password was
typed, nobody signed out, and no second AccessLobby person was created.

| Check | Result |
| --- | --- |
| Explore still opens the Hair post | PASS. It links to the profile and to Braided Hair Ideas. |
| Owner portfolio at 1440×900, 834×1112 and 390×844 | PASS for this account. Initials `IU`, display name InHouse User, no handle, 0 followers, 0 following, 1 collection, 1 post, “Posts from Osu, Ghana”, Edit profile, and Account settings. The cover decoded at 1122×1402. At 390 the album box was 358×354. |
| Collection at the same three sizes | PASS for this one post. “Published by InHouse User”. No credited-creator line. 1440 used three columns of about 303px. 834 used three columns of about 254px. 390 used one column of 358px. The photo decoded at 1122×1402. |
| Like and save stay on server state | PASS, then restored. Like became pressed and was released. Save became pressed and was released. The comment count stayed at the existing 1. No new comment was posted. |
| Owner editor | OPENED AND CLOSED. The handle field was empty. Biography copy said bios are available with Plus and above. Portrait choices were Initials, the Hair image `b6fe67f5-f6f2-4428-bc41-c776b8e395b8`, and `staging-check.jpg` `d14244fb-dc59-4311-9beb-86d62a3a8921`. Nothing was saved, so the public profile is unchanged. |
| Guest and a second viewer on the live site | NOT RUN. A request without the Access cookie received the Cloudflare Access sign-in page, which is not a guest profile. Guest, blocked, empty, handle and biography behaviour was proven on the disposable fixture and the API tests, not on this account. |
| Show more on staging | NOT AVAILABLE. There is one collection and one published post. Cursor paging was proven on the disposable database. |

Screenshots of this journey are local only:
`profile-staging-owner-1440.png`, `profile-staging-owner-834.png`,
`profile-staging-owner-390.png`, `collection-staging-owner-1440.png`,
`collection-staging-owner-834.png`, `collection-staging-owner-390.png`,
and `profile-staging-editor-1440.png`.

This profile is not v10-complete. The live Free account has initials and no
saved handle or public biography. There is no separate credited-creator field.
Shop, style classification, waveform and data-saver renditions are not part of
this release. Saved presentation and post detail are the next separate slices.
The application as a whole is not v10-complete.

## Earlier follow-up: Explore grid, 11 December 2026

Observed about 11:45–11:52 UTC on staging `49.12.212.170`. Production was not
contacted. The API and worker run source
`d1468d489a903305639e3df7d6a426add792f1b3`. That source passed
[CI run 48775327134](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48775327134),
including the PostgreSQL migration and grant checks. The image-publish job did
not run because this branch is not `main`.

The web image is the later source
`20c6bb8a0bb42c5ac2e105df7bbb3aa29e647006`. It passed
[CI run 48776394027](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48776394027).
Readiness still reports the API revision
`d1468d489a903305639e3df7d6a426add792f1b3`. Source, CI and the two deployed
images are separate facts. The web-only update did not recreate the API,
worker, database or tunnel.

| Component | Digest | Image ID |
| --- | --- | --- |
| API and worker | `127.0.0.1:5000/matlao-api@sha256:86ed4b42d1770e3ef524de55d5d45540184466f6e7c343bf9837255cbd7fefc7` | `sha256:47d027ffd3aac3047d0f11d47024c5a72c0353d85d891e8ed48b5d434123be0b` |
| Web | `127.0.0.1:5000/matlao-web@sha256:a7d905498770c3c90c91625b68fb39318a69d69425be60f065b4e490dcc4b4e7` | `sha256:2ef78cee41e7843793af6c257e3ba2136a9dadb84eb20794a29122d137d6224b` |

`ACCESSLOBBY_SESSION_RENEWAL_ENABLED` remains `false`. `AUTH_MODE` remains
`accesslobby`. Volume `matlao_postgres_data` stayed mounted. Tunnel
`8e1f15a820f5` was not recreated; it has been up since `2026-12-09T18:27:48Z`.
Migration checksums `0001` through `0009` are unchanged. The migrate container
for the API release exited 0. After the member checks the database held 1
published post, 4 media files, 0 drafts and 0 saves. Post
`92be9097-34dc-4b5c-afd3-44fa697dba69` remains the published Hair post at Osu.

Application rollback for the API release is
`/opt/matlao/rollback/pre-explore-20261211T114521Z`. Its dump is
`/opt/matlao/backups/matlao-20261211T114521Z.dump`, sha256
`3d75b7a3133b91ab5c47159880a0c00391c054644c026f48e603964d6f64d38e`. Do not
restore that dump over the live database. The web-only rollback copy is
`/opt/matlao/rollback/pre-web-20c6bb8-20261211T115109Z`.

The existing InHouse User member completed the Studio draft checks in the
protected browser. No second AccessLobby person was used.

| Step | Result |
| --- | --- |
| 1. Unsent draft from owned library media | PASS. `staging-check.jpg` and `staging-narration.wav` were selected. No new upload. Rights stayed unchecked and Submit stayed disabled. |
| 2. Acknowledged server persistence | PASS. The account row reached the saved caption and private note. Posts stayed 1 and media stayed 4. |
| 3. Reload restores the draft | PASS. Caption, private note, selected files, collection and Osu returned. Rights returned unchecked. The Free plan has no private-narration control, so visibility stayed public. |
| 4. Leave and return | PASS. Library still listed all four files. Studio restored the same draft. |
| 5. Session expiry and same-account recovery | FAIL on `267e79c`, then fixed. The open form was kept and the same account signed in again, but the first release called the unchanged server draft a change from another tab. Commit `570ff00` recognizes a matching draft. That fix is in the deployed web. |
| 6. Two tabs | PASS. The second tab saved a new caption. Keep this tab kept the first caption and then showed the real conflict. Use the saved draft adopted the server copy. |
| 7. Discard | PASS. The form cleared. Library media remained. A reload stayed empty. |
| 8. A previous save must not recreate a discarded draft | FAIL on the first web, then fixed. A preserved tab later inserted a new row. Commit `20c6bb8` blocks that insert. The leftover row was discarded on the updated web and did not return. |
| 9. No accidental publication or quota copy | PASS. Submit was never used. Posts stayed 1 and media stayed 4. |

Explore was checked on the protected site as a guest and as the same member.
The default Hair page shows the published post without a search. The photo
decoded at 1122×1402. The tile was 361×452 at 1440×900, 253×316 at 834×1112
and 173×217 at 390×844, each at 4/5. A nonsense query and the Nails domain
returned no posts. Searching Osu returned the Hair post. The guest save link
returned to `/explore/?q=Osu`. The signed-in save persisted after reload and
was then removed, leaving `post_saves` empty. There is only one published post,
so Show more was not available on staging. Continuation, blocked accounts and
unpublished posts were proven on the disposable database. Style choices do not
filter posts.

This is not a v10-complete application. Public profile layout, collection
covers, Saved presentation, post detail, Library organization and the stepped
creation flow remain open.

## Earlier follow-up: first v10 repair 267e79c

Observed 11 December 2026, about 10:51–11:05 UTC, on staging `49.12.212.170`.
Production was not contacted. That release ran
`267e79ce24dd512998ac789492a73f77e05f46e1`. It passed
[CI run 48766856653](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48766856653),
including the PostgreSQL migration and grant checks. The image-publish job did
not run because this branch is not `main`. A later documentation commit is not
this deployed source.

| Component | Digest | Image ID |
| --- | --- | --- |
| API and worker | `127.0.0.1:5000/matlao-api@sha256:92bd927b3311a225cb3610484596cd25b1c74f646df61eabe5f42e4a27e660cb` | `sha256:04fac113b707cf4b55a494d18ec491b7fddbf29e383468ac03ac115f69b6a428` |
| Web | `127.0.0.1:5000/matlao-web@sha256:faa98ab7d39c2e597d52009e464f00afeb649ce95fbbdad41d1b979a9b9ebe5f` | `sha256:dade67a73007ebdc003fc45e65316214f7a77c35335ecee02d327ee8c0cdddb4` |

Readiness returned that revision. `ACCESSLOBBY_SESSION_RENEWAL_ENABLED` remains
`false`. `AUTH_MODE` remains `accesslobby`. `traefik.enable` remains false. The
API alias on `matlao_internal` is still `matlao-api`. The web origin is
`http://matlao-api:3001`. Volume `matlao_postgres_data` stayed mounted. The
tunnel container `8e1f15a820f5` was not recreated; it has been up since
`2026-12-09T18:27:48Z`. No host port was added.

`0009_post_drafts.sql` applied with checksum
`27c4b2129f8d816a2de3bf3fa423ceb981972d9f98a9e4b506804f664d7fe15f`. The first
eight checksums are unchanged. The migrate container exited 0. Runtime
`SELECT`, `INSERT`, `UPDATE` and `DELETE` are granted on `post_drafts`. Runtime
insert on `schema_migrations`, update on `staff_roles` and delete on
`audit_events` remain denied. Counts stayed 1 account, 1 post, 1 collection,
1 place and 4 media. `post_drafts` is empty. Post
`92be9097-34dc-4b5c-afd3-44fa697dba69` remains published.

Before the env change, an isolated restore of the pre-change dump accepted
`0009`, kept the first eight checksums, and the previous API image became ready
on that upgraded schema with revision `93915bb`. That disposable database was
removed.

Application rollback is
`/opt/matlao/rollback/pre-repair1-20261211T105139ZZ`. It keeps the previous env,
compose files, web digest `fdc6216e…` and API digest `fef982ae…`. The pre-change
dump is `/opt/matlao/backups/matlao-20261211T105139Z.dump`, sha256
`053754a79c67504e0ab369cb5eba4c6430ad40d93357631318de6c703f699462`. Do not
restore that dump over the live database. Keep `0009` and any draft rows if the
application is rolled back.

A guest browser session, already through the existing Access gate, stayed a
guest. Saved with `?q=braids#kept` put that query and fragment on both Sign in
and Create an account links. Activity, Studio, Library and Profile client
navigation updated both link pairs. Back returned to Library and Forward
returned to Profile with the links following the route. Profile with no `next`
returns to `/me/`. A supplied next of `/activity/?tab=reports#done` is kept on
the welcome links. A next of `/api/auth/login` is replaced with `/` on the
welcome links. The shell links return to the current profile URL.

The existing Hair card was measured in the live browser, not a fixture. At
1440×900 the photo frame was 610×470 and the decoded image was 1122×1402. At
834×1112 the frame was 616×555. At 390×844 the frame was 372×412. The creator
header is above the photo, the voice note sits on the photo, and the actions
and caption follow it. The photo button uses a zoom cursor and a visible focus
outline. Data Saver remains disabled and says smaller photos are not available.
No screen is v10-complete.

At the time of the `267e79c` release, this browser had not yet run the member
draft journey. The later section records that journey. A second AccessLobby
person was not used.

## Prior follow-up: social release 93915bb

Observed 10 December 2026, about 17:31–17:40 UTC, on staging `49.12.212.170`.
Production was not contacted. The running source is
`93915bba0789ccd864d8064662400b7ddfe06d6e`, which includes implementation
`e48a062e7e2efcade116259f3b187f3f0e734a5a` and record
`72dcb455ba2f185f6f581c9449508b80eed8466d`. It passed
[CI run 48603883773](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48603883773).
CI run 48592417802 covers `919bcee` only.

| Component | Digest | Image ID |
| --- | --- | --- |
| API and worker | `127.0.0.1:5000/matlao-api@sha256:fef982aeb332cb42c7581a6db2108e4a9f759f0c6b469176acbfbe905a988d41` | `sha256:90ebd0259f20b85283b56752932cdcb89a11a8ea4935c506c0e8672e9d789b29` |
| Web | `127.0.0.1:5000/matlao-web@sha256:fdc6216e17d17b88e04fd1db3c810abb3030d7fbbbbfe425a705ccc90530e53a` | `sha256:3be1cec59cfdfe353380eed46843872062f10677b9c30add8d2926009a19ea98` |

Readiness returned that revision. `ACCESSLOBBY_SESSION_RENEWAL_ENABLED` remains
`false`. `traefik.enable` remains false. The API alias on `matlao_internal` is
still `matlao-api`. The web origin is `http://matlao-api:3001`. Volume
`matlao_postgres_data` stayed mounted. The tunnel container was not recreated.
No host port was added.

`0008_social.sql` applied with checksum
`52ecbc929fd04392eae7f38274ef4bad609283637f84f4373112e8b2e55b580b`. The first
seven checksums are unchanged. The migrate container exited 0. Runtime inserts
into `account_follows`, `post_likes`, `post_saves` and `account_follow_grace`
were rolled back empty. Counts stayed 1 account, 1 post, 1 collection, 1 place
and 4 media. Post `92be9097-34dc-4b5c-afd3-44fa697dba69` remains published Hair
at Osu.

Before the env change, an isolated restore of the pre-change dump accepted
`0008`, kept the first seven checksums, and the previous API image became ready
on that upgraded schema. That disposable database was removed.

Application rollback is
`/opt/matlao/rollback/pre-social-20261210T173113ZZ`. It keeps the previous env,
compose files, web digest `c71da0e1…` and API digest `f3a35126…`. The pre-change
dump is `/opt/matlao/backups/matlao-20261210T173113Z.dump`, sha256
`490078e3ac595ee232e39d56fe128f9d900e66b3df91103a4eccf29e20f5ee65`. Do not
restore that dump over the live database. Keep `0008` and any new social rows
if the application is rolled back.

A guest browser session, already through the existing Access gate, saw the Hair
post in For you and Surprise me, an empty Following feed, the 1122×1402 image
from the existing media route, and the 2:18 public narration. The post page
showed the same photo and Osu. Like opened the AccessLobby sign-in page and
wrote nothing. Saved asked the guest to sign in. There is one published post,
so another page was not available. Likes, saves, comments and follows remain
zero.

Member likes, private saves, comments, follow refusal, sign-in recovery and a
second AccessLobby person were not run.

## Prior follow-up: first Hair post published; encrypted recovery drilled

Observed 10 December 2026, about 14:01–14:25 UTC. The editorial web image from
the previous section stayed in place. API and worker stayed on the accepted
repair image. Renewal stayed false. No migration, volume, tunnel, private route,
authentication key, realm setting or B2 bucket change was made. Production was
not changed.

The owner-approved Hair files were uploaded once through the signed-in Library.
Worker processing set readiness and metadata; those values were not written by
hand. The earlier image and narration stayed ready.

| Item | Result |
| --- | --- |
| Image | `b6fe67f5-f6f2-4428-bc41-c776b8e395b8`, 1122×1402, 2,493,707 bytes, ready; job `7051775f-e077-4658-ac0b-c1edb82ae988` |
| Narration | `665c9493-3090-4d0e-8f1d-84b90ce2a601`, 6,641,292 bytes, decoded 138.359333 seconds, ready; job `5aa8095e-9a48-476a-bf51-ba695c3d21f2` |
| Collection | `ff359c81-c804-468d-8695-ce5f9fdfcf2d`, Braided Hair Ideas |
| Place request | `04e7d8f0-7b1a-4112-8741-2f82abc4ac02`, Osu, Accra, Greater Accra, GH |
| Approved place | `f446dea4-cbce-46b9-838b-7a5d798bb552`, suburb, fine, staff review; review `edc28f83-e202-4ae5-8a26-0db88a3f1821` |
| Post | `92be9097-34dc-4b5c-afd3-44fa697dba69`, Hair, public narration, version 2, published |
| Review | `c0e735f4-71ab-43ba-bc74-6d9247463758`, 381 words, human_reviewed, reviewer identity `717525aa-1b8c-44cb-bb20-3c49200b4d63` |
| Notification | `8f8368f5-874e-43ec-a407-0d210483f8ec`, “Your post is live” |
| Public URL | `https://staging.matlao.com/post/?id=92be9097-34dc-4b5c-afd3-44fa697dba69` |

The place evidence used the Korle Klottey page
`https://kokma.gov.gh/news/2025/public_lands.html`, which lists Osu among the
municipality’s suburbs, and the Local Government Service directory
`https://lgs.gov.gh/greater-accra/`, which lists Osu as the municipal capital.
The post is a discovery association. It does not say the image was photographed
there or that a provider operates there.

Before approval the public feed had no posts. After publication it showed the
caption, image and public narration. Playback changed from play to pause. The
expanded transcript and reviewed article were present. The private supporting
context did not appear in that feed. The owner’s own post page still has the
private section. A second person is still required to prove that page hides it
from someone else. Staging remains behind Cloudflare Access.

One live editorial expiry was observed separately from the local fixture tests.
With the transcript and article unsent, the review tab reached “Sign in again to
continue” and hid the private review material. After same-account session
`22e9441b-f0bb-413d-9b39-bd93367485f4`, both drafts were still 2,289 characters
and matched the submitted text. The attestations were still unchecked. They were
recorded only after the recovered recording was played and its rendition was
checked against the draft, and after the image was inspected. Publication used
the current version.

The coherent snapshot is `/opt/matlao/backups/20261210T1422ZZ`, cutoff
`2026-12-10T14:22:01Z`. Dump SHA-256
`722f8b3dcd43a8967465c5ba400fe78e9977e321fd6ef82c4a4a0a1e4d2a00d7`. The encrypted
bundle SHA-256 is
`db14147d5e104019bc88a83aed8523739569afaf3dc2a7f9a878cd2876143f0e`. An off-host
copy decrypted to the same archive and dump hashes; a wrong key was refused.
Recovered original audio measured 81.908345 and 138.359333 seconds. The isolated
drill rebuilt migrator and runtime ownership, restored seven migrations, one
published post and four media rows, denied runtime schema, staff, migration,
audit and role changes, remapped three version pins only in the disposable
database, revoked its copied sessions and cleared its OIDC states. The live
version pins and published post were unchanged. The drill container, volume and
network were removed. The correct authentication key unsealed one recovered
access-token field; a wrong key and a wrong purpose failed. No token was printed
and AccessLobby was not called. This was not an application rollback.

No second verified AccessLobby identity was available, so different-person
recovery, foreign media denial, private-review denial and an enquiry or report
from another member were not run. Self-service registration remains separate.
Online renewal remains off.

## Prior follow-up: editorial web deployed; Hair upload not started

Observed 10 December 2026, about 13:52 UTC. Source
`bb777a8742c6b04f195d62a2d09a4a3dc5aa7022` passed CI run
[48557403885](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48557403885)
for verify, API container and web container; publication was skipped. Only the
staging web container was replaced.

| Component | State |
| --- | --- |
| Web | `127.0.0.1:5000/matlao-web@sha256:c71da0e1621c32dae40071efe01a25d28ba9e4cd526d737555e48f7ac9641194`, image `sha256:a82f3629608021f7b086151e3adc0382bda7335930ae51c76be859630642a2e3` |
| API and worker | Unchanged `127.0.0.1:5000/matlao-api@sha256:f3a351262f4538678e8216edd091b0e7e6ec1cba0bc825a4cad0dd4e1f21267b` |
| API revision | `6e29986e2af70cf79e9477b2a13022bb09617c90` |
| Renewal | `false` |
| Rollback | `/opt/matlao/rollback/pre-editorial-web-20261210T1352Z`, previous web `sha256:e2ef82033e4b743c790a09976023eb62ea977637c149729a09aa0bac48d01e14` |

The web container became healthy, no host ports were added, and public requests
still redirect to Cloudflare Access. The seven migrations, database volume,
authentication key, tunnel, private route and B2 bucket were not changed.
Production was not changed.

The supplied Hair package checksums matched, and the local PNG and WAV match the
expected dimensions, byte counts and 138.359333-second duration. Those files have
not been uploaded. The signed-in Library did not open a file dialog for the
automated click, so the browser upload, Osu approval, post and publication are
not done. The earlier ready image and narration remain the only media rows.

## Prior follow-up: narration ready; renewal remains off

Observed on staging 10 December 2026, about 11:44–12:15 UTC. The repair source
`6e29986e2af70cf79e9477b2a13022bb09617c90` is deployed as matching API/worker and
web images. CI run [48454054097](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48454054097)
passed on that commit. Earlier image-only and pre-repair statements below are
chronology.

| Component | Digest | Image ID |
| --- | --- | --- |
| API and worker | `127.0.0.1:5000/matlao-api@sha256:f3a351262f4538678e8216edd091b0e7e6ec1cba0bc825a4cad0dd4e1f21267b` | `sha256:58ac95cad4e0b1c8d0fe39ba250e31de813c36b70db0e8e62e1c389aef7b0b5c` |
| Web | `127.0.0.1:5000/matlao-web@sha256:e2ef82033e4b743c790a09976023eb62ea977637c149729a09aa0bac48d01e14` | `sha256:1ec8e73e05d6b2d5eb74261f7ade1359eeeb1078041cfa94305a334171ecc3cc` |

Readiness returned the source revision. `ACCESSLOBBY_SESSION_RENEWAL_ENABLED` is
`false`. No host port was published for the API, web, or database. The tunnel,
private `matlao-api` route, database volume, authentication key and B2 bucket
stayed in place. Public requests still redirect to the Cloudflare Access login
host. Production was not changed.

Applied migrations, with the prior five checksums unchanged:

- `0006_auth_renewal.sql` `f94bee06bdaa6f4a2b2e846ece40d5cb43dacf4cf47ca7c6bd2bc9b5972998c3`
- `0007_media_upload_requests.sql` `090da7d3aa410e3f23c1660390cf3f008b3275b45a28773a208e8d313b1d1165`

The same narration asset `5db103a7-38a4-42c0-8ed4-d5ebb2945276` reached ready.
Decoded duration is 81.908345 seconds. Its one process-media job
`03f18c47-d311-49cc-94a4-88105de6eb74` completed on the first attempt. The ready
image `d14244fb-dc59-4311-9beb-86d62a3a8921` and its completed job
`85f713ea-ca30-4f86-862d-9d953e5d5721` remain. The account still has two media
rows and 3,627,820 stored bytes, one processing job per asset. Library showed
the narration Ready at 82 seconds, and its control changed from play to pause.

One Studio tab kept an unsent caption across the five-minute expiry, showed the
same-account sign-in recovery, and restored that caption after a new session for
the only account. A second verified identity was not available, so different-account
isolation is not accepted. The shared realm does not revoke refresh tokens on use
(`revokeRefreshToken` false, access-token lifespan 300 seconds). No disposable
refresh credential was replayed. Online renewal stays disabled.

The admitted member now has the moderator role through the audited grant command.
The account page showed Editorial review and publication. There is still no
collection, place, place request, or post. Publication remains blocked on one
genuine fine locality and a grounded article. Do not invent either.

Current application rollback is `/opt/matlao/rollback/pre-repair-20261210T1152Z`,
containing the protected environment, Compose file and routing override from
before this cutover. Its previous pins are API
`127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032`
and web
`127.0.0.1:5000/matlao-web@sha256:1a02218f803b688b47acecd1ac74bac544e1bc092b9cacbcdf6c07641d1d8e0c`.
Do not reverse the two additive migrations as rollback. Stop new upload recovery
before returning to the older API, and keep the worker on a build that understands
stored object versions. The renewal flag can be left false independently. The
00:11 web snapshot remains the prior web-only pair, not this repair's rollback.

This is the accessible, nonsecret operational record for the current staging work.
It records configuration, evidence, recovery references and remaining acceptance.
It is not proof that every listed setting or journey has been independently checked.
The date identifies this record; no additional live observation time is asserted.

## 1. Scope and evidence

- Current instruction: continue from the accepted session checks and 10 December web release into real media/publication acceptance.
- Frontend exclusion applied only to the earlier task. Bounded v10 integration may proceed
  in parallel under [PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md).
- This record itself makes no application, production or live configuration changes.
- **Repository verified:** latest source/CI facts checked through GitHub; no live server/browser recheck is implied.
- **Operator reported:** server, provider-console and browser observations supplied by Cursor.
- **Pending:** not yet accepted through the deployed environment; configuration presence is insufficient.
- Record actual UTC observation times and evidence references when Cursor completes each check.

| Item | Recorded value | Evidence |
| --- | --- | --- |
| Repository | `WB-DevWorld/ContentDomains` | Repository verified |
| Branch | `feat/production-foundation` | Repository verified |
| PR | [#1](https://github.com/WB-DevWorld/ContentDomains/pull/1) | Repository verified |
| Deployed web source | `84c3393c8bcb7bd5f7a388a5af726a301977569a` | Source/CI repository verified; image deployment operator reported on 10 December |
| CI | [48432276214](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48432276214) | Runs on exact commit `84c3393`; verify and both container jobs succeeded; publish skipped |
| Connected shell slice | `06d3821e7ef9e94c670483bba24d3207f937f6b2` | Included in deployed 84c3393; v7 mark/v10 colours |
| Documentation baseline for this update | `bc8a3d7e618922a6ccfd8a1ae7e2b0294c09289d` | Documentation-only; CI [48436051248](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48436051248) passed verify/containers, publish skipped; not the web binary's source |
| Staging SSH | `ssh -i ~/.ssh/hetzner-FLAIROC root@49.12.212.170` | Owner correction, 9 December 2026; connection not re-tested for this documentation update |
| Production SSH | `ssh -i ~/.ssh/prod-hetzner-server root@49.13.152.39` | Owner correction, 9 December 2026; no qualified Matlao deployment reported |
| Staging hostname | `staging.matlao.com` | Intended application origin |
| Staging shop | `staging-headless.matlao.com` | Existing service; preserve |
| Production shop | `headless.matlao.com` | Existing service; preserve |

Both CI runs skipped publication. The later operator-built web image from 84c3393
was separately deployed to staging; see section 2. Do not substitute the docs-only
repository head for either deployed component's source. Earlier local-check sections
below describe their observation time, before the 10 December web cutover.

### Committed media slice and local browser evidence

The media slice is committed at 3dff8641a62d9d7aca40483ed0fcf151449a677d on PR #1.
The exact source and its successful CI run 48424822399 were independently checked
through GitHub. Browser observations below are operator-reported and were not repeated by
this documentation update. No new web image has been deployed.

The feed renders the first visual item; the post gallery selects among image and
video items in the received order.
Audio attached in the media array stays out of the visual gallery. Numbered links
say Photo or Video and share one visual index. One `photo` or legacy `angle` value
selects an item. A missing, repeated, or conflicting value stays on the first item.
Public narration stays a separate player and transcript. A guest projection does
not include a private narration or private context.

After 22:45 UTC on 9 December 2026 this was checked in a local connected dev server.
A temporary read-only API on 127.0.0.1:4011 returned 401 from `/api/auth/me`,
contract-shaped published posts, empty comments and attachments, and local test
media. Other methods returned 405. Nothing was written to the staging database.
The operator reports that the temporary fixture service has been stopped.

The first gallery image was the first visual item. Photo 2 showed the second image.
Video 3 played through its controls. Photo 4 showed the preparation placeholder.
Conflicting and out-of-range queries returned to Photo 1. Back and Forward restored
Photo 2 and then Photo 1. Tab and Enter selected Video 3. The public transcript
opened beside its own player, and the private-narration post had no player.
Desktop 1280, tablet 900, and phone 390 kept the controls available. At 390 the
row wrapped and each target was at least 44px. Sign in stayed visible. This is
local presentation evidence only. At that time staging web remained `b9b44bf`. No live upload,
ownership, or publication check was run.

### Committed social presentation and targeted local evidence

Social presentation is committed at a23c5ae1adccd20d19ab053ac176f56c0e1c5179. The
exact source and CI run 48428997653 were independently checked through GitHub.
Verify and both container jobs succeeded; publish skipped. No material regression
was found in the bounded source review; this is not independent browser acceptance.

Cursor reports a local connected check after 23:15 UTC the same day, covering only
the social follow-up. A known failed item now says “This file is unavailable.”;
pending/processing files still say “This file is being prepared.” The person,
media, public narration, report and conversation precede the article and offering
detail. The feed still says Latest posts. Its conversation link opens the real
post page; it does not jump to a dedicated comment fragment.

Private narration/context ownership guards remain unchanged. The fallback copy
handles known failure or missing/rejected sources; a later HTTP/decode failure on
an otherwise valid ready URL is not covered by this change. Cursor's reported
local browser check confirms the changed order/copy, not live storage, ownership
or publication. Staging images were not replaced.

### Studio submission copy, local check

Committed at 84c3393c8bcb7bd5f7a388a5af726a301977569a. Source and exact-commit CI
run 48432276214 were independently checked: verify and both containers succeeded;
publish skipped. The runtime diff is one sentence, alongside its contract test and
this record. No upload, authentication or deployment logic changed.

The connected Studio footer now says “Your post becomes public after our team
reviews and approves it.” It no longer says a post appears publicly once media
and narration checks finish. The worker still moves a validated submission to
needs_review; the processing and waiting-for-review messages are unchanged.
Upload, stop/retry, library reuse, separate narration, collection, fine locality,
private context and rights confirmation were not rebuilt.

A local connected check used a temporary read-only API on 127.0.0.1:4012 and
Next on 127.0.0.1:3013. The fixture returned one contract-shaped local session
and empty library and collection pages. GET /api/auth/me returned 200 from that
fixture; POST returned 405. Desktop and a 390-wide viewport both showed the new
sentence, the existing upload panel, a disabled submit control until the required
choices exist, and the library link. Opening the library kept the upload panel,
the empty-library state and the link back to create. This is local presentation
evidence for a fixture account, not staging admission, upload or publication.
The operator reports both temporary local servers have been stopped. Staging
images were not replaced.

### SSH access correction — 9 December 2026

The owner corrected both SSH users to root and supplied the distinct existing keys
shown above. This supersedes the earlier ubuntu targets and generic key examples.
The key paths refer to the operator's local device. No private-key contents were
read or copied, and neither host was accessed for this documentation correction.
Use [WINDOWS-SSH.md](WINDOWS-SSH.md) for the corresponding agent and alias setup.

## 2. Running release and routing

The table below is the pre-repair release. The current pins, migrations and
rollback are in the latest follow-up above. All host values in this section are
operator reported; this historical update did not inspect the host.

| Component | Source | Immutable manifest |
| --- | --- | --- |
| Web | `84c3393c8bcb7bd5f7a388a5af726a301977569a` | `127.0.0.1:5000/matlao-web@sha256:1a02218f803b688b47acecd1ac74bac544e1bc092b9cacbcdf6c07641d1d8e0c` |
| API / worker | `bddf1a900a6121f10f6a39c6b44415061f20fcfc` | `127.0.0.1:5000/matlao-api@sha256:e647224beb1df0404566a31ef53465ac6a93e3e5dd0dbb7765bea29228021032` |

- Current web image ID was not supplied; the manifest digest above is recorded. Historical b9b44bf image ID: `sha256:0df7e1860e5ff313fc1e15b6ae62d74cca7878ad91addcd6f36ec9fe49e7f433`.
- API image ID: `sha256:70293751da95432cf5e7d2804fd18a2b5a3787be9f2342af9a4f3c1891fcc5f2`.
- Compose project: `matlao`; source directory: `/opt/matlao/src`.
- Compose definition: `ops/compose.yml`; override: `/opt/matlao/staging/compose.routing.yml`.
- Protected environment: `/etc/matlao/staging.env`; database volume: `matlao_postgres_data`.
- Web uses `http://matlao-api:3001`; the alias belongs to Matlao's private network.
- Last reported private API address: `172.31.250.4`; this is an observation, not a fixed dependency.
- Connector joins only Matlao's private network; API and PostgreSQL have no host port publication.
- The old direct public Matlao Traefik route is disabled; direct Host/SNI probes returned 404.
- API and worker were earlier recreated for B2 settings. The later web-only cutover
  preserved their bddf1a9 artifacts, account/database, authentication key and route.
- API restart at 00:26 UTC on 10 December preserved signed-in Library access; see section 4.
- Readiness reported HTTP 200 and API revision `bddf1a9`; this endpoint checks database/migrations only.
- Prior reported migrations: `0001_foundation` through `0005_review`; record exact current readback.
- At 23:50 UTC the reported account count was zero. After the accepted 23:51 sign-in,
  the operator reported one personal Free account, owner membership and one active
  session. The older zero-account count is historical. Later repeat logins preserved
  that one account. The 10 December report states no media files or approved places;
  upload/review/publication have not started. No additional post/job count is asserted.

### Staging web cutover — 10 December 2026

The operator built the new web image from CI-passed 84c3393 and switched only the
web container. No host ports were added. The database/account, authentication key,
protected tunnel, private API route and unchanged API/worker were retained.
Before cutover Create still showed the older media-check-only publication copy.
After cutover a fresh login reached Create with human editorial approval stated,
and Library opened signed in with the upload panel and empty-library state.
These are operator-reported deployment/browser observations, not repeated here.
The exact cutover minute was not supplied; the pre-web snapshot is timestamped
00:11 UTC and the later API restart is recorded at 00:26 UTC.

The local registry binds to `127.0.0.1:5000`. Its staging image references are not
automatically available on production. Preserve service-name routing across restarts.

## 3. Protected tunnel ingress — reported accepted

| Resource | Latest operator-reported value |
| --- | --- |
| Connector | `cloudflared 2026.12.0`; image `cloudflare/cloudflared@sha256:cfe98613e211b393c5dd7dfd7adc4d302a16d87d7601b5f193edf343cc1e0254`; only `matlao_internal`; restart unless stopped |
| Tunnel | `7ae28ebe-d45f-4ae0-aada-2c169b7ee6eb` |
| Access application | `a7da0658-dc5e-41c4-acdb-9a4301634ab7` |
| Access policy | `59763e30-4309-452e-8cba-065da2bd83d8` |
| Team | `tight-boat-a90d`; previously activated Zero Trust Free plan |
| Approved testers | Exactly one; identity retained only in the protected operator record |
| DNS record | `82c5e4c58d882bd27e1d995e471169a2`; proxied CNAME `7ae28ebe-d45f-4ae0-aada-2c169b7ee6eb.cfargotunnel.com` |
| Origin enforcement | Access required, exact team and application AUD configured on connector |
| Shared Traefik | `3.6.7`; no verifier plugin installed; other routes preserved |

Reported browser/ingress results: trusted public HTTPS; approved tester reached the
feed; unauthenticated and forged-assertion public requests redirected to Access (302).
The callback gate preserved the query. Earlier callbacks correctly refused
unverified identities. The intended verified member's first successful admission
and local session were reported at 23:51 UTC; see section 4. Direct Host/SNI
requests returned 404. Both headless shops and
AccessLobby discovery returned 200. Unrelated `shop.matlao.com` remained 525 and is
outside this task; do not alter it to make the staging record appear uniformly green.

A forged assertion sent through Cloudflare does not prove direct connector rejection:
the edge may replace it. Missing, forged, expired and wrong-audience JWT tests at the
connector boundary remain unreported. Record those separately from public 302 results.

- [x] Record exact connector image digest, configuration/credential paths and restart policy. Credential file: `/etc/matlao/cloudflared.env` mode 600. Compose: `/opt/matlao/staging/compose.tunnel.yml`, project `matlao-tunnel`.
- [x] Capture exact CNAME target and effective Access-required/team/AUD readback safely. Read back at 18:27 UTC: `access.required=true`, team `tight-boat-a90d`, application AUD `65c414e4f9e7acbb01e3db2876111b0e76c1aed78d4f2fcdd04d5f81a7b2a5dd`.
- [ ] Record direct connector negative-token evidence without exposing JWTs or credentials.
- [x] Observe a real callback refusing an unverified identity without local creation.
- [x] First verified callback/admission/local account/session, operator reported at 23:51 UTC.
- [ ] Recover correctly after Access authorization expires; this is distinct from the first sign-in.
- [ ] Snapshot the current tunnel, route, policy and DNS configuration for rollback.

Historical configuration: the staging record previously targeted `164.132.87.74`,
the zone used Full, and the host served Traefik's default certificate. The tunnel
replaced that ingress path. Do not return to A-record/Origin CA repair as a prerequisite.
Prepared key: `/etc/matlao/origin-tls/staging.matlao.com.key`; expected certificate:
`/etc/matlao/origin-tls/staging.matlao.com.crt`. Issuance remains unverified and is not
required for the selected private tunnel hop. The public EC CSR was independently
parsed successfully with only `staging.matlao.com` as CN/SAN; the private key was not read.
Preserve unrelated DNS, zone SSL settings, shared proxy and firewall configuration.

## 4. Active AccessLobby staging application

> Planned 15 December 2026: staging moves to the new AccessLobby staging (`stagingiam.accesslobby.com`). See [ACCESSLOBBY-NEW-STAGING-SWITCH.md](ACCESSLOBBY-NEW-STAGING-SWITCH.md). The table below stays as the record of the old client.

These activation/readback facts were supplied by the operator. Preserve the existing app.

| Field | Value |
| --- | --- |
| Application UUID | `5ce18982-9c43-4a08-ac8f-0b070cedbd87` |
| Name / client ID | `Matlao staging` / `matlao-staging` |
| State / classification | Active, first-party, hidden, open to authenticated people |
| Review reference | `MATLAO-STAGING-20261209` |
| Activation job | `93d702ae-1948-44b7-b79f-17d80a4cf695`; succeeded 15:40:25 UTC, 9 December 2026 |
| DNS proof name | `_accesslobby-verify.staging.matlao.com`; match recorded |
| Issuer | `https://iam.accesslobby.realjanelove.com/realms/accesslobby-first-party` |
| Identity API | `https://api.accesslobby.realjanelove.com` |
| Callback | `https://staging.matlao.com/api/auth/callback` |
| Logout return | `https://staging.matlao.com/` |
| Client mode | Public; authorization code; PKCE S256; no client secret |
| Token audience | `accesslobby-api` |
| Backchannel logout | Not configured; no qualified Matlao endpoint |

At about 19:00 UTC the existing identity session completed two public callbacks for
`matlao-staging`. Both returned `AccessLobby did not admit this sign-in`. A separate
unused authorization code was exchanged only to read claim names: audience and
authorized party were `matlao-staging`, the nonce matched, and `email_verified` was
false. No local account, identity, session or flow remained. The shared realm and
Matlao's verified-email check were not changed. The account console offered no
verification action. The mailbox identity stays in the protected operator record.
Do not repeat application request, DNS proof, review or private activation.

Earlier operator history: the private console answered HTTP 200 through its
loopback proxy at 19:30 UTC on 9 December 2026. Administrator sign-in was then
pending. The private-console SSH forward later reset after about three hours and
was restored; no exact restoration time was supplied. This forward is separate
from the working Matlao tunnel and did not establish an application outage or
deployment. The subsequent administrator sign-in and send are recorded below.

By 23:15 UTC on 9 December 2026 the owner completed the master-realm administrator
sign-in in the dedicated proxied window. The managed realm was then switched to
`accesslobby-first-party` before the member was opened. The single matching user
agreed with the protected operator record: enabled, and `email_verified` still false.
Only Verify Email was selected in the credential action. Its expiry was 12 hours.
The console reported “Email sent to user.” The password credential was not reset,
the shared realm policy was not changed, and the verified-email control was left
off. At that time mailbox completion had not been reported. Shortly before 23:35
UTC the same settings still showed Email verified off and no required-action chip.
Those are historical observations before the successful journey below.

### First successful member sign-in — 23:51 UTC

The owner supplied screenshots showing the genuine Verify Email message in the
intended mailbox and AccessLobby's “Account updated” completion page. These show
the email/action experience; the screenshots alone do not identify a Matlao session.

Cursor subsequently reports that the intended verified member completed a fresh
Matlao sign-in at 23:51 UTC on 9 December 2026 and reached the feed with the account
identity and Create post visible. The database/session readback showed exactly
one personal Free account, its owner membership and one active session. Keep the
member's username, immutable identity/account identifiers and mailbox in the
protected operator record, not this public document.

A refused attempt during this sequence belonged to a different AccessLobby
identity that remained unverified. The operator signed out of that identity and
used the intended member for the successful attempt. Do not label that other
identity's refusal as a failure of the completed member verification.

The zero-account readback was at 23:50 UTC, before the successful sign-in. It does
not contradict or supersede the 23:51 result. The branch, staging images,
application client and shared realm policy were not changed by this login.

Source review establishes the enforced order: token validation (including boolean
email_verified) precedes peer receipt and application admission, which precede
local account/session creation. The earlier false-claim refusal proved only its
negative path; the later successful first session is separate operator-reported
acceptance. This documentation update did not repeat the live login or access
the mailbox.

- [x] Unverified identity refused without a local account/session, operator reported.
- [x] Authorized exact-user check and Verify Email send, 12-hour expiry, operator reported.
- [x] Email/action completion screenshots supplied; intended member's fresh login accepted, operator reported.
- [x] Existing verified user: first admission, one personal Free account, owner membership and one active session, operator reported at 23:51 UTC.
- [x] Repeated login preserved one personal Free owner account, operator reported.
- [x] Re-login with a still-valid local cookie revoked/replaced that session; expired first session remained historical.
- [x] Ordinary local Sign out revoked the Matlao session; feed/profile returned signed out; SSO re-entry reused the account, operator reported.
- [x] Sign out was accepted as a protected action; this does not establish all CSRF rejection cases.
- [x] First session expired after about five minutes under the shorter provider lifetime, operator reported.
- [x] API restart at 00:26 UTC, 10 December preserved image/database/account and signed-in Library access.
- [ ] Expiry during upload/submission and safe recovery of unsent work.
- [ ] Separate provider revocation, general CSRF rejection and independent-user authorization coverage.
- [ ] New-person self-service signup, verification initiation/completion/resend and return to Matlao.
- [ ] Separate-user ownership, no cross-account access or staff escalation.
- [ ] Provider/all-app logout completion, if exercised; it is distinct from local logout.

The reported deployed Sign out button performs this-app logout. A subsequent
login can reuse AccessLobby SSO without another password prompt; that does not
invalidate the local logout result. Same-browser re-login revokes/replaces its
previous local session; historical session rows can remain and multiple browsers
are not subject to a global one-session cap.

### Session and restart follow-up — 10 December 2026

Repeat logins kept the same personal Free owner account. When its cookie was still
valid, the next login revoked and replaced that local session. The first session
had expired after about five minutes, so that row remained history rather than
an active session. Ordinary Sign out revoked only Matlao's session and returned
feed/profile to the signed-out welcome. Signing in again reused AccessLobby SSO
without another password prompt. Provider/all-app logout was not performed.
At 00:26 UTC the API was restarted without changing its image, database or account;
Library still opened signed in. These outcomes are operator-reported.

The five-minute observation is a material workflow constraint, not evidence of
seamless renewal. Source review at web 84c3393 shows a protected API 401 clears
SessionProvider and unmounts Studio; unsent values/request ID and upload retry state
are only in memory. Direct signed PUT can complete before authenticated /complete
fails. Account draft recovery was later completed by the existing member and is
recorded in the latest section. A direct signed upload that finishes after
authenticated completion fails was not part of that check.

Use [STAGING-NEXT-STEPS.md](STAGING-NEXT-STEPS.md) for the remaining media,
publication, expiry-recovery and independent-user work. Keep [ACCESSLOBBY-EMAIL-VERIFICATION.md](ACCESSLOBBY-EMAIL-VERIFICATION.md)
as the targeted procedure for any later account; the current member does not need
a repeat send or another administrator handoff.

Auth does not require B2. Continue these checks through the now-working protected origin.
The first admitted account can proceed with session/upload checks now; they do not
require all later tester accounts. Keep the one-tester
Access policy; additional AccessLobby identities and additional gate users are
separate needs. Do not silently expand the policy for multi-person testing.
Sessions are capped at one hour or the shorter provider capability lifetime; the
observed first session was about five minutes. Do not describe one hour as the
actual guaranteed session duration.
Preserve the current authentication encryption key; key rotation is separate planned work.
Production still needs a qualified identity environment and separate application onboarding.

## 5. Private B2 media storage

| Field | Latest operator-reported value |
| --- | --- |
| Bucket | `matlao-staging-media`, private |
| Region | `eu-central-003` |
| Encryption / Object Lock | Encryption enabled; Object Lock disabled |
| Runtime key name | `matlao-staging-runtime`, restricted to this bucket |
| Key ID / scope / expiry | `003cee1cdb2979e0000000007`; bucket `ec3ebe41ccfd5bb2a927091e`; no name prefix; no expiry |
| Compatibility option | `listAllBucketNames` not enabled, as reported |
| Environment | Five `B2_*` values installed in `/etc/matlao/staging.env` |
| Previous environment | `/etc/matlao/staging.env.pre-b2-20261209` |
| Browser CORS | Origin `https://staging.matlao.com`; PUT/GET/HEAD; header `content-type` |
| CORS source | `ops/b2-cors.staging.json`; actual provider rule must be read back |
| Object smoke checks | Put, Head, Copy, Get and Delete passed; unsigned read returned 401 |
| Probe cleanup | Probe removal reported; exact version deletion evidence not supplied |

The five names are `B2_ENDPOINT`, `B2_REGION`, `B2_BUCKET`, `B2_ACCESS_KEY_ID`
and `B2_SECRET_ACCESS_KEY`. Never add their secret values to this record.
Existing `cetech` buckets were reported unchanged. A production bucket is not required
to qualify staging. Do not infer bucket-administration permission from a console label.

- [x] Record bucket ID, exact S3 endpoint, key ID and full capability list safely. Endpoint host `s3.eu-central-003.backblazeb2.com`. Capabilities read at 18:31 UTC: `deleteFiles`, `listBuckets`, `listFiles`, `readBucketEncryption`, `readBucketLifecycleRules`, `readBucketLogging`, `readBucketNotifications`, `readBucketReplications`, `readBuckets`, `readFiles`, `shareFiles`, `writeBucketEncryption`, `writeBucketLifecycleRules`, `writeBucketLogging`, `writeBucketNotifications`, `writeBucketReplications`, `writeBuckets`, `writeFiles`. `listAllBucketNames` was absent. `writeBuckets` is present on this bucket-scoped key.
- [x] Object Put, Head, Copy, Get and Delete passed from the API container, then HEAD returned `NotFound`. CORS read back as origin `https://staging.matlao.com`, methods HEAD/GET/PUT, header `content-type`, max age 600. Anonymous HEAD returned 401. Version-history cleanup beyond that delete was not inspected.
- [ ] Replace the runtime key's observed bucket-administration capabilities with a workload-scoped key through the authorized operator path; validate the replacement before switching/revoking the old key. Bucket provisioning is complete; this is a separate hardening change.
- [ ] Verify real browser preflight/PUT from staging; this is not covered by SDK smoke checks.
- [ ] Complete image and narration processing to safe renditions; qualify enabled video use.
- [ ] Reuse an owned library asset; refuse foreign completion/private-media access.
- [ ] Check interrupted/expired uploads, invalid media and worker restart behavior.
- [ ] Recheck job state when publishing begins; the latest reported count was zero.
- [ ] Record incoming-prefix cleanup, version retention, storage alerts and media recovery policy.

Storage capability/readiness flags do not contact B2. Current operating limits are
64 MiB/file, five-minute narration, one-minute video and 1 GiB of original files/account.
Failed reservations retain quota until verified cleanup. There is no complete automatic
garbage collector or self-service media deletion/export. Never expire originals/rendered
using an abandoned-upload lifecycle rule intended only for `incoming/`.

## 6. Publication and participant acceptance

- [ ] Grant the intended verified local reviewer using `scripts/grant-review-role.mjs`.
- [ ] Record identity UUID, role and grant audit/reference; no email-name or plan shortcut.
- [ ] Approve a small genuine fine-locality set with sources and types; test a place request.
- [ ] User A submits image, separate qualifying narration, collection and approved locality.
- [ ] Reviewer supplies accurate transcript and at least 300 grounded article words.
- [ ] Publication/audit/notification persist; user B sees the result on another device.
- [ ] Private context/narration stay private; public narration has its text equivalent.
- [ ] Offering enquiry/reply persists; an unrelated user is denied; report reaches review.
- [ ] Restart preserves records and resumes eligible bounded work without duplication.

The later image browser/worker outcome is **PASS, operator reported**. Narration
recovery/playback, publication, enquiry and populated recovery remain unaccepted.
This release uses human editorial review. Automatic transcription/AI publication,
public SEO qualification, paid plans, official checkout and organization publishing
are not accepted through these checks. See [LAUNCH-STATUS.md](LAUNCH-STATUS.md) for scope limits.

## 7. Recovery and rollback

### Current populated backup

- Path: `/opt/matlao/backups/20261210T1213Z/matlao-20261210T1213Z.dump`.
- SHA256: `7b21923af4f978dc2a37ae4b7edae09b4786463f08129b7007b5770f6c967d1b`.
- Size: 126,716 bytes. Mode 600. A matching off-host copy is beside the protected
  Windows record.
- It contains the account, both ready media rows, two processing jobs and the
  moderator grant. It has not been restored over the live volume.
- A disposable PostgreSQL container on the live image, with no network, restored
  it in the same second using `--no-owner` and `--no-acl`. The isolated database
  showed seven migrations, one account, the same two ready assets and durations,
  two jobs and the moderator role. The container was removed. This does not prove
  encrypted storage, restricted roles, object recovery or authentication-key recovery.

The pre-repair dump `/opt/matlao/backups/20261210T1145Z/matlao-20261210T1145Z.dump`,
SHA256 `d260a03694007f270c389ef721867a8cb2f6f33257f37719163b69e6a6cab572`, has a
matching off-host copy and has not been restored. It predates the ready narration.

### Earlier account backup — not restored

- Path: `/opt/matlao/backups/20261210T0011Z/matlao-20261210T0011Z.dump`.
- SHA256: `14381d7ad331b8627e5b19b25cd5f70b9e5e6c8a3edfebc83beb0947dee9aced`.
- Operator reports a matching off-host copy.
- The backup was taken before the web cutover with the existing account retained.
- This dump has not been restored. Do not restore it over the later media records.

### Historical empty backup

`matlao-20261209T144019Z.dump`, SHA256
`2f4ccd7dd4fcfb1d4f3a7e6cdc76ded21322090a11fc57310be8ea01af1a3519`.
The earlier disposable restore took about two seconds and contained five migrations,
zero accounts and zero posts. It remains historical schema-only evidence.

- [x] Current protected dump and matching off-host copy, operator reported.
- [ ] Encrypted populated backup retrieval and disposable restore.
- [ ] Verify ownership, posts, reviews/notifications, enquiries/audit and media references.
- [ ] Verify referenced object, restricted DB-role/grant, key and configuration recovery.
- [ ] Record retention, schedule, responsible operator, recovery point/time objectives and measured recovery time.

`scripts/backup.sh` makes a dump/checksum. `scripts/restore-check.sh` uses a
network-isolated disposable database and --no-owner/--no-acl; it does not restore
restricted roles, media or encryption keys. Never restore either older dump over
new live records.

### Immediate application rollback

The current rollback snapshot is `/opt/matlao/rollback/pre-repair-20261210T1152Z`.
Restore its protected environment and Compose file, then recreate only the API,
worker and web from the previous digests named in the latest follow-up. Leave
the two additive migrations in place, keep the database volume and authentication
key, and do not publish a host port. The renewal flag stays false unless a later
qualification enables it.

The earlier web-only snapshot `/opt/matlao/rollback/pre-web-20261210T0011Z` is
paired with `127.0.0.1:5000/matlao-web@sha256:927eadbd0e20d3ac4d02bd414ab2311f7b5953a6c8d7a6417735b5a6aba36287`.
It is not the rollback for this API and worker change.

The pre-tunnel route snapshot at
`/opt/matlao/rollback/pre-tunnel-20261209T1826Z/compose.routing.yml` is historical;
restoring it alone could reintroduce public-origin bypass. The older 86724e web
artifact, fixed-address override and pre-activation environment are not the current
rollback choice. Never use compose down -v or automatic database rollback.

## 7a. 12 December 2026 release of main `df1d85c`

Operator: Claude, running on the owner's PC through the owner's SSH key (live, not operator-reported). Times UTC.

- **Recovery point before the release:** `/opt/matlao/backups/matlao-20261212T135114Z.dump`, 125,476 bytes, SHA-256 `b124a62c80e8d8e1174395ebed15b8f1d11c41a107af6d35581d70edb19e4af6`; `restore-check.sh` passed in 2.1 s (10 migrations, 1 account, 1 post). An earlier dump the same day (`matlao-20261212T134615Z.dump`) is copied off-host to the owner's PC with a matching hash.
- **Why the 11 December dumps shrank:** both dumps were restored into isolated containers and every table counted. Only `auth_sessions` lost rows (26 → 2); content tables were identical. The sessions were cleared between about 11:16 and 11:19 UTC by something other than the app's 24-hour expiry cleanup; the cause is unknown and the owner has been asked.
- **Migration rehearsal:** 0011–0027 applied to a throwaway copy of the same day's data first.
- **Release at 13:51:** images built on the host from the exact commit and pushed to the local registry, as for `3b7a9d7`. API and worker `sha256:387c413b99436ea211c302d400be956bccf9bc052f785aa2481fbc5387115cb8`; web `sha256:5260ebc9578130f260645a6be7e040fd71cb09dc147ecced34a50ef81ad4c1b0`. Only `APP_REVISION`, `MATLAO_API_IMAGE` and `MATLAO_WEB_IMAGE` changed in the protected environment; the previous file is kept beside it.
- **Results:** migrations 0011–0027 exit 0; 27 rows with matching hashes; web, API and PostgreSQL healthy; worker running; live and ready 200 with the new revision; `smoke.mjs` passed through web and against the API on the internal network; role check passed; row counts unchanged; same volume and networks; tunnel not recreated; no host ports; public requests still redirect to Cloudflare Access. The worker made small renditions of the two existing photos (M-031).
- **Defect found:** every `/admin/` page returned 404 because `next.config.ts` still rewrote `admin` to `/unavailable/`. Fixed on `fix/admin-pages-unblocked` with a regression test; needs a web-only release.
- **Rollback:** `/opt/matlao/staging/rollback-pre-df1d85c-20261212T135114Z.txt` and the previous environment file. The previous version is expected to run on the new schema (all changes additive) but rollback was not rehearsed.
- **Not checked:** signed-in journeys (sign-in, upload, publish, privacy), browser and phone layouts, two-person privacy.

## 7b. 12 December 2026 automatic deployment installed; release of main `52fe0e4`

Operator: Claude, on the owner's PC through the owner's SSH key (live, not operator-reported). Times UTC.

- **Installed** `matlao-deploy-staging`, `matlao-backup-nightly` and the four systemd units from `52fe0e4` per [OPERATIONS](OPERATIONS.md). `/etc/matlao/deploy.conf` holds paths only. `/opt/matlao/src` tracked only an old feature branch, so `main` was added. Its uncommitted one-line `ops/compose.yml` edit (session renewal, already on main) is kept in a git stash and as `/opt/matlao/staging/src-b9b44bf-local-compose-20261212T140436Z.patch`.
- **Dry runs:** 14:04 refused (CI pending); 14:05 CI green, stopped before any change.
- **First real run 14:06:01:** exit 1 before any backup, build or change, because the scripts did not export `MATLAO_ENV_FILE` to `backup.sh`. Worked around on the host by marking that line `export`; fixed in the scripts on `ops/deploy-hardening`.
- **Release 14:06:21–14:07:54, exit 0.** Recovery point `matlao-20261212T140621Z.dump`, checksum OK, restore check passed (27 migrations, 1 account, 1 post). API and worker `sha256:c7530825e988e2c8e5763f26d37fcf50f3b0a43eade2d67bcf2bc41fa26f7436`; web `sha256:b2d7e44b89353fdcea5e46e21f40f4a23ecbd0ccab7034db47af7439c47590b7`. Rollback file `/opt/matlao/staging/rollback-pre-52fe0e4-20261212T140621Z.txt`.
- **Results:** api, web and PostgreSQL healthy, worker running, no restarts or error lines; live and ready report `52fe0e4`; smoke passed on the internal network; `/admin/`, `/admin/articles/`, `/admin/research/`, `/admin/settings/articles/` and `/admin/settings/ai/` return 200 with the right titles; the admin settings API still answers guests 401; the public URL redirects to Cloudflare Access; row counts unchanged (1 account, 1 post, 4 media, 1 identity, 1 staff role, 27 migrations); tunnel not recreated; no host ports.
- **Refusals (running app unchanged):** unknown commit exit 22 (GitHub 422); short commit ID exit 2; running commit exit 0 "Already running".
- **Timers enabled.** The deploy timer ran at 14:08 and 14:13 and logged "Already running". The backup ran by hand with exit 0 (`matlao-20261212T140822Z.dump`); next scheduled run 13 December 02:30. Retention was set to 3,650 days on the host until the owner chooses; dumps are about 160 KB.
- **Found:** each release adds about 2 GB (20 GB free on a shared disk) with no cleanup, and a failed release would be retried every five minutes. Both fixed on `ops/deploy-hardening`.
- **Not proven:** automatic rollback after a failed release; a release started by the timer; the 02:30 run on schedule; any off-host copy; signed-in use of the admin pages. Anything merged to main with green CI now runs on staging as root, so who can merge to main matters; branch protection was not checked.

## 7c. 12 December 2026 signed-in check on `52fe0e4`

The owner signed in through Cloudflare Access and AccessLobby in their own Edge; Claude looked through Claude in Chrome without changing data. Account: personal, Free plan, staff role moderator (`editorialReview` true, `platformSettings` false).

- Feed with the published Hair post (photo, voice note, transcript, actions), conversation preview and More to explore; library with four Ready files and privacy; Studio's three steps; Moderation and Editorial review (both empty); `/admin/` home with its four links. No browser console errors.
- `/admin/settings/ai/` shows "not available for your account", which is correct for a moderator.
- Defect: on library photo cards the picture overflowed behind the file name. Fixed on `fix/library-card-layout`.
- The built-in browser of the Claude desktop app cannot pass Cloudflare's sign-in check; use a normal browser.
- Not checked: any change of data, a second person, phones.

## 7d. 12 December 2026 first automatic release, `36a07f4`

Operator: Claude, on the owner's PC through the owner's SSH key. Times UTC.

- The hardened scripts from PR 38 were installed at about 14:52 with no release running; the previous copies and settings are in `/opt/matlao/staging/scripts-before-m039/`. `MATLAO_BACKUP_KEEP_DAYS` is unset, so every backup is kept.
- `8cf90ff` (the PR 38 merge) never had CI on GitHub (no checks, no workflow runs; cause unknown). The timer refused it as pending, correctly; its changes shipped in `36a07f4`.
- **The timer started the release itself** at 14:54:36 and finished at 14:56:12 with success. Backup `matlao-20261212T145436Z.dump`, checksum OK, restore check passed (27 migrations, 1 account, 1 post). Live and ready report `36a07f4`; smoke passed; services healthy, no restarts or error lines; `/admin/`, `/admin/users/`, `/library/` and `/moderation/` return 200; counts unchanged. API and worker `sha256:0a58874e09b5a11263ad3feedd6c4d17c77b5df226389f1935aeeb2df50ca825`, web `sha256:19ae7223b2ca56dfc17535923f2f588e2fd0cf9afbf61366f80b70e82511e846`. Rollback file `/opt/matlao/staging/rollback-pre-36a07f4-20261212T145436Z.txt`.
- The release cleanup removed five old source folders (`3b7a9d7`, `20c6bb8`, `d1468d4`, `267e79c`, `93915bb`), each checked clean first and refetchable from Git.
- **Disk:** 20 GB free of 75 GB. Docker reports 24.3 GB in volumes no container uses, 2.0 GB reclaimable images and 1.75 GB build cache. The host runs other apps (one unused volume is named as a ToolTrack staging database), so nothing there is deleted without a reviewed list and the owner's approval.
- **Gaps found and fixed on `ops/deploy-retry-limit`:** "no CI at all" was reported as pending; a release that failed before the switch would be retried every five minutes.
- **Not proven:** automatic rollback and the failed-release record; the first scheduled nightly backup (13 December 02:30).

## 7e. 12 December 2026 admin account, `74d453d` and the test-post journey

Operator: Claude, on the owner's PC through the owner's SSH key and the owner's connected browser. Times UTC.

- **Admin account (owner-approved):** identity "Admin User" (first Matlao sign-in 15:04:33, after its email was verified in AccessLobby) granted `admin` with `scripts/grant-review-role.mjs` at 15:05:49 and moved from Free to Ultra at 15:05:50 (`operator.plan_changed`, `paid: false`). InHouse User unchanged (Free, moderator).
- **Release `74d453d` (PR 42)** started by the timer at 15:20:29, deployed 15:21:52. Backup `matlao-20261212T152029Z.dump` checked and restore-checked; health, revision and smoke passed; counts unchanged; rollback file `rollback-pre-74d453d-20261212T152029Z.txt`. The restore check no longer leaves a volume (83 before and after).
- **Test post (owner-approved):** a generated 16 KB PNG and a 100-second generated WAV uploaded and became Ready; draft autosave, a new collection and the place search worked; publish went live in about 10 seconds; shown in feed, profile and to guests; hidden with a reason (gone from feed, guests 404, listed in Moderation with history); restored; deleted. The recording was deleted through the app's own API because the Library still called it "on a post" (fixed on `fix/test-post-findings`). The test photo and the test collection could not be deleted (no feature yet) and were set to Only me; they are kept to test the new deletion.
- **Findings:** sessions end after about five minutes because `ACCESSLOBBY_SESSION_RENEWAL_ENABLED=false` (owner decision pending); the post promised an AI article although automatic articles are off and no AI keys are set; with no transcript the public voice note player stays hidden; publish and delete left no audit row.
- **Old Docker volumes:** the owner decided on 12 December to delete none of them.

## 7f. 12 December 2026 release `01e8cb2`, session renewal on, deletion checks

Operator: Claude, on the owner's PC through the owner's SSH key and the owner's connected browser. Times UTC.

- **Release `01e8cb2` (PR 43)** started by the timer at 15:46:29, deployed 15:47:54; migrations 0027 to 0028. Backup `matlao-20261212T154629Z.dump` checksum and restore check passed; unattached volumes 83 before and after. Web, API and Postgres healthy, worker running, no restarts; live and ready report the full revision; smoke passed; tunnel unchanged. Counts unchanged by the release. Rollback file `rollback-pre-01e8cb2-20261212T154629Z.txt` (back to `74d453d`).
- **Session renewal on for staging only (owner-approved, M-044):** one line in the staging env file set `ACCESSLOBBY_SESSION_RENEWAL_ENABLED=true`; a dated copy of the previous file was kept on the server. Only the API was recreated, on the same image. To undo, set the line back to `false` and recreate the API; do not restore the whole copied file after a later release, because it also holds that release's image versions.
- **Renewal test (Admin User, one session):** signed in 15:48:41 (limit 15:53:41). Renewed by itself at 15:52:36 with Studio open; at 15:56:02 twelve concurrent requests all returned 200 and the session renewed exactly once; the API restarted at 15:56:21 and the person stayed signed in; renewed again at 15:59:31. The one-hour cap stayed at 16:48:41 throughout. Sign-out at 15:59:54 revoked the session, cleared the stored renewal token, private requests returned 401 and the feed still opened as a guest. No API errors.
- **Not tested:** reaching the one-hour cap, ending the session from AccessLobby, a background tab or sleeping phone (nothing renews without requests), and reuse of an old renewal token. The last needs Matlao's confidential client secret before launch.
- **Owner deletion checks:** the leftover test photo and test collection were deleted with the new buttons; confirmations were clear; guests get 404 for both; `media.deleted_by_owner` (15:49:19) and `collection.deleted_by_owner` (15:49:51) recorded. Live content is back to 2 accounts, 1 published post, 4 ready media files and 1 collection; marked-deleted rows remain by design.
- **Finding:** Admin > Users counted deleted posts (fixed on `fix/admin-live-post-count`, now "Live posts").

## 7g. 12 December 2026 password checks, renewal retest and a renewal timing bug

Operator: Claude, on the owner's PC through the owner's SSH key and the owner's connected browser. Times UTC.

- **Releases:** `417a089` (PR 46, migration 0029) by the timer at 16:27:49, deployed 16:29:16; `883fe1c` (PR 47, migration 0030) deployed 16:39:52. Each: backup checksum and restore check passed, health and smoke passed, counts unchanged, rollback file written. Admin > Keys opens and says saving is not set up yet (`MATLAO_SETTINGS_ENCRYPTION_KEY` not added).
- **Password checks (M-045) passed:** Admin User's remembered AccessLobby sign-in (password from 14:47:25) was refused for staff and sent to a password check; after the owner typed it, `provider_auth_time` was 16:44:50 and the session limit 17:44:50; renewals changed neither. At 17:01 Delete photo was refused with "Enter your password to continue" and nothing changed; after the password at 17:01:44 the second try deleted it (`media.deleted_by_owner` 17:03:12).
- **Renewal with AccessLobby reuse rejection on:** renewals at 16:48:26 (12 concurrent requests, all 200, one renewal), 16:52:17 and 16:55:48 worked; the session survived an API restart (16:52:26–16:52:42). The renewal at 16:59:48 ended the session although AccessLobby accepted it: Matlao rounded the request time down and capped the new sign-in at that second plus `expires_in`, so tokens issued in the next second produced a receipt one second "too long", which was refused. Estimated 2–7% of renewals. Fixed on `fix/renewal-second-rounding` (cap from the time the answer arrives, rounded up; regression test; a reason line in the API log).
- **Renewal turned off again at 17:04:20** (one line, dated copy of the env file kept; API recreated on the same image, healthy, smoke passed) until the fix is released and retested. People on staging sign in again about every five minutes until then. `SESSION_LIFETIME_SECONDS` stays 3600.
- Sign-out at 17:03:56 ended the session, cleared the stored renewal token and private requests returned 401.

- **Retest after the fix (`09c2753`, released 17:16:06, backup and restore check passed):** renewal on again at 17:16:08. One Admin User session (signed in 17:20:08) renewed 9 of 9 times between 17:23:41 and 17:52:12, including 12 concurrent requests, a token issued in the second after the request (renewal 4, which the old code would have refused), and API recreations at 17:34 and 17:49. No "Session renewal ended a session" lines and no API or worker errors.
- **Settings key:** `MATLAO_SETTINGS_ENCRYPTION_KEY` added at 17:49:13 (generated on the server, not displayed, dated copy of the env file kept). ops/compose.yml passed it only to the API, so the worker could not read saved keys; fixed on `fix/worker-settings-key`. No AI keys saved.

## 8. Accessible records and protected secrets

Cursor reported these workstation files outside Git:
`C:\Users\Jane\Desktop\Learning 2026\Cursor\matlao-staging-records\2026-12-09-staging-setup.md`
and `b2-staging.env` in the same folder. The readable Markdown has now been redacted,
as reported; secrets remain protected. Keep necessary secrets in the environment/vault with
restricted ACLs and an appropriate encrypted backup; record locations and owners here.
Do not copy secret-bearing files or the approved tester's personal email into Git/chat.
Assess actual exposure before deciding rotation.

- [ ] Record owner/permissions and secret-file location without reading secrets into logs.
- [ ] Assign support, moderation, backup, certificate and secret-rotation owners.
- [ ] Record alert destinations for API errors, disk/DB, queue age, reports and backups.
- [ ] Append actual acceptance times, safe evidence links and any remaining blockers.

Retain this record with the accepted release so operations can continue if development pauses.

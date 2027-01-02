# Connected application contract

The implementation is authoritative; update this document and both callers when
changing a contract. All app requests use the same Matlao origin under /api.
Never trust browser-local profile, tier, staff, storage or payment values.

## Authentication and errors

GET /auth/login?returnTo=/ and /auth/signup?returnTo=/ redirect through the
activated AccessLobby client. GET /auth/callback completes the browser-bound flow.
Both take adult=1, the answer "I am 18 or older" from /join/ (M-238). It counts only when the
visit comes from Matlao itself (Sec-Fetch-Site same-origin, or a browser that doesn't send it).
Without it /auth/signup redirects (303) to /join/?open=1 and starts nothing, and a callback that would
make a new profile, also after a completed account deletion, makes none and redirects to /join/?age=1;
an unused invite code comes along as code= and next= holds the page. Members are never asked.
The time is kept in identities.age_confirmed_at and is in the member's own copy of their data.
GET /auth/login?reauth=1&returnTo=/ is a password check (M-045): AccessLobby is asked
with prompt=login and max_age=0, and the callback refuses a password entry (auth_time)
older than five minutes. A staff sign-in whose last password entry is older than
STAFF_SESSION_LIFETIME_SECONDS is redirected (303) into that password check instead of
being signed in, and a staff session ends (401) once that time passes.
PUT /admin/users/:id/plan and
/admin/managed-accounts/:id/plan need a password entry within REAUTH_MAX_AGE_SECONDS;
otherwise they return 403 {error:"reauth_required"} and change nothing.

Deletions wait for the person to confirm it is them, as often as they chose (M-219): DELETE
/posts/:id, /collections/:id, /comments/:id, /media/:id, /me/contacts/:id and /shop/products/:id/review.
Without it they return 403 {error:"deletion_check_required"} and change nothing. The check is
GET /auth/login?reauth=deletion&returnTo=/, a password check made only for this; no other sign-in counts, nor a password entered before the check was asked for.
It allows one deletion, by that sign-in, within REAUTH_MAX_AGE_SECONDS; a deletion that is refused gives it back. It keeps the
person in the organisation or curated account they act for, as does every sign-in that returns to /auth-complete/, also when
AccessLobby ended the old sign-in within the last hour (M-231). GET /auth/deletion-check returns
{frequency:"every_time"|"day"|"week"|"month"|"never", checkedUntil|null}; PUT takes {frequency}. With day, week or
month the last check also allows every deletion on every device for 24 hours, 7 days or 30 days. A choice that asks
less often needs a check of its own (403 deletion_check_required); one that asks more often does not. POST /me/deletion, and
every deletion in a curated account, always need a check. Ending a sign-in on another device, a suspension by
AccessLobby and a fresh start after deletion set the choice back to every_time. One exception (M-186):
DELETE /media/:id of a file added in the last 24 hours that was never on a post, and is not on a
product, service or profile now, needs only the sign-in.
GET /auth/me returns 401 for anonymous requests, or:

```json
{
  "account": {"id":"uuid","displayName":"Person","kind":"personal","plan":"Free"},
  "user": {"id":"uuid","displayName":"Person"},
  "csrfToken":"opaque session-bound value",
  "expiresAt":"2026-12-10T02:05:00.000Z",
  "capabilities": {
    "publishing":true,"media":true,"enquiries":true,
    "commerce":false,"promotions":false,"organizationManagement":false,
    "editorialReview":false,"platformSettings":false
  }
}
```

Publishing means permission to submit; publication still requires valid media
and an article, written automatically or in staff review. platformSettings is
true for the admin staff role only (M-019). `account.country` (two letters, M-236) is where the
member lives; an organisation without one gets that of the person acting for it. Absent while Matlao doesn't know it. Media reflects configuration presence, not a completed live B2 test.
Capabilities do not replace authorization on each endpoint.
expiresAt is the current effective token/receipt/local deadline in UTC. It is not
a sliding-session promise. Older session responses without it remain readable;
the browser still checks /auth/me and responds to authoritative 401 results.

All mutations require the exact Origin and X-CSRF-Token. Fetch uses same-origin
credentials. Session cookies are HttpOnly and cannot be read by JavaScript.
Responses are no-store. POST /auth/logout takes scope=this_app by default.
Shared logout reports the required issuer confirmation rather than claiming
all peers have already signed out. scope=all_connected_apps returns redirectTo,
AccessLobby's sign-out page, which the browser opens. Every sign-out also sets an
HttpOnly signed-out marker cookie for 30 days and 1 hour: while it is present,
GET /auth/login sends prompt=login, so a remembered AccessLobby sign-in cannot
silently reopen the account. A completed sign-in clears it (M-048).
GET /auth/me answers 401 with error session_resumable when this browser's own
session ran out on time; the page may then open GET /auth/login?quiet=1, which
asks AccessLobby with prompt=none. If AccessLobby declines, the callback removes
the ended session cookie and returns to the page (M-051).

GET /auth/sign-ins lists the person's own Matlao sign-ins that still work, this one
first: { items: [{ id, device, current, signedInAt, lastUsedAt }] }. device is a short
name such as "Chrome on Android", or null. DELETE /auth/sign-ins/:id ends one other
sign-in; DELETE /auth/sign-ins/others ends all of them but this one and stops
notifications on every other device ({ keepEndpoint } names this browser's own push
address, which is kept). Both return { ended: n }. After either, any
browser that is not still signed in must enter the password at its next sign-in. AccessLobby's own sign-in on that
device is not ended (M-146).

Errors are JSON with a message and an error string. Every response has an X-Request-Id
header (an incoming one is kept when it is 8-64 letters, digits or hyphens); a 5xx
answer is {error:"temporarily_unavailable",message,reference} where reference is that id
(M-067). Content errors can include
narration_already_used (POST /posts) and narration_in_use (DELETE /media/:id).
The browser must preserve those machine codes. The older
public_narration_reuse_confirmation_required code is retired (M-015). A 401 removes the global authenticated session. Library and Studio
hide and pause their mounted work, preserving unsent input and File objects only
in the open tab. They restore it only after /auth/me confirms both the same person
and account. Another identity/account stays locked until the original returns or
the user explicitly discards the old work. Reloading/closing the tab still loses
unsent text and local File selection; durable media reservations remain on server.

The user can continue the existing Code+PKCE flow in another window with the local
return page /auth-complete/. A completion message conveys no authentication or
identity; it only triggers a cookie-backed /auth/me check. Writes are not replayed
automatically. The popup, origin and attempt must match. Focus/polling provides a
fallback when the issuer/browser severs the opener. No new registered callback,
browser token store, local password flow or receipt-renewal endpoint is introduced.

Optional proactive online token renewal is server-only and defaults OFF through
ACCESSLOBBY_SESSION_RENEWAL_ENABLED. See SESSION-UPLOAD-RECOVERY.md for provider
qualification, original absolute deadline, one-use credential claims and fallback.

## Library

- GET /media?cursor= -> {items: MediaItem[], nextCursor}, own account only,
  newest first in pages of 200. nextCursor is null on the last page. usedElsewhere is
  true for a profile picture or a file on an active product or service (M-186). profilePicture is true for the account's
  profile picture. shownPublicly is true for a file on a published public post, or an active product or service (M-231).
- POST /media/uploads with {kind,fileName,contentType,byteLength,clientRequestId?}
  -> {id,uploadUrl,headers,expiresInSeconds}.
  New clients retain a stable UUID before sending. Repeating that account-scoped
  request with the same canonical file metadata returns {id,resumeRequired:true};
  it cannot allocate another asset/quota charge. Changed metadata is rejected.
- PUT the exact Blob to uploadUrl with the returned headers.
- POST /media/:id/complete -> {media: MediaItem}. Idempotent completion does not
  create a second processing job.
- POST /media/:id/resume -> {action:"received",media} when server custody is
  confirmed, or {action:"upload",id,fileName,contentType,byteLength,kind,uploadUrl,
  headers,expiresInSeconds} when the same reservation needs its bytes. Ownership,
  fresh mutation authorization and CSRF are required. Expired reservations may
  resume only without processing history, a rendition or a decoded duration.
  Failed processing cannot be restarted by pretending it was an expired upload.
  A denied/timed-out storage HEAD does not mean absent. Existing server originals
  are checked first and never overwritten by a retry. When supplied, immutable
  object VersionId is pinned for the worker's source read.
- GET /media/:id/content -> a short-lived signed rendition redirect, authorized
  through ownership or an actual eligible public use.
  With public media on R2 (M-118, off unless configured), a public read with no
  link key of a rendition that has a fixed public copy is a 302 to that copy
  (`https://<MATLAO_MEDIA_PUBLIC_BASE_URL>/rendered/...`, cached a year,
  immutable). Private, shared, link-only and staff-review reads are unchanged.
- DELETE /media/:id -> {deleted:true}. Owner only, for a photo, video or
  recording that has arrived, also while it is still being checked (M-186: the
  check is stopped). An upload that has not arrived returns 409. A narration whose post is processing, in review
  or published returns 409 narration_in_use: delete the post first. The asset is
  kept as a deleted record for ownership history, its stored files are
  removed, and it never plays, lists or attaches again. It stops counting towards
  the account's storage at once (EA-178).
- Narration playback is offered without a download control and the signed
  rendition is served inline. A browser can still capture what it plays.
- Staff review adds reviewPostId to the media URL. It still requires a current
  staff identity grant, a fresh provider check and exact post linkage.

MediaItem: id, kind, status (pending/uploaded/processing/ready/failed), fileName,
contentType, byteLength, durationSeconds and url only when ready. The owned list
adds uploadRecovery (pending/expired) and uploadExpiresAt only for resumable
reservations, and usedAsNarration on audio once a post holds the recording; public projections never include those owner recovery hints.
A completed upload is not yet decoded or public. Store server IDs for reuse;
do not treat object URLs or browser storage as durable assets. An uncertain PUT
or completion preserves its asset/request ID. Recovery checks storage before any
new PUT. Reservation renewal keeps size/type/quota and uses the same asset ID.

## Collections and fine localities

GET /collections -> {items}; POST /collections {name} -> {collection}.
Collection ownership is verified again at publication.

GET /places?q=...&countryCode=GH returns approved fine places only. Each place
contains id,name,parentName,regionName,countryCode. A broad country, region or
large city alone cannot satisfy publication.

POST /place-requests {name,parentName,countryCode} records a pending request.
The user can join and prepare media before approval, but cannot publish using
an unresolved locality or use it to bypass service geography.

## Posts

POST /posts body:

```json
{
  "clientRequestId":"stable UUID for this exact submission",
  "collectionId":"uuid",
  "domainId":"hair",
  "placeId":"approved fine-place uuid",
  "mediaIds":["owned image or video uuid"],
  "narrationId":"separate owned audio uuid",
  "narrationVisibility":"public",
  "caption":"Optional description",
  "privateContext":"Optional source context, not a public field",
  "rightsConfirmed":true
}
```

collectionId may be null or left out (M-174): the post then goes in the account's own
"My work" collection, which is made with the post if it does not exist yet.

GET /studio/draft returns {draft,start}. start holds {collectionId,place} from the
account's newest post, each null when there is none or it can no longer be used; a collection that is not public is left out. A new
post in Studio begins with them; nothing is stored until the member changes something.

Response {post} begins processing. Retrying the same request body with the same
clientRequestId returns the existing post; a different body conflicts.

Curated (Matlao-managed) accounts, M-020 and M-022: narrationId may be null,
mediaIds may hold up to 20 images and videos, and the body may add
"hashtags":["braids"] (up to 30), "mediaDescriptions":{"media uuid":"text"}
and "publishedAt":"ISO time". publishedAt is accepted only from a curated
account, must be within the last 10 calendar months and not in the future
(a clock up to two minutes fast counts as now); the post shows that date once
published. Ordinary accounts sending publishedAt get 400. Curated accounts
cannot create offerings, attach them or send enquiries (403).
PATCH /posts/:id on a curated account's post edits caption, hashtags,
mediaDescriptions and publishedAt, and locks the article against non-manager
staff. Post authors and public profiles from curated accounts carry
curated:true, shown as "Curated by Matlao".

A narration belongs to one post only (M-015). A recording already held by
any post, including a deleted one, returns 400 narration_already_used, public or
private. Only a submission whose processing failed releases its recording.
allowPublicNarrationReuse is ignored.

GET /billing/use -> {use}: this calendar month's use (UTC) as {narrationMinutes,articles,videos:{used,limit},resetsAt},
or null for a curated account (M-146). GET /billing/me carries the same use. POST /posts answers 400
narration_allowance when the recording is longer than the narration minutes left. A recording still being
checked has no length yet and counts from the next post on. Past the monthly AI articles a post still goes
live, with no article. Failed and deleted posts give their minutes back; an AI article
already started stays counted. Articles staff ask for are not counted.

PATCH /posts/:id/style {styleCategory} -> {post:{id,styleCategory}}. Owner only
(M-146). One of the eight style categories, or null to clear it.

DELETE /posts/:id -> {deleted:true}. Owner only. The post leaves every feed,
profile, collection and direct link at once; its transcript and private context
are cleared. Its narration can then be deleted from the Library.

The worker validates media. With automatic articles off (M-025), the post is
still published at once with article_status needs_staff, and staff write its
article; nothing is fabricated. With automatic articles on (M-023), the post is published as soon as its media
checks pass, with article_status writing, and a write-article job transcribes
the narration and writes the article in the background. When it is ready the
article appears on the post (article_status ready), the creator gets an
article_ready notification, and the version is recorded as the AI writer's
(source ai, no staff identity). If the writer cannot ground an article or keeps
failing, the post stays live with article_status needs_staff; it is listed in
GET /admin/review as articlesNeeded, and a staff article edit finishes it and
notifies the creator. A post whose article is still pending carries
articlePending:true. A narration shared with another post still goes to
needs_review before publication.

GET /posts returns public items with cursor pagination; GET /my/posts returns
the current account's submissions; GET /posts/:id returns {post}. Unpublished
posts are visible only to their owner. Private narration and private context
never enter a public or other-user projection. Public narration includes its
faithful transcript independently of the longer article.

GET /posts without mode stays chronological and limited to Hair, so existing
clients are unchanged. mode=discover|following|surprise uses a separate version-2
continuation and a default page of 12. discover puts posts from followed accounts
ahead of the rest, then latest. following is chronological posts by accounts
the viewer follows. surprise orders a stable draw from seed. The continuation is
bound to the viewer, mode, seed and filters. Its anchor is the last candidate
considered, with that candidate's discover score or surprise draw frozen at
issue time. The next page returns eligible posts strictly after that key.
Publication, block and follow eligibility are checked again while filling the
page, so a post that becomes ineligible is omitted without skipping the next
eligible post. A post published or newly boosted into a position before the
anchor waits for a fresh first page. An unfollow removes that account from an
open Following continuation. A newly followed account's posts appear only when
they sort after the anchor. An older offset cursor, a different viewer, or a
changed mode, seed or filter is rejected. style keeps the posts
whose creator chose that style category (Braids, Natural, Cuts, Locs, Silk
press, Colour, Wigs or Hair care, in any case; M-146); empty or "All styles"
keeps every post, and any other word finds nothing. For you ranks a post in a
style the viewer likes (+3) and one by someone they follow (+2) first, then newest
(M-146). Its first page tells a signed-in viewer interestsAsked. GET and PUT
/me/interests {interests:[style]} read and save the styles: null until chosen or
skipped, [] once skipped. Saved-style weight and kind mixing are not invented.
domainId may name a known content field or all. Publishing a non-Hair domain
stays closed. Blocked pairs are excluded. A guest Following feed is empty.

Public projections add likeCount, commentCount, liked, saved, authorFollowed
and, when one exists, latestComment {id,accountId,displayName,body}. liked and
saved describe the viewer. Guests receive false. There is no public save count.
A handle or portrait is present only after the account owner saves one. The
server never invents either.

POST and DELETE /posts/:id/like return {liked,likeCount}. POST and DELETE
/posts/:id/save return {saved}. Both are idempotent for a published post.
GET /posts/:id/related (guest or member, optional key) -> {groups:[{kind:"creator"|
"similar"|"different",title,items:[post]}]}. Up to six published public posts per group
from the same domain; similar means shared hashtags, the same place or the same collection
name. Blocks either way are excluded. Not found when the post itself is not visible.
GET /posts/:id/page (guest or member, optional key; M-111) -> {post, comments, attachments,
related}: what the post page shows first, in one request. Each part is exactly what GET
/posts/:id, GET /posts/:id/comments?limit=50 (with key), GET /posts/:id/attachments (with
key) and GET /posts/:id/related (without key) answer for the same viewer. The three parts
are null for a post that is not published, or when one part fails or takes over 1.5 s; the page then asks for
that part on its own. Not found when the post itself is not visible.
GET /saved lists the caller's own saves. Saves are private to that account.
Optional q (up to eight words, a leading # ignored) keeps saves whose caption,
publisher, collection, place or hashtags contain every word. Private narration,
transcripts and context are never searched. The first page adds total, the
number of matching saves across all pages, and query, the words used.
A client that loses the response reads GET /posts/:id or GET /accounts/:id/profile
and shows that result. It does not repeat the write or keep a guessed state.
If that read also fails, the outcome stays unconfirmed.

POST and DELETE /accounts/:id/follow return {following,followerCount}. A Free
account can receive a new incoming follow only after it follows 20 eligible
accounts; one curated by Matlao always can (M-225). The refusal (`incoming_follow_limited`)
says how many they follow, and that they were told only when they see such notices. Existing follows stay until an unfollow or a block. Unfollow and
block remain available. A block that drops a Free account from exactly 20
outgoing follows opens a 72 hour grace for a new incoming follow. Reaching 20
outgoing follows clears that grace. Self-follow is rejected. A block in either
direction makes the follow unavailable. Unblock does not restore removed follows.

GET /accounts/:id/profile returns the public account, follow counts, whether
the viewer follows them, collection and post totals, up to 24 collections that
contain a published post, and recent published posts. Each collection includes
up to three ready image covers from its published posts. A continuation cursor
is the collection name and id. The account includes a saved handle and portrait
URL only when the owner has set them, and the portrait URL only when this viewer
can open that photo: its own privacy decides. location summarises the published places.
bio is the plan-limited public biography, already split into text and, on Max
and Ultra only, http(s) links. Free and Basic return no public biography. Plus
and Pro return up to 3,000 characters as plain text. Max and Ultra return up to
5,000 characters and may include links. The owner also receives editable, with
the stored biography, handle, portrait asset id and the current limits, and
portraitHidden: true when the photo's privacy keeps the portrait from others. Other
viewers do not. An account with no published posts is not found unless the
viewer is that account. A block in either direction is not found.
PATCH /accounts/:id/profile changes the handle, biography or portrait of the
acting account only. The handle is 3–30 characters, starts with a letter, and
is unique. The portrait must be a ready image in that account's library that
everyone can open. One that is private, shared with chosen people or link-only is
refused with 400 and error portrait_not_public, unless the request also sends
makePortraitPublic: true; the photo is then made public in the same save, as
PATCH /media/:id/visibility does. The portrait an account already has can be sent
again unchanged. An
empty biography is allowed. A biography on Free or Basic, or one past the plan
limit, is rejected. The response is the owner's profile.
GET /collections remains the owner-only list.
GET /collections/:id returns one collection and its published posts.
GET /collections/public lists collections that have a published post.
It and GET /people return {items, nextCursor} in pages of 40; pass
?cursor= to continue. Paging stops after 2000 rows, and a malformed cursor
returns 400 "This page link is no longer valid. Start from the beginning."
Drafts, review-pending posts, private library material, source transcripts and
supporting context stay out of these projections. Posts do not carry a separate
credited-creator field; the author is the publisher.

GET /search?q=&area=&domain=&style= lists published posts. An omitted domain is
Hair. domain=all includes every published domain. Text matches captions,
public articles, public narration transcripts, collection names, place names
and display names. It does not search private context or private transcripts.
Every word must match, each in its own way (M-168): "braider osu" finds a braiding post placed in
Osu. A word also finds its other forms (braider, braids, braiding), its style category and a few
trade words (hairdresser, loctician, barber). A word that is exactly a place's name means that place ("osu" is not Osun State); words such as "near me in" are ignored. The first page
adds `services`: up to 12 active services anyone may see, as offerings, whose name, description, seller
or places match, for Hair and all domains and without a style filter. `people` also names the sellers and authors
of what was found. A place is read by any of its names in full, with or without accents, in any country (M-171). A city
also means the places within its reach; a region ("ashanti"), a country ("ghana") and a part of the world
("west africa") mean every place in them. Of namesakes, the better known one is meant, and the visitor's own country
(then Ghana) weighs more; other words settle it ("madina accra").
When nothing matches in the place that was named, results come from around it: the same town or about 10 km, then 30, then 100 km,
measured from the edge of a city. `nearby: { place, withinKm? }` names the place that had nothing; `withinKm` is left out for
the first step. When there is nothing there either, `nothingNear: { place, withinKm? }` says what was looked at, without
`withinKm` for a region, country, part of the world or a place without a map position. When a search with a place, typed or in `area`,
finds nothing, `wider: { place, look, q }` offers the same look in that place's whole country: `look` is the words without the place and `q`
the search to open without `area`, with the style, subject and `filters` of the answer. The words are spelled right, or fewer, when only those find something.
It is given only when the first page of that search holds something from that country (EA-239). Only places with a public post or an active service are looked at.
`maxPrice` (cedis) and `home=1` (M-173) keep the services, and the posts with an attached service, that
cost that much or less or come to the client. Both are also read from the words ("home service braids
under 500 cedis"); `filters: { maxPrice, homeVisits }` names what is in force. A search that finds nothing
is tried again, at most seven times: with near spellings, with fewer words, then without the price, then
without the home visit. `note: { corrected?, leftOut? }` says what was searched instead. A place Matlao
knows and the only look or trade named are never left out, and neither is a filter that was chosen.
When a second try finds something the answer has `note` and no `nothingNear`; when none does, `nothingNear` and no `note`.
area matches a place name, one of its other spellings (M-223) or its parent exactly; an old spelling or a merged place gives the results of the one that stays. Blocked accounts, unpublished
posts and posts that are still processing, failed or removed are left out.
Continuation uses the published time and post id. The first page also returns
places that have a matching published post, and people only when text was
searched. `peopleFirst` says that the words are somebody's name, so people are shown first (M-223). Ready media includes width and height when those were measured.
style keeps the posts with that style category, as in the feed (M-146);
styleAvailable is false only for a word that is not one of the eight.
"@ama" as q finds only people whose handle starts with it, and their posts. A
word that is exactly a handle also finds that person, first in people (at most 20). A person in people carries
handle when they have one; a hidden profile is never found by its handle.
GET /people takes optional filters for the one People page (EA-017, 21 Dec 2026): `q` (name), `kind` (`business` or `personal`), `style` (one of the eight style categories, matched against any public post) and `area` (a place or parent-area name, as Explore's area). Sponsored people come only with an unfiltered first page.

GET /people lists accounts with a published post. A block also denies the
published media bytes to the blocked member; the owner and an anonymous reader
keep the existing public rule.

An articleOrigin of human_reviewed must not be labelled AI generated. An
articleOrigin of ai_assisted is shown with an "AI-assisted article" label
(M-018). articleEditedAt is present once the creator has edited the article.
The owner's projection also carries version.

PATCH /posts/:id/article with {article,version} lets the creator replace the
article of their own published post. The article is plain text, no HTML, at
least 300 words and at most 50,000 characters. A stale version returns 409.
The response is the owner's post. A creator edit locks the article and keywords
against staff edits. POST /posts/:id/article/approve with {version} records the
creator's approval and locks them too; the owner's projection then carries
articleApprovedAt.

Automatic articles (M-018, M-019) run in the worker only when the operator sets
MATLAO_AUTO_ARTICLES=true. The narration is transcribed by OpenAI, and the
article is written by ChatGPT or Claude as an admin chose. A grounded article
of 300 words or more publishes the post with articleOrigin ai_assisted and
notifies the creator. An empty transcript, an ungrounded, short, refused or
malformed article, a shared narration, or a provider failure on the last
attempt sends the post to needs_review with the transcript kept for staff.

## Comments, reports, blocks and offerings

GET/POST /posts/:id/comments reads/adds comments. Creation uses
{clientRequestId,message,parentId?}. A deeper reply is represented at depth
three with its actual reply addressee retained; the API enforces depth.
Each comment carries mentions:[{handle,accountId}] (M-146): the people its @names
lead to, at most five, stored when it is written. Someone who cannot open the post,
has a closed profile, or is blocked either way with the writer or the post's owner
is not mentioned; their @name stays text. A mention sends one `mention` notice,
unless the person already hears of the comment as a reply or as the post's owner.
For a signed-in viewer, GET leaves out comments whose author the viewer blocked
or was blocked by (the viewer's own comments stay). A reply to a hidden comment
stays, with replyTo null. Feed cards' latestComment follows the same rule.

POST /posts/:id/reports uses {clientRequestId,reason,details?,attachmentId?} and
returns {report:{id,status:"pending"}}. This means received, not
moderator-resolved. attachmentId reports somebody else's service on that
post (400 when it is not on the post); the staff queue then shows the
attachment with the post and the reasons.
POST /comments/:id/reports and POST /accounts/:id/reports (a profile) use
{reason,details?} with the same reasons and return
{report:{id,status:"pending"}}. Only someone else's visible comment on a post
the reporter can open, or someone else's profile. One report per member and
item; sending again updates the reason and reopens it. Staff see open reasons
in GET /admin/moderation; acting on the item or closing the report tells each
reporter that it was reviewed (notification kind report_reviewed).
POST or DELETE /accounts/:id/block controls new contact without erasing
participants' existing enquiry records. Comments follow a block with the post's owner too (M-193).
While staff keep an account deactivated it cannot follow, like, comment, message, review, book
or share a file (403, M-193); an account its own member deactivated is not held back. For their own
account, or one they belong to, staff cannot use `/admin/moderation`, review or remove a post, review an attached
service, moderate a review of their service, decide a report or an appeal, decide or mark as refunded a booking,
or correct a wallet or a seller's balance; and only an admin
deactivates or restores the account of someone on staff (403, M-193).
GET /me/export returns the member's own data as JSON (M-063): account, collections,
posts (with private notes), media list, comments, likes, saved, following (names),
followerCount, blocked, offerings, enquiryMessages, reports, notifications, and
(M-079) shopOrders (lines, totals, stages, dates, promisedDay, WooCommerce order number; no payment
links) and promotionCampaigns the member paid for (post, targeting, budget, status,
delivery totals, refund outcome). Commerce events are counts only and not exported.
It also carries (EA-054) bookings {asClient (with the member's own note), asSeller (paid
bookings, the seller's side only, no client note or identity), payout (business name, kind,
bank, last four digits; no booking-link key), team, clientsAtOnce, hours, daysOff, owedToMatlao (ledger), owedPayments},
adSponsorships the member paid for, and intelligence {subscription, invoices (as issued,
no payment links)}. M-193 adds draft, membership {subscription, invoices, extraSeats, pilotOffer}, walletTopUps,
promotionPayments, storeCharges, bag, conversations, servicesOnPosts, sharedWith (names the member chose),
placesSuggested, notificationSettings, devicesNotified, featured and inviteLinkKey. M-178 adds the member's own `whatsappNumber` and each shop order's `contactWhatsapp`. M-216 adds `contacts` (empty for someone who only looks at an organisation).
GET /me/whatsapp and PUT /me/whatsapp {number|null} (M-178) read and save the signed-in account's private
WhatsApp number. Without + or 00 it is read as a number of the account's country, for Ghana, Nigeria,
Kenya and South Africa (024…, 080…, 07…, 082…), and kept with its calling code; an organisation without a country uses that of the
person acting for it, an unknown one counts as Ghana, and anybody elsewhere types the code (400 otherwise, M-236). Saved contacts follow
the same rule. Shop delivery phones stay Ghanaian. A viewer of an organisation gets 403, and a download
without the number; the contact details of one shop order are seen by everyone in the organisation, as its phone is. No other answer about a
post, a profile or a member carries it.
GET /me/deletion returns {deletion:{requestedAt,dueAt,givesUpCredit}|null, canGiveUpCredit, …}. POST /me/deletion with
{confirm:"DELETE"} always needs a check (403 deletion_check_required otherwise, M-219) and
schedules deletion 30 days ahead; repeating keeps the date. Acting for an organisation (M-244)
only its owner may ask or cancel (403), its page is hidden at once, its team is notified, and
DELETE /me/deactivation answers 409 until it is cancelled.
While the wallet holds money it answers 409, unless `canGiveUpCredit` is true (M-177, off by
default, Admin › Wallet) and the body adds {giveUpCredit:true}: then what is left is given
up on the day the account is deleted, and can be spent until then. GET /wallet's rules say the same as the switch.
DELETE /me/deletion cancels (409 when nothing is scheduled).
GET /account/links returns {signInSecurityUrl|null,verifyEmailUrl|null,organizationsUrl|null}, all from
ACCESSLOBBY_ACCOUNT_URL (M-149: other AccessLobby pages use its origin).
GET /auth/me adds twoStepUrl (AccessLobby's two-step page) only when AccessLobby's
signed amr claim says a password was all this sign-in used, and that setting is set.
After a set-up from Matlao it adds twoStepSet:true instead, until a newer password entry (M-225).
GET /auth/two-step?returnTo= opens AccessLobby's set-up in the same tab (kc_action=CONFIGURE_TOTP)
and comes back to that page with two_step=on|cancelled|other|unknown added. It begins, ends and
changes no session. `other` means a different person finished it, and nothing is saved. The
mark only ends a suggestion: it is no proof of a second step and must never give a right.
Without a session it is an ordinary sign-in. When the session runs out during the set-up, the
quiet return (/auth/login?quiet=1) follows: it keeps the acting account and the page, and
never signs in anybody else than the person whose session it was. With renewal off they sign in again.
GET /me/blocks returns {items:[{id,displayName,blockedAt}]}, the accounts the
signed-in member blocked, newest first, so they can unblock them.
GET /me/reports returns the member's own report receipts:
{items:[{id,kind:"post"|"service"|"comment"|"profile"|"message",targetId,postId,
label,reason,details,state:"received"|"in_review"|"reviewed"|"closed",createdAt,
reviewedAt,canAppeal,appeal?:{status:"pending"|"kept"|"changed",reason,note,
createdAt,decidedAt}}]}. Only the reporter's own words and the review state; never staff
notes or other reporters. appeal.note is the staff note written for the member.
POST /me/reports/:kind/:id/appeal with {reason} (1-800 characters) asks once for
another review of a reviewed report, within 7 days of the review (M-083,
migration 0052). 404 for another member's report or the wrong kind; 409 before
review, after 7 days or on a second request. Staff: GET /admin/report-appeals
lists pending requests with the original report; POST
/admin/report-appeals/:id/decide with {outcome:"kept"|"changed",note} records the
outcome, notifies the member and is audited. Staff change the item itself with the
usual moderation actions.
GET /me/content-decisions (M-146, migration 0109) lists what staff hid, returned to
draft or removed of the account's own: {days,items:[{id,kind,noun,label,
action:"hide"|"return_to_draft"|"delete",reason,note,decidedAt,stands,postId,canAsk,
review?:{status:"pending"|"kept"|"changed",reason,note,createdAt,decidedAt}}]}, newest
100. The staff member is not named. POST /me/content-decisions/:id/review with {reason}
(1-800 characters) asks once for another look, within 7 days, while the decision still
stands; 404 for another account's, 409 otherwise. Staff: GET /admin/content-reviews lists
pending requests, oldest first; POST /admin/content-reviews/:id/decide with
{outcome:"kept"|"changed",note} answers {review,putBack}, notifies the member and is
audited. "changed" returns the content to its state before the decision (a post that was
still processing goes to staff review). putBack is false when it changed or was deleted
since, the account was deleted, or a post's files or collection are gone. Services stay off a post that is put back.
403 for a request about the staff member's own content, a review of their service or an account they belong to (`yours` in the list); 409 for
"changed" while a later decision on the same content waits for an answer or can still be asked about (`later` in the list).
GET /admin/summary (staff only, M-101) returns counts of work waiting for a staff
decision, never content: {review:{posts,reports,places,articles,services,appeals,total},
moderation:{total}, contact:{safety,total}, bookings:{total}, shop:{orders:{person,momo,refund,quote,send,prepare},requests,total}}. M-185: shop is null
without shop.orders; staff with only shop.orders get review and moderation as null. M-215: contact counts messages without an answer (safety is part of
total; admins and moderators; for staff with only `contact.orders`, topic `orders` alone), bookings those with `needsStaff` (bookings.view); finance staff get only bookings, every other part is null. Moderation counts items flagged or with a pending member report.
M-239: an admin also gets placeUpdates:{total}, the place imports that wait for a decision.
GET /admin/places (admin, M-092): settings {countries,broadPopulation,weekly,worldwide,automatic}, runs, sample (examples of the one that waits) and applied
(examples of the last one the check applied by itself, or null). Each run has automatic and reasons: whole (off, first, large or check: why nothing was applied),
rest (the harmless part was applied as its own run), replaced (a newer check took its place), held (how many changes wait for which reason).
POST /admin/places/imports works while another import waits; the new one replaces it. 409 when one is running, when deciding one that was replaced, or while a check compares places.
DELETE /comments/:id lets the author delete their own comment (404 for anyone
else; 409 once Matlao removed it; repeating is harmless). The comment keeps its
place with status "deleted" and message null, so replies stay; its open
comment reports close as "closed" (migration 0040).

GET /offerings (own) or ?accountId=...; POST /offerings creates a member listing
with clientRequestId,kind,name,description,placeId,serviceAreaIds,imageIds,videoId.
At least one owned ready image is required. Free may list up to the Free
activeServices allowance (default 3, M-131); a Free owner's services are shown only up
to that number, oldest first, so a downgrade hides the rest. Listing video requires Pro+. The current plan is also checked when projecting listings.
Optional terms (M-081, migration 0050): priceMinor (integer minor units, 0 to
100,000,000), priceCurrency (default GHS) and, for services only, durationMinutes
(5 to 2880). POST and PATCH accept them; a PATCH without them clears them. Offerings
return price {minor,currency} or null and durationMinutes or null. GET
/offerings?accountId= lists another member's active offerings for their profile.

GET /posts/:id/attachments returns active permitted attachments. POST
/posts/:id/attachment with offeringId attaches an owned offering (or, on the author's own post, a service they recommend, below); an owned post
has only one owned offering. Third-party services (M-037) need relevanceNote,
the current plan/quota, geography, no block either way and a public post; when
those checks pass the attachment is active at once, with no staff approval.
Requests made before M-037 may still be pending_review; GET /admin/review lists
them as serviceAttachments and POST /admin/service-attachments/:id/review
(staff) with {decision:'approve'|'decline', note?} decides them once (409 if
already decided). Approval re-checks that the post is published, the service
is active, the provider is still on Plus or higher, the post owner still allows
attachments and neither blocks the other. A report that names an attached
service is shown to staff with the post, the service, its provider and the
relevance note; {decision:'remove', note?} on the same route takes an active
service off the post. The provider is notified of every decision and each is
audited. DELETE removes the caller's
attachment. PATCH /posts/:id/attachment-policy {allow} is available to the
post owner on Pro+.

## Product and service reviews (M-026)

- GET /offerings/:id/reviews -> {summary:{count,average},items,mayReview,reviewBasis}.
  reviewBasis is how the viewer may review: visit, enquiry or null.
  Works for listed and archived offerings. Items hide reviewers the viewer has
  blocked or been blocked by.
- POST /offerings/:id/reviews with {rating:1-5,body}. Only an account that sent
  an enquiry about the offering (basis enquiry, label "Enquired with the
  seller") or had a visit booked and paid through Matlao (basis visit, label
  "Booked through Matlao", M-201) may review it. A visit wins over an enquiry.
  Items carry lasted:{value,label,days} when the client said how it
  lasted; basis purchase ("Bought in the Matlao shop") is reserved
  for when checkout exists. One review per person per offering; posting again
  edits it. A moderated review cannot be changed. The seller is notified.
- POST /reviews/:id/reply with {body}: the seller's one public reply, editable.
- GET /accounts/:id/reviews -> {summary,items} for every visible review the
  seller received, including offerings that were archived or removed by
  Matlao (offeringListed:false). The seller's rating counts them all.
- POST /offerings/:id/archive and /offerings/:id/unarchive (owner). Owners
  archive, never delete; archiving detaches the offering from posts.
- Reviews are moderated as kind review through /admin/moderation.

## Asynchronous enquiries

POST /enquiries:
{clientRequestId,offeringId,postId?,message} -> {enquiry}.
When postId is supplied the offering must actually be an eligible active
attachment on that post. The recipient is derived from the offering.
Without offeringId the enquiry is about a look (postId) or a person (accountId) (M-173). The recipient
must take questions, and offering in the answer then only names the look or "General question".

A post's author and a profile's account carry `takesAsks: true` when they take questions.
GET and PUT /me/asks {open} hold the member's own choice. Managed accounts take no messages.
A service offering has `homeVisits`, true when the seller goes to the client.

A public `narration` without a transcript carries `transcriptPending: true` while its words are being made (M-221).
Its `url` plays from the moment the post is live.

Correcting a transcript (M-233), for the post's author only; anybody else gets 404 (401 signed out):

- GET /posts/:id/transcript → {mark, transcript, original, versions}. `original` is what the AI heard, or null;
  versions are the newest 20 of {id, writtenBy: ai|creator|matlao, transcript, createdAt (null for text from before 0182)}.
- PATCH /posts/:id/transcript {mark, transcript} → {saved}. At most 16,000 characters, live posts only. 409 when the shown words
  changed since `mark` was read. The article does not change.
- POST /posts/:id/article/rewrite {version} → {queued, version}. Only when the AI's article is older than the newest correction;
  409 otherwise, and while one is being written. Counts one monthly article for each correction.
- GET /media/:id/transcript → {state: none|working|ready|no_speech|unavailable, transcript?}, for an own recording before it is posted.
  POST on the same address starts it, once for each recording.

On GET /posts/:id and /posts/:id/page the author also gets `words`: {writtenBy: creator|matlao|null, correctedAt?, articleBehind?,
articleRewriting?, articleRewriteFailed?}. Nobody else ever gets it, nor what the AI heard.

Every post carries `attached` when its author shows a product or service in it (M-220), their own (then also `ownOfferingKind`)
or somebody else's service they recommend (`recommended: true`, and `paid: true` when they are paid or given something for it):
{id, accountId, kind, name, owner:{id,displayName,organization?}, price, durationMinutes, homeVisits?, bookable?,
reviews:{count,average}?, photo?}. It is what the line in the feed says, so the feed needs no further read.
`bookable` needs a price, a booking fee, a payout account and bookings switched on. `photo` is the first ready photo
of the offering that this viewer may see. A full offering also has `reviews`, `owner.organization` and small photos.

A post on which other providers show a service of their own carries `otherServices: {count, name}`, the name of the first. It counts
what GET /posts/:id/attachments shows this viewer as `third_party_service`. For a signed-in viewer that list also has `othersMayAdd`:
false when the author, on Pro or above, switched it off with PATCH /posts/:id/attachment-policy {allow}. A provider adds
theirs with POST /posts/:id/attachment {offeringId, relevanceNote}, from Plus; the author is told once for each provider.

An author chooses it with POST /posts/:id/attachment {offeringId, paid?} on their own post, or with `attach: {offeringId, paid?}`
in POST /posts and PUT /studio/draft. `offering_unavailable` is the one answer for a service that is hidden, blocked or gone.
DELETE /posts/:id/attachment takes it off: the author's own choice, or, for its provider, their service on somebody else's
post, which then stays off (also when the author had just removed it). The provider is told once for each public post. In GET /posts/:id/attachments such an item has kind `recommended`, `paid?` and `recommendedBy?`
(members who recommend it in a public post, without payment). GET /offerings/find?q= (member) -> {items}: at most 10
services of other people whose name, owner or handle has every word.

GET and PUT /me/recommendations {open} hold whether others may recommend this account's services: on until the member says no.
A service offering has `recommendable: true` while it is on. Off, `offering_unavailable` answers a new recommendation, and
those already in posts are not shown until it is on again.

GET /enquiries?box=received|sent -> {items}, both ways without box; GET /enquiries/:id -> {enquiry:{...,messages}}.
An enquiry has `unread: true` while the viewer has an unread notice about a message in it and has not written since.
POST /enquiries/:id/read {messageId} marks those notices read, down to the message named, and changes nothing else (EA-307).
The notices about an enquiry link to `/activity/?thread=<id>`.
POST /enquiries/:id/replies uses {clientRequestId,message}, not /messages.
Only the two participants can read/reply; blocks prevent new contact.
This is persisted correspondence, with no socket or live-chat claim.

## Staff and notifications

Staff capability is an operator-assigned identity grant, independent of plan.

- GET /admin/review -> {manualReview:true,posts,reports,placeRequests,
  serviceAttachments}.
- GET /admin/posts/:id -> {post} including authorized private review sources.
- POST /admin/posts/:id/review with {version,transcript,article,
  factsChecked:true,rightsReviewed:true,transcriptChecked:true}.
  The article needs at least 300 useful source-grounded words. Validation,
  publication, version, audit and owner notification commit together.
- POST /admin/posts/:id/remove with current version and reason.
- POST /admin/reports/:id/resolve records a staff disposition and note.
- POST /admin/place-requests/:id/approve requires confirmedFine:true and evidence;
  it may merge an existing approved locality or create a reviewed fine locality.
- GET /admin/alerts (admin role only, M-172) -> {faults:[{key,message,since,toldAt,overAt}],
  parts:[{name,label,state:"ok"|"failed",detail,heardAt,okAt}],
  channels:{emails,phoneTopic},emailReady,webhook}. Faults that are over stay for 30 days.
- PUT /admin/alerts/channels with {emails:[at most 5],phoneTopic:string|null}: a recent
  password, an audit entry with the number of people only. A topic has 20 to 64 letters,
  digits, - or _.
- POST /admin/alerts/test -> 202 {started:true}. The next check tells it as a real fault.
- GET /health/watch (public) -> {status:"ok"|"attention"|"not_watching",unheard:boolean}.
- GET /admin/settings/articles (admin role only) -> {settings,version,saved,
  updatedAt,pricesCheckedOn,transcription,typicalArticle,options,worker,health,
  lastThirtyDays}. health counts article jobs by kind and status (waiting,
  running, blocked, or changed in the last 24 hours) and live posts whose
  article is being written or waits for staff. The worker refreshes its
  status every minute. The web page is /admin/settings/articles/. options lists each writer's models with list price, the
  admin's price and an estimated cost per article. worker holds only yes/no
  flags for the keys the worker can see, never a key. lastThirtyDays sums the
  estimated cost recorded for each automatic article, and withoutArticleUsd the part that gave none (M-221).
  health also carries providerLimit ({provider,reason,since,lastSeen} or null)
  when OpenAI or Anthropic last refused for a rate limit, overload or empty
  credit, and suggestions: [{level:"action"|"info",text,link?}], plain-language
  steps worked out from counts and worker flags only (M-027).
- GET /admin/articles?show=needs_article|not_ai|writing|ai|all&before=ISO
  (admin, moderator, or account manager for managed accounts only) -> {show,
  items:[{id,title,owner,managed,createdAt,articleStatus,writtenBy,
  creatorLocked,regenerating,canGenerate,blockedReason}],next}. Live posts,
  newest first, 100 per page; writtenBy is none, ai, staff, review, creator or
  unknown. The web page is /admin/articles/.
- POST /admin/articles/generate with {postIds:[1..100]} -> {queued,results:[{id,
  queued,kind?:"write"|"rewrite",reason?}]}. A live post with no article gets a
  write-article job; one with an article gets a regenerate-article job that
  keeps the current article if the writer cannot ground a new one. Posts the
  creator approved or edited, and posts already being written, are skipped with
  a reason (account managers may still rewrite managed posts, M-020). Each
  queued post is audited. The work is labelled as the AI writer's.
- Provider limits (M-027): when OpenAI or Anthropic answers with a rate limit,
  overload or empty credit, the worker puts the job back without using an
  attempt and tries again after 5, 10, 20 and then every 30 minutes. The post
  stays live and its article stays "being written". The first success clears
  the limit. Jobs blocked by a missing server setting are retried every five
  minutes.
- PUT /admin/settings/articles (admin role only) with {version,settings:{writer:
  "openai"|"anthropic",models:{openai,anthropic},prices:{model:{inputPerMillion,
  outputPerMillion}},transcriptionPerMinute}}. Only listed models are accepted;
  prices are US dollars between 0 and 10,000. A stale version returns 409. The
  change is audited.
- GET /admin/settings/ai (admin role only) -> {controls:{features:{articles,
  rewrites,images},imageModel,imagePrices:{model:{textInputPerMillion,
  imageOutputPerMillion}},monthlyBudgetUsd|null,autoUpdatePrices},version,saved,
  features:[{feature,label,on,spentThisMonthUsd}],spend:{monthStart,totalUsd,
  budgetUsd,remainingUsd,budgetReached},imageModels,operator:{autoArticles,openai,
  anthropic,reportedAt}|null,priceCheck|null,priceSources,autoApplyFactor} (M-032).
  The web page is /admin/settings/ai/. Spend is estimated since the 1st of the
  month (UTC) from article runs and generated photos.
- PUT /admin/settings/ai (admin role only) with {version,controls}. A stale
  version returns 409; the change is audited. Turning a feature off or reaching
  the budget makes POST /admin/articles/generate, POST
  /admin/posts/:id/article/regenerate and POST
  /admin/managed-accounts/:id/media/generate return 409 with the reason. Queued
  worker jobs for that feature are blocked and resume by themselves when the
  feature is on again, the budget is raised or a new month starts. With
  automatic articles off, posts still go live with article_status needs_staff.
- POST /admin/settings/ai/prices/check (admin role only) reads OpenAI's and
  Anthropic's public Markdown pricing pages from the API server and stores the
  comparison as priceCheck {checkedAt,sources:[{provider,url,ok,error?}],
  items:[{key,kind,provider,model,label,current,published|null,changed}]}.
  Nothing changes. A page that cannot be read or a price that is not found is
  reported, never guessed.
- POST /admin/settings/ai/prices/apply (admin role only) with {keys?} applies
  published prices from the last check (at most a week old; 409 otherwise) to
  the article and image prices. Only the server's own check is used, never
  values from the browser. Audited. With autoUpdatePrices on, the worker checks
  once a day and applies changes within autoApplyFactor (3 times) by itself;
  bigger changes wait for an admin. Migration 0025_ai_controls.sql adds
  media_assets.generation_cost_usd.
- GET /admin/posts/:id/article (staff) -> {post:{id,status,version,article,
  keywords,articleOrigin,creatorLockedAt,regeneration,lockedBy,canEdit,needsStaff,
  transcriptMissing,littleMaterial,attemptsSpent},versions,attempts}. canEdit is the server's own
  answer for this member of staff; attemptsSpent is the reason the AI writer stopped after three paid
  attempts without an article, or null; attempts lists the last 20 ({id,written,model,estimatedCostUsd,
  createdAt}, M-221). Keywords are
  staff-only and never appear in member or public projections (M-020).
- PUT /admin/posts/:id/article (staff) with {version,article?,keywords?,transcript?}.
  transcript is taken only for a live, public voice note that has none and is not waiting for one
  (409 otherwise); its author is told (M-221).
  POST /admin/posts/:id/article/regenerate (staff) with {version,keywords?}
  queues a regenerate-article job that rewrites from the stored transcript,
  post details and keywords, keeping the current article if the writer cannot
  ground a new one. Both return 409 once the creator has approved or edited the
  article, and for posts that are not live, hidden or back in draft. Each
  article change is kept in article_versions.
- GET /admin/managed-accounts (account_manager role) -> {items:[{id,displayName,
  plan,canSwitchIn,createdAt,managedBy,posts,published}]}. POST /admin/managed-accounts with
  {displayName,plan?,reason?} creates a curated account at once for an admin, or opens a
  request for an account manager ({pending:true,request}; 403 when the admin switch is off);
  the plan defaults to Basic (M-109, was Ultra under M-024). PUT /admin/managed-accounts/:id/plan
  with {plan,reason?} changes it at once for an admin, or opens a request. Account managers may
  also edit and regenerate the article and keywords of any curated post, even
  after a manager has locked it.
- DELETE /media/:id now deletes photos and videos as well as recordings (M-042).
  A file on a live, draft or in-review post returns 409 media_in_use (narration_in_use
  for recordings); a deleted, removed or failed post no longer holds it. Deleting a
  photo or video takes it out of the owner's unfinished post. GET /media items carry
  usedOnPost for photos and videos. DELETE /collections/:id deletes an owner's
  collection once no live, draft or in-review post is in it (409 otherwise); the
  row is kept for deleted posts, the name becomes free, and it leaves every page.
  Owner deletions of posts, files and collections are audited.
- GET /auth/callback that cannot finish redirects (303) to
  /signin-problem/?reason=<code>[&ref=<id>] instead of returning JSON (M-041, M-149).
  Codes: unverified, suspended, signup_closed, no_access, session_ended, refused
  (any refusal Matlao does not recognise; never shown as a decision about access),
  unavailable and expired. ref is AccessLobby's request ID, kept only when it is
  1-80 letters, digits, hyphens or underscores. Nothing else from the provider is
  reflected. A 403 identity_suspended from AccessLobby, here or on any later call for
  the person, also ends all their Matlao sign-ins and hides their own account (M-149,
  migration 0117): GET /profiles/:id then answers deactivated.by "unavailable" with
  "This account is unavailable." and no reason. The next admitted sign-in ends only that
  hold. A session that merely ended hides nothing; Matlao asks AccessLobby once whether
  it was a suspension. GET /admin/users items carry deactivated.by "accesslobby" and
  deactivated.suspendedInAccessLobby; staff cannot lift that hold (400).
  Posts and library files shared by link or with chosen people, collections, products,
  services, their photos, reviews received and booking links of any deactivated account are not served to others.
  The page reads old not_admitted links as refused. Other errors still return the JSON error envelope.
- GET /admin/settings/keys (admin role) -> {storageReady,workerCanRead,workerReportedAt,
  keys:[{provider,label,usedFor,saved:{last4,updatedAt,updatedBy}|null,serverHasKey,
  inEffect:"matlao"|"server"|"none"|null,unreadable}],autoArticles:{saved,server,inEffect,source}}
  (M-046). Keys are write-only: only the last four characters are ever returned.
  PUT /admin/settings/keys/:provider {key} (openai or anthropic), DELETE
  /admin/settings/keys/:provider and PUT /admin/settings/keys/auto-articles
  {enabled:true|false|null} need a recent password (403 reauth_required), are audited
  (admin.ai_key_set|replaced|removed, admin.auto_articles_changed) and return the view.
  Saving returns 409 until MATLAO_SETTINGS_ENCRYPTION_KEY is set on the API.
- GET /admin/users?q=&offset= (admin role) -> {items:[{id,kind,displayName,handle,
  plan,curated,createdAt,posts (live: not deleted, removed or failed),people:[{id,displayName,email,role,staffRoles}]}],
  total,nextOffset,plans}. q matches account name, username, sign-in name or email;
  50 per page (M-040). PUT /admin/users/:id/plan with {plan,reason}: for a curated
  account it changes the plan at once; for any other account it opens a request
  (M-109) -> {pending:true,request:{id,kind,status}}, 409 when one is already open.
  Approval records admin.plan_changed with {from,to,reason,paid:false,request,requestedBy,approvedBy}.
  Staff roles are admin, moderator, account_manager, finance, campaigns and shop. For staff,
  /auth/me capabilities.staffDuties lists the money, campaign and shop work their roles cover
  (apps/api/src/auth/staff-duties.ts); other staff get 403 (M-146).
  There is no API that grants or removes staff roles; the runtime database role
  cannot write staff_roles.
- M-109 staff approvals and names. GET /admin/requests (any staff role; admins see all,
  others their own) -> {canDecide,onlyAdmin,me,staffCanCreate,pending:[...],decided:[...]},
  each {id,kind:member_plan|curated_create|curated_plan|rename|clear_handle,status,reason,
  requestedAt,requestedBy,requestedById,account,change:{plan?,from?,displayName?},decidedAt,decidedBy,note}.
  POST /admin/requests/:id/approve {note?,confirmAgain?} (admin, recent password): a
  different admin approves, or the only admin with confirmAgain:true. POST
  /admin/requests/:id/reject {note} (admin). POST /admin/requests/:id/cancel (the requester).
  Approving a plan request answers 409 when the account's plan is no longer `change.from`; a
  member is notified of every plan change by staff, without the staff reason (M-196).
  PUT /admin/curated-settings {staffCanCreate} (admin, recent password).
  PUT /admin/users/:id/name {displayName,reason} and DELETE /admin/users/:id/handle {reason}:
  admins and moderators -> {applied:true,changed}; account managers on a curated account
  -> {applied:false,request}. The member is notified; a cleared handle is held 30 days for nobody.
  PATCH /accounts/:id/profile also takes {displayName} for a personal account (2–60
  characters, once every 14 days); GET profile editable adds displayName, nameEditable,
  nameChangeAvailableAt. A handle someone else freed in the last 30 days is refused.
  GET /me/billing-name -> {billingName,suggested}; PUT /me/billing-name {billingName|null}.
- POST /auth/switch-account with {accountId} (a curated account, account_manager
  role) or {accountId:"own"} switches this session's active account. No password
  is involved. Every switch is audited, and every write made while switched in
  is logged with the staff identity, method and path. A curated organisation is
  refused with 403 and the session stays where it was; the list says canSwitchIn:false (M-231). A session switched into a
  curated account stops working once the identity loses the role. GET /auth/me
  then returns account.managed:true, capabilities.enquiries:false and, for
  account managers, capabilities.accountManagement:true.
- Seeding (M-020 stage 4, M-029), account_manager role only.
  POST /admin/managed-accounts/import with {accounts:[{importKey,displayName,
  plan?}]} (1-100) -> {created,results:[{importKey,id?,created?,error?}]}. New
  accounts start on Ultra; a repeated importKey returns the existing account.
  POST /admin/managed-accounts/:id/posts/import with {posts:[{clientRequestId,
  collection,placeId,mediaIds,narrationId?,caption?,hashtags?,mediaDescriptions?,
  publishedAt?,rightsConfirmed:true}]} (1-50) -> {created,results:[{
  clientRequestId,postId?,existing?,publishedAt?,error?}]}. Each post goes
  through the Studio validation for curated accounts and then the normal
  publish and AI-article pipeline. Media must already be in that account's
  library. Without publishedAt the post gets a natural date between 10 months
  and 2 weeks ago. A repeated clientRequestId returns the existing post. The
  same service runs from the command line: node dist/seed-import.js --manager
  <staff identity id> manifest.json. Migration 0022_seed_import.sql.
- AI photos and media sources (M-030), account_manager role only.
  POST /admin/managed-accounts/:id/media/generate with {prompt (20-4000
  characters), size?: "1024x1536"|"1024x1024"|"1536x1024", quality?:
  "medium"|"high"|"xhigh"} -> {asset:{id,status:"pending",source:"ai_generated"}}
  queues a generate-image job. The worker asks OpenAI's Image API
  (gpt-image-2.5-flare by default, MATLAO_IMAGE_MODEL may choose
  gpt-image-2.5-sunburst) with OPENAI_API_KEY, stores the image like an upload
  and runs the ordinary media pipeline; the photo then appears in that
  account's library. Missing key: the job waits and retries every five minutes.
  Rate limit or empty credit: it pauses and resumes like article jobs.
  GET /admin/managed-accounts/:id/media/generated -> {items:[{id,status,prompt,
  model,options,estimatedCostUsd,createdAt}]}. PUT
  /admin/managed-accounts/:id/media/:assetId/source with {source:"ai_external"|
  "owned"|"licensed"|"creator"|"upload",credit?,licence?}: licensed needs credit
  and licence, creator needs credit; photos made with AI in Matlao keep their
  source. Post media made with AI (in Matlao or outside) carry madeWithAi:true,
  shown as a small "Made with AI" note on the photo. The prompt is never in a
  public or member projection. Migration 0023_media_sources.sql.
- Photo sizes and Data Saver (M-031). Each ready photo has a 1600-pixel-wide
  WebP (quality 82) and a 720-pixel-wide WebP (quality 72), both stripped of
  metadata except IPTC's "made with AI" value (M-162); the original's width and height stay in width/height. Post media
  carry smallUrl, smallWidth and smallHeight when the small rendition exists.
  GET /media/:id/content?size=small serves it under the same authorization as
  the normal rendition, falling back to the normal one. Album covers use it.
- Shown clips (M-237). A ready clip is one MP4 (H.264, 8-bit colours, sound in
  AAC) at most 720 pixels on its short side and 1600 on its long side, never
  enlarged, at no more than about 2 Mbit/s. width and height stay the original's.
  Clips prepared before M-237 keep the file they have.
- Video posters. Each ready clip also gets a still of its frame at 0.1 s (the
  first frame for shorter clips), a WebP at most 720 pixels wide, kept in the
  same small slot as a photo's small rendition. Post media of kind video carry
  posterUrl, posterWidth and posterHeight when it exists (never smallUrl), and
  GET /media/:id/content?size=poster serves it under the same authorization as
  the clip. Older clips are backfilled by the small-rendition sweep. Explore
  tiles and the post player's poster use it.
  The worker backfills older photos, 50 per minute. Migration
  0024_small_renditions.sql.
- Organisation accounts (M-028), off unless the server sets
  MATLAO_ORGANIZATIONS=true and AccessLobby allowlists Matlao for
  GET /v1/my-organizations. GET /auth/organizations -> {enabled,activeAccountId,
  choice:{state,url}|null,organizations:[{id,name,role,accountId,type,suspended,
  canOpen}]} from a live AccessLobby call (503 when it is unavailable). M-149: Matlao
  asks for accesslobby.memberships.v0.3, where the person chooses one organisation to
  share; state is not_chosen, chosen, none or ended and url is where they change it,
  or make an organisation first.
  An AccessLobby that answers 400 unsupported_memberships_contract is asked for v0.1
  instead (choice null, every organisation listed) and asked for v0.3 again after ten
  minutes. A suspended organisation is listed and nobody can act for it. POST /auth/organizations/open with
  {organizationId} rechecks the membership live, creates the Matlao organisation
  account the first time (owner or administrator only) and switches this session
  into it; roles map owner->owner, administrator->editor, member->viewer. While
  acting for an organisation, every write and fresh read rechecks the membership
  with AccessLobby (other reads reuse a check for up to 30 seconds) and fails
  closed with 503 when AccessLobby is unavailable; an organisation AccessLobby no
  longer shares returns the session to the person's own account with 403, and the
  message says why (a different one was chosen, none, not chosen yet, no longer
  available, or suspended). PUT /auth/organization-type
  with {type?,businessCategory?} (owner only; at least one) sets one of
  AccessLobby's ten shared kinds (ADR 023): business, sole_proprietor,
  nonprofit, educational_institution, association, cooperative,
  community_organization, government_institution, project_organization or
  informal_group (null clears it), and a business category of 2-80 characters.
  GET /auth/me then returns account.role, account.organizationType
  {type,label,businessCategory,verification:'self_described',
  source:'self_described_in_matlao'}, capabilities.organizations and, for
  owners, capabilities.organizationManagement true. Public profiles of
  organisations carry account.organizationType, shown as self-described, never
  as verified. Migration 0021_organisation_accounts.sql.
  A profile that has been a business until now can become the organisation's page (M-241),
  for its owner, acting as themselves. GET /auth/organizations/:id/profile ->
  {possible,reason|null,organization,page:{name,handle,posts,offers,followers,reviews},
  personal:{name,reviewsWritten}} and changes nothing. POST the same address with
  {personalName?} needs a confirmation that it is them (403 deletion_check_required, as for
  closing an account, whatever they chose for deletions) -> {accountId,organizationId}. The
  account keeps its ID and becomes the organisation's; the person gets a new personal
  account; this session acts for the organisation and their other sessions for themselves.
  409 says why not: the account is being deleted, hidden or curated, a payment for a booking
  or an order is under way, or the organisation already has a page with content.
  Team seats (M-146): everyone who has opened the organisation holds one of its
  plan's organizationSeats. POST /auth/organizations/open answers 403 when they
  are all taken, except for an owner or someone already in. GET
  /auth/organization-seats (owner, acting for it) -> {limit,used,people:[{id,name,
  role,you}],extra}. extra (M-156) is null unless extra seats are on sale, paid for or just
  ended: {onSale,reason,seatMinor,currency,terms,maximum,balanceMinor,lots:[{id,seats,until}],
  graceUntil}. DELETE /auth/organization-seats/:id (owner) frees a seat ->
  {freed}. The person's sessions acting for the organisation continue on their own
  account. csrfToken from /auth/me names the account it was given for, and
  changes when a profile is handed over (M-241): a write from a page opened for
  another account gets 403 and asks to reload. Your own seat cannot be freed
  (400). Names are Matlao display names.
- GET /admin/moderation/reasons -> {reasons:[{code,label}]}.
- GET /admin/moderation -> {items} flagged, hidden and returned posts and
  offerings, newest change first, at most 100.
- POST /admin/moderation/:kind/:id, kind post, offering, comment, profile, product_review or
  message (M-023), with {action,reason,
  note,version}. action is flag, unflag, return_to_draft, hide, restore or
  delete. reason is a listed code; other needs a note. Hidden and returned
  content leaves every public projection; the owner still sees it with the
  reason. Delete sets removed and cannot be restored. A stale version or an
  action that does not apply returns 409. Hide, draft, restore and delete notify
  the owner; a flag does not (M-020).
- GET /admin/moderation/:kind/:id -> {current:{status,version,flagged},items}.
- Comments, profiles and messages (M-023): comments and messages move between
  visible, hidden and removed, with no draft step. A hidden comment or message
  shows a placeholder to everyone. For a profile, hide removes the photo and
  bio from everyone but the owner (editable.hiddenByMatlao), restore brings them
  back, and delete clears them; the account itself stays. A private message can
  be read or moderated only after a participant reported it; any action
  resolves its open reports. The queue lists comments (with postId), profiles
  and reported messages (with the pending report reasons).
- POST /admin/moderation/message/:id/dismiss closes a message's open reports
  without acting on it (audited).
- POST /admin/moderation/comment/:id/dismiss and POST
  /admin/moderation/profile/:id/dismiss close member reports without action
  ({note?} -> {dismissed}); 404 when none is open.
- POST /enquiries/:id/messages/:messageId/report (participant, not the sender)
  with {reason,details}. reason is a moderation reason code; other needs
  details. Messages then carry reported:true for the reporter, and
  message:null with moderated:true once Matlao hid or removed them.
- GET /notifications -> {items}, own account only. Each item has link {href,label}, the page it is about,
  or null (M-146). Pushes open the same page.
- PATCH /notifications/:id/read marks only that account's notification read.

Review GETs use a fresh provider check and have no ordinary-read outage grace.
The private source snapshot and staff access are audited. This is an editorial
workflow; automatic publication is the separate worker path above.

## Keyword research and rankings (M-034)

Admins and moderators only, except the public ranking reads. Every metric is
stored only as its named source reported it; an unreported metric is null and
nothing is estimated.

- GET /admin/keywords?country=&source=&q=&cursor= -> {items, nextCursor,
  batches?}. Pages of 100, newest observation first; the first page also lists
  the 20 latest imports. Each item has keyword, source, sourceDetail, batchId,
  countryCode, locality, language, observedOn, periodStart, periodEnd,
  monthlySearchVolume, trendIndex, competition and cpcUsd.
- GET /admin/keywords/ai-writer?country= -> {source:'ai_writer', items:
  [{keyword,countryCode,posts,lastPublishedAt}]}: the AI writer's keywords on
  published posts, grouped by country, top 200. They carry no metrics.
- POST /admin/keywords/import with {source:'search_trends'|'dataforseo',
  sourceDetail, countryCode, language, locality?, observedOn, periodStart?,
  periodEnd?, rows:[{keyword, monthlySearchVolume?, trendIndex?, competition?,
  cpcUsd?}]} (1 to 2000 rows) -> {batchId, imported, skipped:[{row,keyword?,
  error}]}. Search trends rows take only trendIndex (0 to 100); DataForSEO
  rows take volume, competition (0 to 1) and cost per click, never trendIndex.
  Dates cannot be in the future. Repeats within an import are skipped.
- DELETE /admin/keywords/batches/:id removes a mistaken import and its rows.
- GET /admin/rankings -> {canPublish, items}; GET /admin/rankings/:id -> {canPublish, list}.
- POST /admin/rankings with {audience:'female'|'male', countryCode, year}
  (2020 to the current year) starts an empty draft; one list per domain,
  audience, country, year and method (409 otherwise).
- PUT /admin/rankings/:id with {version, sources:[{name,url?,retrievedOn,note?}],
  methodology, entries:[{styleName,evidence}]} saves a draft. Entries are in
  ranking order (up to 100) and each needs evidence; a published list must be
  withdrawn first (409); a stale version is 409.
- POST /admin/rankings/:id/publish {version} (admin) needs at least one
  source, a method of 20 or more characters and at least one entry.
- POST /admin/rankings/:id/withdraw {version, reason} (admin).
- GET /rankings?country=&year=&audience= and GET /rankings/:id serve
  published lists only, with sources, method and each entry's evidence. They
  never show who prepared the list. M-096: list summaries add `domainId`,
  `topic` and `leaders` (first three style names), and `audience` may be
  `everyone`; each entry of GET /rankings/:id adds `postCount` (public posts
  naming the style) and, when one matches, `image {url, smallUrl?, width?,
  height?, postId, match?}` borrowed from the best such post; `match: "similar"`
  marks a photo of a closely related style used when no post names the style.
- GET /rankings/countries (M-103) -> {countries:[{countryCode, lists, years
  (newest first), latest:{id, topic, audience, year, leaders}}], suggested}: one
  row per country with a published list, for the Rankings country picker and
  the all-countries overview. `suggested` is the visitor's Cloudflare edge
  country (only with AUTH_TRUST_CF_CONNECTING_IP=true) when it has a ranking,
  else null. The web page loads GET /rankings?country= for one country at a
  time; the unfiltered list is capped at 500.
- GET /rankings?country=&open= (M-111): `open=first` or a list id adds
  `opened`, that list's full detail exactly as GET /rankings/:id answers it, so
  the page shows its first list after one request. `opened` is null when the id
  is not among the returned lists; without `open` the answer is unchanged.

Imports, removals and every ranking change are audited. The web page is
/admin/research/.

## Privacy settings for collections, posts and library files (M-037)

Every collection, post and library file has its own setting, public by default:
`public` (everyone), `private` (owner only, Basic+), `person` (the owner and one
chosen account, Plus+) or `link` (anyone with the link, signed in or not, Pro+).
The plan is checked when the setting changes (403 otherwise); a later downgrade
keeps the stricter setting. The account chosen for `person` must exist, must
not be the owner and must not block or be blocked by the owner.

- PATCH /collections/:id/visibility, PATCH /posts/:id/visibility and PATCH
  /media/:id/visibility take {visibility, sharedWithAccountId?, newLink?} and
  return the owner's view {visibility, sharedWith?:{id,displayName},
  linkKey?}. A link keeps its key unless newLink is true; a new key retires
  the old one.
- GET /collections, GET /media and an owner's post include that view
  (`privacy` on posts and library items). Other viewers of a limited post see
  only `visibility`.
- A collection's setting hides only the collection page and listing; the
  posts in it keep their own settings. A non-public post is left out of the
  feed, search, profiles, places, tags, saved lists and collections for
  everyone it does not allow. Likes, saves and comments need the same access.
  Only public posts take third-party services.
- Link access: GET /collections/:id?key=, GET /posts/:id?key=, GET
  /posts/:id/comments?key= and GET /posts/:id/attachments?key=. Commenting,
  liking, unliking and reporting take the same `?key=` (POST /posts/:id/comments,
  POST and DELETE /posts/:id/like, POST /posts/:id/reports, POST
  /comments/:id/reports). Saving does not: Saved keeps no key, so the app shows
  no Save button on such a post. A link post's media URLs carry the key. A library file's own link is GET
  /media/:id/content?mediaKey=.
- Inside a post or a listing, a file shows only to the people its own setting
  allows. A `link` file therefore shows there only to its owner, because the
  post's link is a different link. A private narration is left out of the post
  for everyone but its owner.

GET /rankings and GET /rankings/:id (M-034) now have a public page at
/rankings/ with country, year and audience filters.

## Narration waveform

A ready audio file stores `waveform`: 56 loudness bars from 0 to 100
(migration 0033), measured by the worker when it processes the recording.
Older recordings are measured by a backfill job on the worker's sweep. A
post's `narration.waveform` carries the bars when they exist; the player
draws them and falls back to its plain progress bar when they are missing.
The bars follow the same visibility as the narration itself.

## Library organisation

GET /media takes optional kind (image, video or audio; "all" means none), use
(used: in a live or pending post, as media or narration; unused), q (file-name
words, at most 80 characters, matched literally) and sort (newest, the default,
or oldest). The cursor follows the chosen order. Unknown values answer 400.

## Share lists and following settings (M-047)

`person` now means the owner and a list of up to 100 chosen accounts (Plus+),
kept in collection_shares, post_shares and media_shares (migration 0031).

- The three PATCH …/visibility routes take {visibility, sharedWithAccountIds?:
  [uuid], sharedWithAccountId? (older single form), applyTo?, newLink?}. With
  `person` and no list, the existing list is kept. The owner's view is
  {visibility, sharedWith?:[{id,displayName,handle}], linkKey?, follows?}.
- applyTo `everything` on a collection makes every post in it, and the files in
  those posts, follow the collection's setting now and when it changes; on a
  post it makes the post's files follow it. `each` lets everything inside keep
  its own setting. Leaving it out keeps what each item already does. Changing a
  post or file directly stops it following. `follows` is "collection" or "post".
- GET /collections/:id/privacy-impact -> {posts, postsFollowing,
  postsWithOtherSettings, files, filesWithOwnSettings}; GET
  /posts/:id/privacy-impact -> {followsCollection, collection:{name,visibility},
  files, filesFollowing, filesWithOtherSettings}. Owner only.
- GET /people/share-search?q= (signed in, two characters or more) -> up to 10
  {id, displayName, handle}, never the caller, hidden profiles or blocked
  accounts either way. handles=1 leaves out people without a handle and
  deactivated accounts (M-146, the @mention picker).
- A post following a link collection also opens with the collection's key.

## Featured members (M-050)

Migration 0034. A Max and Ultra benefit, plus staff picks. Numbers come from
`commercial_settings` key `featured`, which admins edit.

- GET /featured?country=XX&area=name&placeId=uuid (public, optional sign-in): up to `railSize` (10)
  open features, each `{ id, source: "member"|"staff", member: { id,
  displayName }, endsAt, post, posts }` (`posts` holds one or, on Ultra, two
  public posts). Hidden: posts no longer published and public, members in a
  block with the viewer, and member features whose plan no longer includes
  activations. Order: fewest counted appearances in 7 days, then least recently
  shown, after members whose post is in the selected `area` (place or parent
  place name, any case) or `placeId`, which are preferred, not required. A country keeps member features whose post is in that country and
  staff picks for it or for everywhere.
- POST /featured/appearances `{ kind: "seen"|"open", ids }` (signed in, CSRF):
  counts open features other than the viewer's own, at most
  `appearancesPerViewerPerDay` seen (20 opens) per viewer and member in 24 h.
- GET /featured/me: plan, monthly and daily allowance, used and remaining
  (the month runs from the member's monthly billing anniversary while a paid
  term is active or in grace, otherwise the UTC calendar month; days are UTC),
  monthStartedAt, the current feature with counted appearances, distinct
  viewers and opens, and the member's posts that can still be featured.
- POST /featured/activate `{ postId }` (CSRF): the member's own published
  public post, within `claimHours` of publishing, never used before. Starts a
  `windowHours` window, or extends the open one from now with the new post
  first (Ultra keeps the previous post as the second). 403 below Max; 409 for
  a used post, an old post, a used allowance or an open staff pick. Audited.
- GET /admin/featured (moderator or admin): settings, staff limit and features
  open or ended in the last 30 days with source, plan, appearances and opens.
- POST /admin/featured `{ postId, days: 1-30, countryCode? }` and POST
  /admin/featured/:id/end: staff picks as before, at most 10 open staff picks.
- PUT /admin/featured/settings (admin, recent password, CSRF): the whole
  settings object; daily may not exceed monthly. Audited with before and after.

## Plans and billing (M-052)

Payments run through headless WooCommerce; see [BILLING-WOOCOMMERCE.md](BILLING-WOOCOMMERCE.md).

| Method and path | Who | Result |
| --- | --- | --- |
| `GET /api/plans` | Anyone | Currency, offered intervals, every plan's prices, summary and allowances, reminder/grace/cleanup days, and whether checkout is open (`checkout.available`, `reason`, `testPayments`). |
| `GET /api/billing/me` | Signed in | The catalogue plus the account's plan, `canManage` (owner, not curated), current `term` (interval, status `active`/`grace`/`lapsed`, `anchorAt`, `paidThrough`, `graceEndsAt`, scheduled change) and the last ten invoices. |
| `POST /api/billing/quote` `{plan, interval}` | Signed in | `{action:"pay", kind, amount, currency, periodEnd}` or `{action:"schedule"|"none", message}`. Changes nothing. M-190: with `pay` and `schedule` also `review` (type, both plans, `payNow`, `starts`, `startsAt`, `covers`, `nextPayment`, `overYear`, `gains`, `losses`, `replaces`), `effects` (what happens to what the member has, in sentences) and `agreed` (`{id, at, digest}`), the stamp to send with the choice. |
| `POST /api/billing/choose` `{plan, interval, agreed, payWith?}` | Owner, CSRF | M-190: `agreed` is the quote's stamp, required and good for 15 minutes. 409 `plan_preview_changed` means something differs and nothing changed: ask for a new quote. 409 `plan_payment_preparing` means the same confirmation is still being handled: send it again. Repeating a confirmation returns its first invoice and never charges twice. Schedules a downgrade or interval change, or creates an invoice and a payment with the configured provider (M-119): a WooCommerce order, or a Paystack transaction whose `paymentUrl` is Paystack's hosted checkout (`https://checkout.paystack.com/…`, card and Mobile Money). Returns `{action:"pay", invoice, amount, currency, paymentUrl}`. 503 when checkout is closed or the provider does not answer (nothing charged); 400 with Paystack when the sign-in has no email for the receipt. A newer choice voids an unpaid one. The catalogue's `checkout.provider` says `woocommerce` or `paystack`. |
| `GET /api/billing/invoices/:id` | Owner of the invoice | The invoice; asks the provider (WooCommerce, Paystack or Medusa) first while it is waiting. `confirming: true` (M-150) means the money has arrived and the order is being finished: `paymentUrl` is null, and choosing or cancelling answers 409. |
| `DELETE /api/billing/invoices/:id` | Owner, CSRF | Cancels a waiting invoice and its WooCommerce order. |
| `POST /api/billing/woocommerce/webhook` | WooCommerce | Raw body, `X-WC-Webhook-Signature` checked; 403 on a bad signature; duplicates by `X-WC-Webhook-Delivery-ID` are ignored. The order is read back before any change. |
| `POST /api/billing/paystack/webhook` | Paystack | M-119. Raw body; `x-paystack-signature` must be the hex HMAC-SHA512 of the body with the secret key, else 403; 503 when Paystack keys are not usable. Every delivery is recorded in `billing_events` (source `paystack`, event, reference, outcome). Only `charge.success` for a Matlao reference acts, and only after `GET /transaction/verify/:reference` says `success` with the invoice's amount (pesewas), currency and key mode; a mismatch goes to staff review, never applied. A repeat of a delivery that reached a final outcome answers `{received:true, duplicate:true}`. 503 when Paystack cannot be reached, so Paystack retries. |
| `GET /api/billing/paystack/callback?reference=` | Anyone (Paystack's return) | M-119. Verifies the reference with Paystack and applies a verified payment once, then answers 303 to `/plans/?payment=paid|pending|review|unknown`. Reveals nothing; the browser's return is never proof of payment. |
| `POST /api/billing/medusa/webhook` | Medusa | M-150. Raw body; `x-medusa-signature` must be base64 HMAC-SHA256 of `x-medusa-timestamp` + `.` + body with the shared secret, at most five minutes old, else 403; 503 when not set up or when the payment is not settled yet, so Medusa sends it again. The body only names an invoice: the payment is read back from Medusa before any change. Recorded once per message `id` in `billing_events` (source `medusa`). |
| `GET /api/billing/medusa/return?reference=` | Anyone (Paystack's return) | M-150. Reads the payment back from Medusa, applies it once, then 303 to `/plans/?payment=paid|confirming|pending|review|unknown`. Proves nothing by itself. |
| `GET /api/admin/billing` | Admin | M-150: `server.provider` may be `medusa`; `server.medusa` is `{ready, problem, webhookPath, returnPath}`; invoices add `medusaOrder` (the order number in Medusa Admin). Settings, server mode, WooCommerce origin, paid memberships and recent invoices (needs-review first). M-119: `server.provider` (`woocommerce`/`paystack`) and `server.paystack` `{secretKeySet, publicKeySet, ready, problem, webhookPath, callbackPath}`: whether keys are set, never their values. Invoices carry `provider` and `paystackReference`. |
| `PUT /api/admin/billing/plans` `{plans}` | Admin, recent password | Saves prices, summaries and allowances; audited `admin.plans_changed`. |
| `PUT /api/admin/billing/settings` | Admin, recent password | Saves reminder days, grace and cleanup days, intervals and the checkout switch; audited `admin.billing_changed`. |
| `PUT /api/admin/billing/business` | Admin, recent password | M-131: `{promoteCreditMinor: {Pro, Max, Ultra}, extraSeatMinor, extraSeatsOnSale}` in pesewas (`extraSeatsOnSale` defaults to false, M-156), or `{reset: true}`; audited `admin.business_changed`. `GET /api/plans`, `GET /api/billing/me` and `GET /api/admin/billing` return it as `business` (`seatsCharged` says whether extra seats can be bought). |
| `POST /api/billing/extra-seats` | Owner acting for an organisation, CSRF | M-156: buys extra team seats from the organisation's wallet: `{id, seats, months, totalMinor}`, or `{id, renews, months, totalMinor}` to keep paid ones for longer. `id` is a new UUID made by the page: sending it again returns the same purchase and never pays twice. `totalMinor` must be the current price. Returns `{id, seats, totalMinor, currency, until, simulated, message}`. 503 while not on sale; 409 when the price changed, the wallet is short or the seats were already kept. |
| `POST /api/promotions/:id/credit` | Member, CSRF | M-131: pays a draft in full from this month's Promote credit (paid Pro/Max/Ultra only; credit is not wallet money, pays Promote only, ends with the calendar month). Declined or unspent budget goes back to that month's credit, never the wallet. `GET /api/promotions/me` returns `planCredit` (`month, plan, currency, grantedMinor, usedMinor, availableMinor, reason, lapsesAt`). |
| `PUT /api/promotions/:id/audience` `{country, placeId, interests, hours, frequencyCap, placements}` | Payer's owner or editor, CSRF | M-226: changes who sees a campaign that runs, or that ended with budget it can still run (`canChangeAudience`). Charges nothing and keeps the post, prices, dates and counts. 409 for any other status, or for a new place that too few people explored; 400 for one area without `search` in `placements`. The same audience again changes nothing. Answers the campaign. |
| `GET /api/promotions/ideas` | Member | M-226: `{campaigns: [{campaignId, ideas: [{kind, name, added?, audience}]}]}` for at most five of the payer's slow campaigns. `kind` is `country`, `place`, `interests`, `hours`, `placements` or `widest`; `audience` is the whole body for the request above. An idea is there only when Matlao's own counts show at least five and a quarter more visits for it; an empty list means none does. |
| `delivery.bookings` on every campaign | As the campaign | A number, or null when the payer promotes somebody else's post or service, or takes no bookings. Bookings of any of the payer's own services, made within `attributionHours` of a view by a member who saw the campaign, with the booking fee paid and not refunded. Never charged (M-226). |
| `POST /api/promotions/bundle/quote` `{postIds, targets: [{country, placeId}], budget}` | Member | M-108: prices every post in every place without saving: `items` with any `problem`, `totalMinor`, `baseImpressionMicros`, `clickMultiplier`, `deliveryDays`, `walletMinor`, `checkout`, and `agreed` `{id, at, digest}`, the stamp of exactly this answer. |
| `POST /api/promotions/bundle/wallet` and `/checkout` | Owner or editor, CSRF | M-108: the same body with the quote's `agreed`. Buys all or nothing. 409 `bundle_quote_changed`, and nothing charged, when `agreed` is missing, older than 15 minutes, or prices, days, posts, places or budget differ from it. `agreed.id` becomes the bundle's id, so a repeated request answers with the first purchase and its real `status`; a cancelled one, or one for other posts or budgets, is a 409. `POST /api/promotions` takes `seen` `{baseImpressionMicros, maxMultiple, deliveryDays}` from its quote (optional, for pages of the release before): 409 and no draft when they differ. |
| `POST /api/admin/billing/invoices/:id/check` | Admin, CSRF | Reads the WooCommerce order, or verifies the Paystack transaction, now. |
| `POST /api/admin/billing/invoices/:id/resolve` `{note}` | Admin, recent password | Closes an invoice that needed a person, with what was done. |

## Data & Intelligence plans and the business pilot (M-135)

A separate, prepaid range beside the member plans: `reports`, `pro`, `enterprise` (Insight Reports, Insight Pro, Insight Enterprise). Prices are admin-set test prices (`commercial_settings` key `intelligence`). It never changes `accounts.plan`. Paystack only (or `simulate` on staging); the Paystack reference is `mtl-intel-<invoice id>`, kept on `intel_invoices`.

| Method and path | Who | Result |
| --- | --- | --- |
| `GET /api/intelligence/plans` | Anyone | `currency`, `testPrices`, `terms` `[1,3,12]`, `plans[]` (`plan`, `name`, `prices.monthly/quarterly/annual` for 1/3/12 months, `fromPrice`, `summary`, `audience`, `features`, `seats`), `checkout` `{available, reason, simulated, testPayments}`, `rules` (aggregated only, groups of 50+). |
| `GET /api/intelligence/me` | Signed in | The catalogue plus `subscription` (`plan`, `name`, `status` `active`/`lapsed`, `paidThrough`), `canBuy` (owner, not curated), `billTo` (from the last paid invoice, else the account) and the last 20 invoices. One read for the page. |
| `POST /api/intelligence/quote` `{plan, months}` | Signed in | `{action:"pay", kind:"new"|"renewal"|"upgrade", amount, currency, periodStart, periodEnd, carriedDays}` or `{action:"none", message}`. Renewal starts at the paid date; an upgrade starts now and carries the days left at the monthly price ratio; a downgrade waits until the plan ends. |
| `POST /api/intelligence/checkout` `{plan, months, agreed, billTo:{name, organisation, address, taxId, email}}` | Owner, CSRF | `agreed` as for `POST /api/billing/choose` (M-190); the quote carries `review`, `effects` and `agreed`. Makes a numbered invoice (`MDI-<year>-<000001>`) and a Paystack transaction; `{action:"pay", invoice, number, amount, currency, paymentUrl, simulated}`. A newer checkout voids an unpaid one. 503 when checkout is closed (also on the live server while `testPrices` is on). |
| `GET /api/intelligence/invoices/:id` | Members of the account, or admins | The full invoice: `billTo`, `issuer` (as it stood when issued), `lines`, `total`, `taxNote`, `reference`. Verifies with Paystack first while it waits. |
| `POST /api/intelligence/invoices/:id/simulate` | Owner, CSRF, staging only | Records a labelled simulated payment. |
| `DELETE /api/intelligence/invoices/:id` | Owner, CSRF | Cancels a waiting invoice. |
| `GET /api/intelligence/paystack/callback?reference=` | Anyone (Paystack's return) | Verifies, applies once, 303 to `/intelligence/?payment=paid|pending|review|unknown`. Webhooks use `POST /api/billing/paystack/webhook`, which passes `mtl-intel-` references on. |
| `GET /api/intelligence/reports` | Anyone | M-156: published reports, newest first: `{staging, reports: [{id, kind, period, title, summary, publishedAt}]}`. |
| `GET /api/intelligence/reports/:id` | Accounts with an active plan; admins also read drafts | The report plus `draft`, `staging`, `countedAt`, `minimumGroup`, `figures[]` (`key`, `title`, `about`, `note` when there is no figure for another reason than too few people, `currency`, `tooSmall` lines, `rows[] {id for a priced place, name, people, low, high}`) and `findings[]` (`heading`, `text`, `source`, `url`, `date`). Every `people` is at least 50 and rounded down to ten. 403 without a plan, 404 for a draft. |
| `GET /api/admin/intelligence/reports` | Admin | Drafts and published reports, with `version`, `announced`, `leftOut` and how many lines were too small. |
| `POST /api/admin/intelligence/reports` `{kind: "month"|"quarter", start: "YYYY-MM"}` | Admin, CSRF | Counts a finished period and starts a draft. One report for each period. |
| `PUT` / `DELETE /api/admin/intelligence/reports/:id` | Admin, CSRF | Changes a draft: `{version, title, summary, findings, leftOut, recount}`; figures sent by the page are ignored. 409 when someone else changed it. Deletes a draft that plan holders were never told about. |
| `POST /api/admin/intelligence/reports/:id/publish` `{version}`, `/withdraw` | Admin, recent password | Publishes, telling plan holders once, or takes the report back to draft. |
| `GET /api/admin/intelligence` | Admin | Settings, server state, totals (paid and simulated), plan holders, invoices (needs-review first). |
| `PUT /api/admin/intelligence/settings` | Admin, recent password | Saves plans, prices, switches and the invoice seller block; audited `admin.intelligence_changed`. |
| `POST /api/admin/intelligence/invoices/:id/check` | Admin, CSRF | Verifies the Paystack transaction now. |
| `POST /api/admin/intelligence/invoices/:id/resolve` `{note}` | Admin, recent password | Closes an invoice that needed a person. |
| `GET /api/billing/pilot` | Signed in | The pilot offer (`plan`, `months`, `cap`, `left`, `endsOn`), this account's claim, `canClaim` and the reason it can't. |
| `POST /api/billing/pilot/claim` `{agreed}` | Owner, CSRF | `agreed` comes from `GET /api/billing/pilot`, with `review` and `effects`, while the offer can be claimed (M-190). Starts a monthly term of the pilot plan with the free months covered (no invoice, no charge). Once per account; refused after the cap or end date, for non-businesses, and for accounts already on a paid term. |
| `GET /api/admin/pilot`, `PUT /api/admin/pilot` | Admin (PUT: recent password) | Pilot settings (`enabled`, `plan`, `months`, `cap`, `endsOn`, `who`) and claims in order; audited `admin.pilot_changed`. |

## Official shop (M-057)

**Where the Shop is hidden (M-218)** every address under `/api/shop`, `/api/out/store/`, `/api/out/flairoc/` and `/api/commerce/events` answers 404 "This page is not available.", for staff too. Exceptions: `GET /api/shop/hides`, `GET /api/shop/demand` and `POST /api/shop/stores/:key/conversions`, which other systems call with their own token, and everything under `/api/admin/`. API answers carry `Matlao-Shop: on` or `off` (not the error, policy and metrics reports, and not while the database is away at the start); Activity leaves out news of the Shop where it is off.

| Method and path | Who | Result |
| --- | --- | --- |
| `GET /api/shop` | Anyone | Market settings (countries, delivery, pickup, FLAIROC links, domains), products in stock (`id` is `woo-<n>` or, on simulated staging, `sample-<name>`), `source` (`woocommerce`, `sample`, `none`), `reason`, `incomplete` (a store did not answer, M-146), `payments.simulated`. M-075: optional `q`, `category`, `sort` (`featured`, `newest`, `price-asc`, `price-desc`; official products only, each currency sorted on its own with GHS first, M-146), `stock=any` (include sold out in `products`) and `source` (`matlao`, `flairoc`); adds `categories` and `query`. M-224: without `stock=any`, `soldOut` lists the sold-out products that fit the same request, at most 24, apart from `products`, so only the shelf shows them. No parameters gives the earlier answer with `soldOut` beside it. M-077: a variable product has `variable: true`, `price` as its lowest buyable price (shown "From"), `stock` summed over variations, `variationAttributes` `[{name, options}]` and `variations` `[{id: "woo-<parent>-<variation>", attributes: {name: option}, price, stock, image, sku}]`. |
| `GET /api/shop/products/:id` | Anyone | M-075: one official product with `images`, `details` (plain text), `sku`, `attributes`, `categories`, `stock` (0 when sold out), up to six in-stock `related` products from the same category, and the pickup and delivery settings. M-077: a variation id opens its parent with `selected` set to that variation (`null` otherwise). 404 when not offered or the shop is closed; 503 when WooCommerce cannot be reached. |
| `GET /api/shop/pictures/:id/:width.webp` | Anyone | M-229: a small copy (400 or 800 pixels wide) of a product photo, for a browser to keep for a week. The addresses come in `images[].sizes`; `:id` names a photo of a product in the shop, and nothing else can be fetched. 302 to the shop's own photo when no copy can be made, 404 for an unknown photo or width. |
| `GET /api/shop/bag` | Signed in | Bag lines with current price and availability, total, and the last 30 orders. M-243: and `places`, the saved delivery addresses `[{id,kind,name,area,address,phone,usual}]` (empty for a viewer). M-077: each line also has `options` ("Length: 20 in · Colour: 1B", empty for simple products) and `pageId`. |
| `PUT /api/shop/bag/:productId` `{quantity}` | Signed in, CSRF | Sets a quantity (0 removes); checks stock and that the shop is open. M-077: a variation id (`woo-<parent>-<variation>`) is checked against that variation's own price and stock; a variable product's own id answers 400 "Choose the options for this product first." |
| `POST /api/shop/bag/:productId` `{add}` | Signed in, CSRF | M-144: adds 1 to 99 to what the bag holds now, with the same checks as `PUT`, and answers with the bag. 409 when that would be more than the shop has, or more than 99; nothing is added then. Not safe to repeat after a lost answer: read the bag first. |
| `GET /api/shop/saves` | Signed in | M-145: saved products, newest first, at most 200: `{ids, products, saves:[{productId,notifyStock,notifyPrice,savedAt}], reachable, max}`. Sold-out products stay (stock 0); hidden or no longer offered ones leave the list. M-146: when only a product's own store does not answer, its id stays in `ids` and `saves` and is listed in `unreachableIds`. While the shop cannot be read (`reachable:false`), `ids` keeps every saved id except products staff hid, and `products` is empty. |
| `PUT /api/shop/saves/:productId` `{notifyStock?, notifyPrice?}` | Signed in, CSRF | M-145: saves a product, or changes its notices; omitted notices keep their value (off for a new save). Answers like `GET`. 400 bad id or non-boolean notice, 404 not offered, 409 over 200, 503 when the product's store does not answer (M-146). The worker sends at most one notice a day per saved product: "Back in stock" when a sold-out product returns, "Price dropped" when an in-stock price falls in the same currency. |
| `DELETE /api/shop/saves/:productId` | Signed in, CSRF | M-145: removes a saved product. Answers like `GET`. |
| `POST /api/shop/places` `{kind, name, area, address, phone, usual?}` | Signed in, CSRF | M-243: keeps a delivery address. `kind` is `address` (a listed delivery area and a street) or `station` (the town in `area`, the Accra bus station in `address`), checked as at checkout. Answers `{id, places}`. 400 incomplete or an area not delivered to, 403 for a viewer or a curated account, 409 for a name already used, the same address again, or more than 20. |
| `PUT /api/shop/places/:id` with the same fields | Signed in, CSRF | M-243: changes one; its kind stays. Without `usual` that mark stays as it was. 404 when it is not this account's. |
| `DELETE /api/shop/places/:id` | Signed in, CSRF | M-243: removes one; fine when it is already gone. Answers `{places}`. |
| `GET /api/shop/requests` | Signed in | M-182: the member's own requests, newest first, at most 50: `{requests:[{id, productId, title, details, quantity, forBusiness, area, neededBy, status, answer, askedAt, updatedAt}]}`; `status` is `open`, `sourcing`, `available` or `declined`. |
| `POST /api/shop/requests` `{productId? or title, quantity, forBusiness?, area?, neededBy?, details?}` | Signed in, CSRF | M-182: asks the shop for something. Asking again for the same product or words changes the waiting request. 400 wrong number (1 to 100,000), date or words; 404 product not in the shop; 409 when the shop has that many, up to 99, and it is not for a business, or when 20 requests wait; 503 when the product's shop does not answer. |
| `DELETE /api/shop/requests/:id` | Signed in, CSRF | M-182: erases one of the member's own requests. Answers like `GET`. |
| `GET`, `POST /api/admin/shop/requests` `{key, status, answer?}` | Staff with `shop.orders` | M-182: waiting requests added up by topic, with who asked; `POST` gives everybody who waits for a topic one answer (`sourcing`, `available`, `declined`, which needs a reason) and answers `{told}`. M-184: each topic has `purchasing`: `{reference, status, expectedBy, refused, unsure, missing, stuck}` or null: of all its lines in ERPNext the one that needs staff most, otherwise the newest. `unsure`: it is ordered, but only ERPNext knows how many. `missing`: how many of what people wait for were on lines that purchasing closed or deleted. `stuck`: how many came a day ago or longer while the people they were for still lack them. |
| `POST /api/admin/shop/requests/ordered` `{key, reference, quantity}` | Staff with `shop.orders` | M-184: the number that ERPNext shows for the line `purchasing.reference` of a topic whose `purchasing.unsure` is true, 1 to 100,000. Until then nothing more of it is ordered. Answers `{quantity}`; 409 when the number of that line is not needed any more. It is saved for good, so the page asks once more when it differs from what people wait for. |
| `POST /api/admin/shop/requests/again` `{key, quantity}` | Staff with `shop.orders` | M-184: the goods that came were sold to others, so purchasing is asked for them once more in the next round. `quantity` is the `purchasing.stuck` that staff saw. Answers `{quantity}`; 409 when it is another number by now, so a second press asks for nothing. |
| `GET /api/shop/demand` | `Authorization: Bearer <MATLAO_SHOP_HIDES_TOKEN>` | M-182: for the purchasing team: `{demand:[{key, productId, medusa:{product,variant}, sku, title, people, quantity, businessPeople, businessQuantity, neededBy, status, firstAskedAt, lastAskedAt}]}`. No names, areas or notes. Something typed in words is listed only once staff set it to `sourcing`. 401 without a valid token or when the token is unset. |
| `GET /api/shop/products/:id/reviews` | Anyone | M-146: `{productId, summary:{count,average}, items:[{id,reviewer,mine,rating,body,createdAt,editedAt}], mayReview}`, the viewer's own first, then newest, at most 100. An option's id gives its product's reviews. People who blocked each other do not see each other's; the summary is the same for everyone. A deactivated account's review is left out of both until it is back. |
| `PUT /api/shop/products/:id/review` `{rating, body}` | Signed in, CSRF | M-146: writes or changes the account's one review (1 to 5, up to 3,000 characters). Answers like `GET`. 403 unless the account received the product, 409 once staff moderated the review. |
| `DELETE /api/shop/products/:id/review` | Signed in, CSRF | M-146: takes the account's own review back. Answers like `GET`. 409 while staff look at it or once they moderated it. |
| `GET /api/shop/compare?ids=a,b` | Anyone | M-146: up to 4 products in the order given, sold out or not (404 while the official shop is closed): `{products, reviews:{id:{count,average}}, missing, incomplete}`. |
| `POST /api/shop/checkout` `{method, market, country, area, accept, bagSnapshot}` | Signed in, CSRF | Rechecks the bag and makes the order: a WooCommerce goods order with `goodsPaymentUrl`, or on simulated staging an order already paid. M-077: a variation line is sent to WooCommerce with `product_id`, `variation_id` and `quantity`, and stored with its `options`. |
| `GET /api/shop/checkout-options?seller=` | Signed in | M-151: `{options:[{code,kind,method,title,description,price,notice,day,arrives}], momo, goods, lines}` (`notice` names coming days without next-day or same-day delivery, or is empty; `day` is the date the choice arrives if it is paid for now and `arrives` says it in a sentence, null and empty when Medusa does not send the hours and its list of closed days; same-day is left out once it cannot arrive today and next-day is offered; `goods` is what Medusa charges for the items, or null; M-158: `lines` is `[{productId, quantity, amount}]`, what it charges for each line, or null) for one seller's part of the bag, from Medusa. `kind` is `same-day`, `next-day`, `station`, `delivery` or `pickup`. The web app adds a `bag` value that changes with the bag; the server ignores it. M-158: 409 names an item that has left the shop. Lines of a Medusa order carry `amount`, what the whole line cost. |
| `GET /api/shop/orders/:id/momo` | Order owner | M-151: the MoMo payment as Medusa states it: status, `message`, account, amount, time left and whether more time can be added. Never cached. |
| `POST /api/shop/orders/:id/momo/extend` | Order owner, CSRF | M-151: asks Medusa for the one extension. Answers like `GET`. |
| `POST /api/shop/orders/:id/momo/proof` | Order owner, CSRF | M-151: the transaction ID and a PNG, JPEG or WebP screenshot, both required, passed to Medusa and not stored. JSON up to 2 MB on this path only. Answers like `GET`. `momo.canCancel` is true once the connected Medusa lets the shopper cancel (it sends `can_cancel` and `cancelled_by`), and `momo.cancelledBy` says who ended it (M-224). |
| `POST /api/shop/orders/:id/steps` `{action}` | Order owner, CSRF | `accept-quote` (makes the WooCommerce delivery order; 409 once the quote has expired), `decline-quote`, `switch-pickup` (409 when an item carries `no-pickup`), and after expiry `request-quote` (M-087); on simulated orders also `issue-quote`, `pay-delivery`, `confirm-refund`. Orders carry `quoteExpiresAt` and may be in stage `quote-expired` (M-087). `cancel` (M-224), for a Medusa order that is not paid: the payment is asked about first. Plainly unpaid, it closes and its items go back in the bag; already paid or closed, the order comes back as it stands; 409 while a payment may have been made or once MoMo proof was sent; 503 when nobody can say, and nothing changes. Orders carry `canCancel` and `closedBecause` (`you`, `unpaid` or null). |
| `GET /api/availability` | Anyone | M-218: `{shop}`, whether a visitor from this country has a Shop. For Matlao's own web server; pages read the `Matlao-Shop` header instead. |
| `GET /api/admin/shop/availability` | Admin | M-218: `{settings:{enabled,hiddenCountries,showUnknown}, updatedAt, countries:[{code,name,members}], openOrders, seenIn}` (`seenIn` is the country the admin is seen in, or null). |
| `PUT /api/admin/shop/availability` `{enabled, hiddenCountries, showUnknown, updatedAt}` | Admin, recent password | M-218: saves it, audited `admin.shop_visibility`. 409 when somebody saved since `updatedAt` was read. |
| `GET /api/admin/shop` · `PUT /api/admin/shop/settings` | Admin (settings: recent password) | Settings, catalogue source and orders; saves settings, audited `admin.shop_changed`. |
| `GET /api/admin/shop/orders?show=&find=` | Staff with `shop.orders` | M-185: orders with their `task` (`person`, `momo`, `refund`, `quote`, `send`, `prepare` or null) and `counts` of each and of `waiting`. Without `show`: everything that has a task, longest waiting first. `show` is a task, `waiting` or `all`; `find` looks for an order number, the start of a reference or a name in all orders. At most 100. |
| `GET /api/admin/shop/orders/:id?show=` | Staff with `shop.orders` | M-185: `{order, history: [{at, action, to, by, self}], next, medusa: {order, momo} or null}`. `next` is the next order with a task, of the kind in `show` first. |
| `POST /api/admin/shop/orders/:id/steps` `{action, amount?}` | Admin, CSRF | `issue-quote` with an amount (also from `quote-expired`; valid for `quoteValidityHours`), `dispatch`, `collected`, and `confirm-refund` for simulated orders. |

M-151: for a connected Medusa store, `POST /api/shop/checkout` also takes `deliveryOption` (a `code` from `checkout-options`), `deliveryPrice` and `total` (the prices the member saw), `deliveryDay` (the day the member saw) and `payment` (`momo`, or Paystack when absent). 409 with the bag kept when the choice is gone, its price or its day moved, or another MoMo order is still unpaid. The same 409 carries Medusa's own sentence when it refuses manual MoMo for this basket or person (CETECH_Medusa CM-045: at most 10 pieces of one product, one unpaid MoMo order for each email or phone); the member can pay the same bag with Paystack. Orders add `deliveryOption` `{code,name}`, `due` `{date, words, passed}` (the promised day of a paid same-day or next-day delivery that is still to come, counted from the payment with the terms kept at checkout, migration 0142; `words` is "today, …", "tomorrow, …" or "on …", `passed` is true from the day after; otherwise null; member and staff orders alike), `payment`, `momoExpiresAt` and `momoSubmittedAt`.

M-178: for a connected Medusa store, `POST /api/shop/checkout` takes an optional `whatsapp` for a delivery (a pickup's `phone` already is one; 400 when it is not a number) and `saveWhatsapp: true` to keep it in the account. Orders add `whatsapp` for the member and staff.

M-243: for a connected Medusa store, `POST /api/shop/checkout` takes an optional `savedPlace` (the ID of a saved address) for a delivery. The words sent still decide where the order goes. The ID only lets the server refuse, with 409 and the bag kept, when that address was removed or now says something else.

M-087: shop settings also carry `quoteValidityHours` (1–720, default 72) and `feedGroupEvery` (0 = off, or 4–50; default 12). A settings save without them keeps the stored values. See [order lifecycle](commerce/ORDER-LIFECYCLE.md).

WooCommerce order webhooks for shop orders arrive at `POST /api/billing/woocommerce/webhook` (M-052).

### Connected stores (M-117)

The shop reads any number of connected stores at once, set in `MATLAO_SHOP_STORES` (a JSON list, at most 20): `{key, kind: "medusa"|"woocommerce", mode: "sell"|"redirect", label, url, publishableKey?, paymentProvider?, manualPayment?, productUrl?, seller?, salesChannel?, categories?}`. `categories` (M-145) limits a WooCommerce redirect store to products in one of those category names (case ignored), so FLAIROC's broad shop lists only Wigs and Hair Accessories. `seller` (M-124) is the company code that sells every order of a Medusa store; it defaults to `cb` (Consolidated Businesses). `salesChannel` (M-157) is this shop's sales channel id in that Medusa (`sc_...`). Unset, as today, nothing changes. Set, the seller of each variant is read from `metadata.cetech_sellers[salesChannel][currency]` (`company`, `company_name`): a missing or empty field means `metadata.company` as before, and a field that names nobody for this channel and currency keeps the variant out of the shop. An entry with a malformed `salesChannel` is left out and named on Admin › Shop. The original WooCommerce store (`WOOCOMMERCE_*`) stays as store `woo` (turn off with `MATLAO_SHOP_LEGACY_WOO=off`). Every store's products appear in one catalogue.

- Product ids: `med-<store>-variant_…`, `med-<store>-prod_…[-variant_…]` for Medusa, `wcs-<store>-<n>` for a WooCommerce store read through its public Store API (redirect only for now). Products carry `store` `{key, label, mode}` and, from Medusa, `company` and `companyName`. `source` may be `stores`.
- `GET /api/out/store/:id`: anyone; records a `store_outbound` commerce event and answers 302 to the product's page on its own store. 404 when the product is not listed. A signed-out robot that names itself is redirected without being counted or charged. Member answers never carry the address itself.
- Bag lines carry `seller` `{group, label}`: group `woo` or the store key (M-124; it was `<store>:<company>` under M-117), label the store's label; an item no longer offered gets `<store>:unknown`. A redirect product cannot be put in the bag (400 "Buy this on <label>.").
- `POST /api/shop/checkout` takes optional `seller` (a group). One checkout covers one store; the bag keeps other stores' items. With several stores and none chosen: 409. M-124: every item of one Medusa store goes in one cart, one Paystack payment and one Medusa order, whatever company supplied it; the order's `company` is the store's seller company and lines carry no company. A Medusa checkout prices goods and delivery together before payment (the shipping option coded `<seller>-delivery` or `<seller>-pickup`), returns an order with `backend: "medusa"`, `amountDue` and `goodsPaymentUrl` (Paystack); 503 "Nothing was charged…" when Medusa cannot be reached.
- `POST /api/shop/orders/:id/steps` `{action: "check-payment"}` asks Medusa to finish a paid order; a Medusa order allows only `check-payment` and `cancel` (member) and `dispatch`/`collected` (admin). Unpaid Medusa orders are checked by the worker and cancelled after 24 hours, or 48 when Medusa gives no clear answer about the payment (M-224); a paid total that differs from what the member saw goes to `needs-review`.
- M-143: a delivery checkout from a Medusa store also needs `phone` (Ghana number, stored as `+233XXXXXXXXX`) and `address` (5 to 200 characters), and `area` must be one of `settings.deliveryAreas`; otherwise 400 and nothing is created. Orders carry `phone`, `address`, `readyAt`, `deliveredAt`, `refunded` (confirmed so far; `refund` stays the amount due or finally refunded) and `checkingPayment` (closed, but a late payment is still looked for; since M-187 also on an `awaiting-payment` order that Medusa refuses to place, which must not be offered for payment). Admin orders add `paymentRefusal`. `POST /api/admin/shop/orders/:id/steps` adds `ready` (a paid pickup order is ready to collect) and `resume` (a Medusa order in `needs-review` goes on; 409 unless Medusa still shows it paid and not refunded). Admin settings take an optional `deliveryAreas` list (up to 200; absent keeps the stored one).
- Owner and source (M-124 addendum): Medusa products carry `owner {code, name}` from `metadata.owner`/`owner_name`, else the selling company. Order lines carry `owner`, `ownerName` and `source` (store key, `woo` for the original store); each Medusa cart line is sent with `metadata {matlao_source, owner, owner_name}`. One checkout covers every owner in a store.
- Orders carry `orderNumber` (M-124, migration 0073): Medusa's `display_id` once the order is placed, else null. It is the "Store order number" on ERPNext's documents, so members and staff quote the same number.
- `GET /api/admin/shop` adds `stores {list, problems}`.
- Product facts from a connected Medusa store (M-161). `GET /api/shop/products/:id` and `GET /api/shop/compare` give each specification in `attributes` with the PIM's `code` and, when it has one, its `group`; `options` holds the value with its unit. A variation carries only what differs in `facts`: the same `code` wins over the product's, and empty `options` mean that the detail does not apply to it. `variationAttributes` lists every value on sale. `was` (the price before a sale, only while Medusa names a sale price list) and `unit` ("yard", "pack of 6"; absent for one piece) stand on the product, or on each variation when there are choices. Lists (`GET /api/shop`, `related`, saved products) leave coded specifications out, except a condition other than new and known faults; search still looks through them.
- Prices for several (M-183). A Medusa product, or each variation when there are choices, may carry `steps: [{from, to, price}]`: what one costs when `from` to `to` are bought (`to: null` means any more). They come from the variant's own price rows with a minimum or maximum quantity; rows of a price list or with a rule are left out. Absent when there are none or when Medusa may charge something else (an overriding list, a list or a rule with its own steps, a price of one from another row). `unitPrice` in the bag and in an order is the price for that line's quantity; Medusa's own cart total is still what is charged.
- Wholesale, delivery wishes and the last day to collect (M-184). A product or variation may carry `wholesaleFrom` (`metadata.cetech_wholesale_from`): from this number the shop gives a wholesale price on asking. A product may carry `pickupOnly: true` or `askFirst: true`, from `metadata.cetech_delivery_wish`: one word, or an object by sales channel id read with the store's `salesChannel`; `pick_up_only` and `not_delivered` mean collected only, `ask_first` means that the shop is asked before it can be bought, and any other word changes nothing. One `pickupOnly` item makes the whole order a pickup: checkout options then list pickup only and name the items in `pickupOnly`, and a delivery checkout answers 409. An `askFirst` item answers 409 when it is put in the bag or checked out, and a bag line of one has `askFirst: true`. An order has `collectBy` (YYYY-MM-DD or null), the latest `cetech_collect_by` of its fulfilments that were not cancelled.
- Requests to purchasing (M-184). The worker sends what members wait for (M-182) to the Commerce Bridge's door for customer requests, every five minutes, when `MATLAO_PURCHASING_URL` and `MATLAO_PURCHASING_LOGIN` are set: `receive`, `statuses` and `told` under `/api/method/cetech_commerce_bridge.customer_requests.`. One line for each thing, with how many and how many people, never who. The contract is the Bridge's `docs/CUSTOMER_REQUESTS.md`.
- Content chosen for Matlao in the PIM (M-181). `title`, `description`, `details` and `images` of a connected Medusa product are those chosen for Matlao when there are any. An entry of `images` may have `sizes` (`src`, `width`, smallest first), in lists only the first one. `GET /api/shop/products/:id` and `GET /api/shop/compare` add `documents` and `videos`, each `{title, url, kind?}`, when the product has any.
- Currency and seller (M-157). Shop settings carry `dollarsEnabled` (default false; a save without it keeps the stored value). While it is true, `GET /api/shop` and `GET /api/shop/products/:id` take `currency=USD`: Medusa products with a price in its dollar region, in `currency: "USD"`, with `canBuy: false` because nothing is sold in dollars yet, and no company unless `cetech_sellers` names the dollar seller; a product without a dollar price answers in cedis. Linked stores (`redirect`) that are not Medusa appear on the dollar shelf only with products they price in dollars. Products sold here then carry `seller {code, name}`, and bag and order lines `soldBy`. While it is false the parameter is ignored. Bag lines always carry `currency`. Matlao uses the `ghs` region that includes Ghana, else the first `ghs` region.
- Shop hides (M-130, migration 0077). Matlao can hide, never add. `GET /api/admin/shop` adds `hides` (active) and marks hidden products `hidden: true`. `GET /api/admin/shop/hides[?all=1]` (admin) lists hides `{id, kind: "product"|"owner", store, target, label, reason, createdAt, liftedAt, liftReason}`. `POST /api/admin/shop/hides` `{kind, target, reason (3–500), store (owner only)}` (admin): 404 when the product or owner is not in the catalogue, 409 when already hidden. `POST /api/admin/shop/hides/:id/lift` `{reason?}` (admin). Hidden products leave the catalogue, product pages, search, the bag and checkout at once. `GET /api/shop/hides` with `Authorization: Bearer <MATLAO_SHOP_HIDES_TOKEN>` gives upstream teams the active hides with `medusa {product, variant}` or `owner`, no staff names; 401 without a valid token or when the token is unset.
- A sell-mode Medusa store lists only products whose `metadata.company` equals its `seller` (M-130, Medusa CM-025; with `salesChannel` set, the seller `cetech_sellers` names), and each cart line's metadata carries `seller`. When Medusa refuses a cart item as "Not sold in this shop" (CETECH_Medusa CM-026), checkout answers 409, nothing is charged, the items go back in the bag and the unpaid order is cancelled.

### What connected stores pay (M-117 addendum, migrations 0069 and 0070)

A store with terms pays from its owner's Matlao wallet, in advance. Rates are `{kind: "percent"|"fixed", value}`: percent in basis points (100 = 1%), fixed in pesewas. A store that owes, has no owner while it has charges, has its monthly fee unpaid, or cannot pay its next click is left out of the catalogue.

- `GET /api/admin/shop/stores` (admin, fresh account): `{stores: [{key, kind, mode, label, terms|null, standing {listed, reason, owedMinor, balanceMinor}, last30Days {clicks, trackedSales}, collectedMinor, owedMinor, charges[]}]}`. `terms`: `{ownerAccountId, ownerName, currency, monthlyFeeMinor, paidUntil, saleRate, outModel: "none"|"click"|"tracked"|"both", clickRate, trackedRate, hasTrackingToken}`.
- `PUT /api/admin/shop/stores/:key` (admin, recent password): `{ownerAccountId|null, monthlyFeeMinor, saleRate, outModel, clickRate, trackedRate}`; audited as `admin.shop_store_terms`; tries the monthly fee at once. 404 when the store is not connected.
- `POST /api/admin/shop/stores/:key/steps` (admin): `{action: "renew"|"settle"|"token"}`. `token` returns `{token}` (`mts_…`) once; the old token stops working.
- `GET /api/out/store/:id` charges the click fee when the store pays per click, and adds `matlao_click=<id>` to the address when it tracks sales.
- `POST /api/shop/stores/:key/conversions` (the store, `Authorization: Bearer mts_…`): `{orderId, clickId, status: "paid"|"refunded", currency: "GHS", totalMinor}`. 200 `{recorded, reason, commissionMinor, status}`: a repeat report, a click older than 30 days or a refund never reported paid answers `recorded: false` with the reason (safe to resend). 401 without or with a wrong token; 404 for a click that did not come from Matlao to this store; 400 for a bad body or another currency. A refund credits the commission back to the wallet, or waives it while owed.

## FLAIROC, commerce events and revenue (M-073, M-074)

| Route | Who | What |
| --- | --- | --- |
| `GET /api/out/flairoc/:id?src=&market=` | Anyone | 302 to the exact stored address of a currently eligible FLAIROC product and records a `flairoc_outbound` event (not for a signed-out robot that names itself); otherwise 404 plain text. `src`: `shop`, `feed`, `explore`, `post`. |
| `POST /api/commerce/events` `{kind, surface, product}` or `{events:[…]}` | Anyone | `product_impression` or `product_view` for official products (`flairoc:` refs refused); `{counted}` (a boolean, or how many for a batch of 1 to 20, M-079). Deduplicated per visitor, kind and product for 30 minutes; 300 requests an hour per address, a batch counting once. |
| `GET /api/admin/revenue?from=&to=` | Admin | Verified revenue per currency and day, simulated, staff and held money apart, funnel counts, FLAIROC clicks, campaigns (`rows`, and `byDay` for members: day, currency, campaignsPaid, refundsMade, paid, refunded, net, M-079) and "Costs not recorded." |

`GET /api/shop` returns FLAIROC products from the current source (`settings.externalProducts`, active only): `id`, `category`, `title`, `url`, optional `image` and `updatedAt`. It never carries a FLAIROC price or currency. See [FLAIROC](commerce/FLAIROC.md) and [revenue reporting](commerce/REVENUE-REPORTING.md).

## Analytics events and insights (M-125)

| Route | Who | What |
| --- | --- | --- |
| `POST /api/events` `{events:[{name, subject, surface?}]}` | Anyone | 1 to 20 `post_viewed` (subject = post id), `profile_viewed` or `profile_shared` (subject = account id) events; `surface` defaults to `post` or `profile`. `{counted}` = how many were new. Counted only for a published public post or a visible account, never for the owner, once per visitor and subject in 30 minutes; 300 requests an hour per address. A malformed event refuses the whole batch (400). See [the event dictionary](analytics/EVENTS.md). |
| `GET /api/insights?days=7\|28\|90\|365\|1918` | Signed in | Paid by plan. Every answer has `locked` and `access` (`plan`, `periods` allowed, `parts` shown, `firstPlan`, `ladder` of every plan). Free: `{locked: true, access}` only. Otherwise `period` (`days`, `from`, `to`, `bucket` day, or month past 90 days), `totals` (postViews, profileVisits, likes, saves, comments, newFollowers, and with the plan's parts viewers and enquiries; each `{now, before}` when the plan has `change`, otherwise a number; plus `followers`), and when the plan has them `byDay`, `topPosts` (up to 5), `surfaces`; `notes`. A period the plan does not have is a 400. Default 28 days, or the plan's longest if shorter. Never names a viewer. |
| `GET /api/admin/insights/tiers` | Admin (recent sign-in) | Each plan's Insights (`tiers`: plan, periods, parts with labels), `custom` (changed from the defaults), `updatedAt`, the allowed `periods` and `parts`, and the `defaults`. |
| `PUT /api/admin/insights/tiers` | Admin (password re-check) | Body `{tiers: {<plan>: {periods, parts}}}` for all six plans, or `{reset: true}`. 400 with a reason when a plan would have less than the plan below it, a period is not 7/28/90/365/1918, or a plan with periods lacks `totals`. Audited as `admin.insight_tiers` with before and after. |
| `GET /api/admin/insights?days=7\|28\|90\|365` | Admin (recent sign-in) | Members, new members, active members, posts, enquiries, follows, views, searches and searches with no results (each `{now, before}`), `byDay`, `sources` (sign-up source with how many have paid since), `topSearches`, `emptySearches`, `topPlaces` (only words or places searched by at least 3 people), `notes`. Staff and curated accounts are left out of member counts. |
| `GET /api/admin/search-to-visit` | Admin (recent sign-in) | Eight full weeks (Monday to Sunday, UTC) and the one in progress, oldest first. `weeks[]`: `from`, `to`, `inProgress`, `searches`, `usefulSearches`, `looksOpened`, `enquiries`, `lookEnquiries`, `enquiriesDue` (at least a day old), `answeredInADay`, `bookingsPaid`, `visits`, `visitsReviewed` (M-201: visits whose client has a review of that service as a client), `makersWithNewClient`, `returningClients`. `comeback`: of the `clients` whose first visit was more than 60 `days` ago, how many `cameBack` within 60. `sharing`: `makers` with a public look and an active service, and how many ever `shared` their own page (M-202). `practice` is true where simulated bookings are counted. `notes` says how each is counted. Staff and curated accounts are left out on both sides. |

## Quick questions (M-134)

Short tap-answer questions around Matlao (migrations 0095–0097). Placements: `plans`, `promote`, `business`, `data`, `after_post`, `after_save`, `after_booking`, `after_delivery`, `rankings`. A member gets at most one question every 7 days (answered or skipped); a visitor's week is kept by the browser. Members see shares once 20 people answered (`RESULTS_FLOOR`). Answers are kept 63 months and deleted with the account.

| Route | Who | Answer |
| --- | --- | --- |
| `GET /api/surveys/next?placement=` | Anyone | `{question: {id, prompt, choices: [{key,label}], placement} \| null}`; a member inside their week also gets `until`, a member who turned questions off gets `off: true`. Only active questions placed here, for the person's audience (everyone, members, businesses, visitors), not answered before; sensitive ones only after the member's opt-in. 400 for an unknown placement. |
| `POST /api/surveys/answers` | Anyone (members send the CSRF token) | Body `{question, placement, choice}` or `{question, placement, skip: true}`, optional `subject` (uuid). Answer `{recorded, until, results}`; `results` (`total`, `enough`, `floor`, `shares` with `percent`) only for a choice on a question that shows results. A repeat or an answer inside the member's week is `recorded: false`, not an error. 404 when the question is off or not placed there, 403 when it is not for this person, 400 for an unknown choice, 429 past 30 an hour per address. |
| `GET /api/surveys/results?page=` | Anyone | Questions that show results, are not sensitive and have at least 20 answers, newest first, 20 a page: `{items: [{id, prompt, active, results}], page, more, floor}`. |
| `GET /api/surveys/settings` / `PUT` | Signed in (PUT sends the CSRF token) | `{on, sensitive, until, answered}`; PUT body `{on?, sensitive?}`. |
| `GET /api/admin/surveys` | Admin (recent sign-in) | Every question with `counts` per answer, `answered`, `skipped`, `lastWeek`, `members`, `visitors`; the placements and audiences with labels; the rules. |
| `POST /api/admin/surveys`, `PUT /api/admin/surveys/:id` | Admin (CSRF token) | Body `{prompt, choices, placements, audience, topic?, sensitive?, showResults?, active?, sort?}`, or `{active}` alone to switch. Once anyone answered, answer keys cannot be added or removed (labels may change). Audited as `admin.survey_question`. |

## Contact Matlao (M-137)

The Help page form and Admin > Contact (migration 0100). Topics: `not_working`, `account`, `payments`, `orders`, `safety`, `privacy`, `business`, `other`. Every message gets a reference `MT-` plus 6 letters or digits (no 0, O, 1, I or L). A member's answer also arrives in Activity > Updates (notification kind `contact`); a visitor is answered by email from support@. Messages are deleted with the account, and 24 months after they were answered or closed.

| Route | Who | Answer |
| --- | --- | --- |
| `GET /api/contact/topics` | Anyone | `{topics: [{key,label}], messageMin, messageMax}`. |
| `GET /api/contact/mine` | Signed in | The account's last 20 messages: `{items: [{reference, topic, topicLabel, message, link, status, reply, sentAt, answeredAt}]}`. |
| `GET /api/admin/contact?status=open\|answered\|closed\|all&sort=plan\|date&who=all\|first\|returning&offset=` | Admin or moderator; `contact.orders` (the shop role) for topic `orders` only (recent sign-in) | 50 a page. `sort=plan` (default): open `safety` messages first whatever the plan (M-215), then Ultra down to Free, visitors last, oldest first within each group. `sort=date`: oldest first. `who=first`: the sender's first message (by account, or by email for visitors); `returning`: has written before. `next` is the next offset or null; each item has `firstMessage`; `counts` per status, each item with `id`, `name`, `email` (the visitor's, or the member's sign-in email), `member` (`id`, `displayName`, `handle`, `plan`, `kind`, `country`, `joinedAt`, `deactivated`, `posts`, `messages` sent so far), `handledBy`, and the fields above. `mailReady` says whether Matlao can email; each item's `answerEmail` is `sent`, `waiting`, `failed` (five tries) or null. With only `contact.orders`: lists and counts hold topic `orders` alone, a member's `email` is null, and `messages` and `firstMessage` look at that topic only (M-215). |
| `POST /api/contact` | Anyone (members send the CSRF token) | Body `{topic, message, name?, email?, link?, clientRequestId?}`. A repeated `clientRequestId` (UUID) with the same message returns the first reference; with another message 409 (M-196). `message` 10 to 4,000 characters; a visitor must give `email`; `link` only a Matlao address (`/…`, never `//…`, or `https://…matlao.com/…`). 201 `{reference, answerIn: "matlao" \| "email"}`. 400 with a reason, 429 past 6 an hour per address. |
| `PUT /api/admin/contact/:id` | Admin or moderator; `contact.orders` for topic `orders`, 404 for any other message (CSRF token) | Body `{status, reply?, seenHandledAt?}`. `seenHandledAt` is the `answeredAt` the page showed, or null; 409 when a colleague has handled the message since (M-196). `answered` needs a reply; a new reply to a member is sent to Activity > Updates (`notified`). `open` reopens. Audited as `admin.contact_message`. A new reply to a visitor is emailed by the worker within about a minute when mail is set up (`emailed`; M-146); reopening or closing first cancels it. |

`GET /api/search` answers its posts in `items` only (M-198; the second copy, `posts`, is gone). No list carries `article`: read `GET /api/posts/:id` or `/page` for it.

`GET /api/search` also records `search_performed` for the first page of a search with words or a place, after the answer is ready.

### Metrics (M-125)

| Endpoint | Who | Notes |
|---|---|---|
| `GET /api/metrics` | `Authorization: Bearer <MATLAO_METRICS_TOKEN>` | Prometheus text format. 404 when the token is not configured, 401 for a wrong token. Request counts and durations by method, route pattern and status class; memory, event-loop delay, uptime, build revision, background jobs by status and the oldest ready job's wait. No ids, paths or accounts in labels. See docs/OPERATIONS.md. |

### Browser errors (M-126)

| Endpoint | Who | Notes |
|---|---|---|
| `POST /api/client-errors` | Anyone | Body `{type, message, stack, page}` (8 KB at most). Passed to GlitchTip when `MATLAO_ERROR_DSN` is set: type, scrubbed message, stack lines only, page path with ids replaced. At most 30 a minute from everyone. Always 204. |

### App install (M-053, M-060)

Settings live in `commercial_settings` key `install` (migration 0039): `{ bar,
moments, menu, phoneCode, hideDays }`, defaults all `true` and 7.

- GET /install/settings (public): `{ settings }`.
- POST /install/events `{ event, route, place }` (public, no sign-in, no CSRF):
  adds one to today's UTC tally in `install_counts`. `event` is one of shown,
  tapped, accepted, declined, hidden, installed, launched, guide, phone_code;
  `route` one of the web app's install routes; `place` one of bar, moment,
  menu, guide, app. Nothing about the person is stored. Over 120 steps an hour
  from one address, steps are dropped and `{ counted: false }` is returned.
- GET /admin/install?days=1-365 (moderator or admin): `{ days, settings,
  totals: [{ event, route, place, count }], weekly: [{ week, event, count }] }`.
- PUT /admin/install/settings (admin, recent password, CSRF): the settings
  object; `hideDays` 1-30. Audited with before and after.

## Notifications on devices (M-061)

- `GET /api/push/key` → `{ publicKey }` (base64url VAPID key). 503 when the server has no settings encryption key.
- `POST /api/push/subscriptions` (signed in) with the browser's `PushSubscription` JSON `{ endpoint, keys: { p256dh, auth } }`. The endpoint must be https on a known push service. A device already saved moves to the current member. At most 10 devices per member; the oldest goes.
- `DELETE /api/push/subscriptions` (signed in) with `{ endpoint }`.
- `GET /api/notification-settings` and `PUT /api/notification-settings` (signed in) → `{ comments, likes, follows, enquiries, updates }`, each true or false; unknown keys are refused (M-063). A switched-off group is left out of `GET /api/notifications` and push. Kinds `comment`, `reply`, `like`, `follow`, `enquiry`, `enquiry_reply`, `post_published`, `article_ready` and `featured` are switchable; every other kind always shows.
- `GET /api/admin/notifications` (staff) → `{ rules, devices, sentLast7Days }`; `PUT /api/admin/notifications` (admin, recent password) with `{ on, quietStart, quietEnd, digestHour, dailyLimit, maxAgeHours }`, all required (M-086). The hours are each member's own: the time zone they chose, else their country's only one, else Accra (M-236). `GET /api/notification-settings` also returns the rules in force (without `maxAgeHours`). Settings gain `shares` (kind `share`). `GET /api/notification-settings` also returns `deviceKeys`, the SHA-256 of each address notifications go to, so a browser can tell whether it is still on (M-146).
- Push payload, read by `/app-sw.js`: `{ title, body, url, tag, unread }`. `url` is a Matlao path; anything else opens `/activity/`.

## Per-account write limits (M-065)

Settings live in `commercial_settings` key `limits` (migration 0043): `{ newAccountHours,
aiArticlesPerDay, standard, newAccount }`, where `standard` and `newAccount` map each of
post, comment, report, enquiry, reply, follow, upload, offering, reaction (like or save), attachment
(somebody else's service put in an existing post of one's own, or one's own on somebody else's, M-220) and the later kinds
to `{ minute, hour, day }`, each a whole number or null (no limit). Counts are kept per
account in fixed UTC windows in `write_limit_counts`; the worker prunes passed windows.

- Over a limit, the write answers 429 `{ error: "rate_limited", message: "You’re doing
  that a lot. Please try again in a few minutes." }` and changes nothing. Over the daily limit it
  adds `period: "day"` and says to try again tomorrow (M-196). The numbers are
  never sent to members. Idempotent retries (same clientRequestId) are not counted.
  Unfollow, unlike, unsave and block are never limited. Staff identities are exempt.
- Accounts younger than `newAccountHours` (default 24) use the lower of `standard` and
  `newAccount` for each window.
- `aiArticlesPerDay` (default 5, null for no cap) limits automatic AI articles per account
  and UTC day. Over it the post is live as usual, `articleStatus` stays `writing` and the
  write-article job waits until the next UTC day. Staff-requested articles, curated
  accounts and accounts with a staff identity are exempt.
- GET /admin/limits (moderator or admin): `{ settings, defaults, today: [{ action,
  accounts }] }`.
- PUT /admin/limits/settings (admin, recent password, CSRF): the settings object. Audited
  as `admin.limits_settings` with before and after.
- GET /admin/deletion-settings (moderator or admin): `{ settings: { signInKeptDays },
  stillNamed }` (M-177). `signInKeptDays` is how long the sign-in name and email stay after an
  account is deleted (90 by default); null erases nothing. `stillNamed` counts deleted accounts that still
  have one.
- PUT /admin/deletion-settings (admin, recent password, CSRF): `{ signInKeptDays }`, 1 to
  3,650 or null. Audited as `admin.deletion_settings` with before and after.

## Content domains (M-110)

- GET /content-domains (public): `{ domains: [{ id, name }] }`, the domains Studio may offer:
  switched on in `content_domains` (migration 0031) and ready (own style categories and
  rankings; today only `hair`). POST /posts refuses any other domain with
  "This content domain is not available yet." (unknown id) or "This content domain is not open for posts.".
- GET /admin/content-domains (moderator or admin): `{ domains: [{ id, name, active, ready,
  open, posts, changedAt, changedBy }] }` for all 20 reference domains; `posts` counts published posts.
- PUT /admin/content-domains/:id (admin, recent password, CSRF): `{ active: boolean }`. A
  not-ready domain cannot be switched on, and the last open domain cannot be switched off.
  Audited as `admin.content_domain` with `{ domain, before, after }`; a no-op is not audited.
## Link previews (M-068)

Anonymous reads for the web server's Open Graph tags. They never read the session
or a link key and answer only what a signed-out guest may already see.

- `GET /api/share/posts/:id` → `{ post: { id, caption, title, place: { name } | null,
  author: { id, displayName, kind }, image: { url, width, height } | null } }` for a published post whose visibility is
  `public`. Link-only, private, chosen-people, unpublished, hidden, removed and deleted
  posts are 404; a malformed id is 400.
- `GET /api/share/accounts/:id` → `{ account: { id, displayName, handle, bio, image } }`
  for a profile Matlao has not hidden that has at least one published public post. `bio`
  is the plan-limited public bio. Otherwise 404.
- `GET /api/share/sitemap` → `{ pageSize: 5000, posts, profiles }` and
  `GET /api/share/sitemap/:kind?page=N` (`posts` or `profiles`) → `{ items: [{ id, updatedAt?, title?, place?, displayName? }] }`
  (M-146, M-175: `title` is the post's own title or the first line of its caption; the web server makes the readable address from it): public posts and visible profiles, without flagged ones or those of hidden profiles.
  `listed` in the two reads above says whether the item is in it.
  The web server turns them into `/sitemap.xml` and `/sitemaps/*.xml`, which answer 404 until
  the image is built with `MATLAO_INDEXING_ENABLED=true`.
- `image` is the 720-pixel WebP rendition (`/api/media/:id/content?size=small`) of a
  public photo at least 300 px wide with an aspect ratio of at most 4:1: the first such
  photo of the post, or for a profile the portrait, else the newest public post's photo.
  `null` when there is none; the web page then uses the app icon.
## Invite codes and waitlist (M-066)

Only while `MATLAO_SIGNUP_MODE=invite`. Existing members sign in as before.

- `GET /api/auth/signup?invite=CODE` and `GET /api/auth/login?invite=CODE` carry a code into the sign-in. A new person whose code is missing, unknown, used or withdrawn is sent to `/join/?needed=1` (from a closed country, `/join/?closed=1`), with `next=<returnTo>` unless that is the feed, so a code entered there leads back to the page (M-153); no identity or account is created. The code is spent in the same transaction that creates the account, which also needs the age answer (M-238).
- `GET /api/signup-mode` (public) → `{ inviteOnly, closed }`, for the visitor's own country when the trusted network gives one (M-129).
- M-129 addendum: `GET /api/plans` and `GET /api/billing/me` add `shownCurrency`, `rate` (cedis for one unit) and `shownPrices` (per plan and interval); `plans[].prices` stay the GHS charged. `POST /api/billing/quote` adds `shownAmount`, `shownCurrency`. Invoices add `shownAmount`, `shownCurrency` (null for GHS). Admin `PUT /api/admin/billing/plans` takes optional `localPrices: { CUR: { Basic…Ultra: { monthly, quarterly, annual } } }`; `PUT /api/admin/countries` takes `rates: { CUR: cedis }`.
- `GET /api/countries` (public, cached an hour) → `{ countries: [{ code, name }], currencies }` (M-129).
- `GET /api/account/locale` (member) → `{ country, countryName, countrySource, currency, shownCurrency, timeZone, currencies }`; `PUT /api/account/locale` `{ country: ISO alpha-2|null, currency: one of currencies|null (null follows the country), timeZone: IANA|null }` (account owner, audited `account.locale`) (M-129). `shownCurrency` is what plan prices are really shown in: GHS when the chosen currency has no prices or rate (M-196).
- `GET /api/admin/countries` (admin) → `{ settings: { currencies, defaultCurrency, unknownAccess, rules: { CC: { access: 'default'|'open'|'invite'|'closed', currency } } }, globalInviteOnly, countries, members, membersWithoutCountry, updatedAt }`; `PUT /api/admin/countries` takes `settings` (admin, recent password check, audited `admin.country_settings`) (M-129).
- M-214: `GET /api/admin/countries` adds `staleRates` (codes whose rate is too old to use), `rateCheck` (the last read: `checkedAt`, `sourceUpdatedAt`, `proposed`, `applied`, `held: [{ code, from, to }]`, `automatic`, `error?`) and `rateSource`; `settings` adds `rateSetAt` (server-kept), `rateUpdates: 'manual'|'daily'`, `rateMarginPercent`, `rateHoldPercent`, `rateMaxAgeDays`. `POST /api/admin/countries/rates/check` (admin) reads the day's rates now and returns the read; it applies them only when updates are daily. `GET /api/plans` and `GET /api/billing/me` add `rateSource` (null unless rates are read daily).
- M-235: `GET /api/admin/countries` adds `sales: { settings: { open: { plans: [CC], promotions: [CC], ads: [CC] }, unknown: { plans, promotions, ads } }, updatedAt }` and `seenIn: { code, name } | null`. `PUT /api/admin/countries/sales` `{ open, unknown, updatedAt }` (admin, recent password check, audited `admin.sales_countries`) saves it; 409 when somebody saved since `updatedAt` was read.
- M-235: every `checkout` object of plans, promotions, sponsored pages and Data & Intelligence adds `soldHere`, false where that is not sold to this person; `reason` then says so, and no way of paying works. A payment is refused with 403 and the same words. `GET /api/wallet` answers `payPlans`, `payPromotions` and `topUp.available` false to match. `GET /api/auth/me` adds `capabilities.sales`, the list of what is sold to this person. An account country that was only guessed (`countrySource: "network"`) counts only when the request has no country; where only the account's country is in the way, `reason` says where to change it.
- `GET /api/invites` (member) → `{ inviteOnly, codes: [{ code, status: "available" | "used" | "revoked", sent, sentTo }], perMonth, nextInvitesAt, referralKey, brought }`. Codes are made up to `MATLAO_INVITES_PER_MEMBER` for the current UTC month when the member looks (M-090: per month, was for life); unused codes from earlier months stay valid; open mode returns no codes. `referralKey` is the member's `?ref=` key (null for curated accounts), `brought` the number of people who joined from them.
- `GET /api/invites/from/:token` (public) → `{ inviterName }` for an unused member invite code or a member key, otherwise null (M-090).
- `GET /api/admin/invite-settings` (admin) → `{ inviteOnly, perMonth, fromAdmin: { inviteOnly, perMonth }, updatedAt, waitlist: { autoInvite, minHours, maxHours }, mailReady, mailCheckedAt }`; `PUT /api/admin/invite-settings` `{ inviteOnly: boolean, perMonth: 0–50, period?: 'day'|'week'|'month'|'year', waitlist?: { autoInvite: boolean, minHours: 0–8760, maxHours: 0–8760, minUnit?, maxUnit? } }` (M-106: `perMonth` counts per `period`; units are hour/day/week/month/year and only shape the display) (admin, recent password check, audited). Overrides `MATLAO_SIGNUP_MODE` / `MATLAO_INVITES_PER_MEMBER` (M-090).
- `GET /api/admin/referrals?days=7|30|90|365` (admin) → sign-ups by source, inviters, campaigns and the latest sign-ups (M-090).
- `POST /api/waitlist` (public) `{ email }` → 202 `{ listed: true }`, the same answer whether or not the email was already listed; 400 for a malformed email; 429 when more than 500 people joined in the last hour, or when one connection sends more than 60 in an hour (M-193; joining has a budget of its own, apart from signing in). `name+anything@` joins as the same mailbox as `name@`.
- `GET /api/admin/waitlist` (admin role) lists entries with any code made for them; `POST /api/admin/waitlist/:id/invite` (admin, CSRF) makes one code for an entry, or returns the one already made. With M-104, entries list `dueAt`, `sentAt` and `issue`; the worker emails each person's code at their random due time when `waitlist.autoInvite` is on and the worker has mail settings. `POST /api/admin/waitlist/:id/send-now` (admin, CSRF) emails an unsent invite at once and answers `{ sent, issue }` (400 when already sent, 409 when this server has no mail settings or the invite is being sent right now; M-212). It does not wait for the worker or for `waitlist.autoInvite`. **Make code** still lets an admin send a code themselves. Entries also give `stopped`: true when five tries failed and nothing more is sent by itself.
- `POST /api/admin/waitlist/test-email` (admin, CSRF) → `{ sent, to, issue }`: sends the waitlist email, marked as a test and with a code that cannot work, to the caller's own address. `sent` means the provider took it, never that it arrived (M-212).
- `GET /api/me/contacts?after=<id>` (member) → `{ contacts: [{ id, name, number, lastInvitedAt, code }], next }`, the people this account invited on WhatsApp, latest first, 30 at a time (M-216). `POST /api/me/contacts` `{ name: 1–80, number, code? }` (CSRF) saves one or renews the contact with that number, at most 500; `code` is kept only when it is the caller's own unused invite (or any unused one for an admin). `DELETE /api/me/contacts/:id` (CSRF). An organisation's viewers get 403, and Matlao-managed accounts cannot save. `code` here and `sentTo` in the lists of codes name nobody once the invite is used; `sent` says that an unused code went to a contact of any account, without the name.
- `GET /api/admin/invite-codes` (admin) → `{ made, joined, posted, codes: [{ code, createdAt, usedAt, sent, sentTo, member: { accountId, displayName } | null, deleted, posted }] }`, the counts over all of them, the list unused first and at most 200; `POST /api/admin/invite-codes` `{ count: 1–20 }` (admin, CSRF, recorded per code as `invite.staff_made`) → `{ codes }`. These codes belong to no member, so nobody's allowance changes and the Join page names nobody. 409 when more than 100 would wait unused (M-212).

## Public media addresses (M-118)

Off unless `R2_ENDPOINT`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and
`MATLAO_MEDIA_PUBLIC_BASE_URL` are set; then every answer is exactly as before.

- When on, a GET answer's media address fields (`url`, `smallUrl`, `posterUrl`, `portraitUrl`,
  cover and ranking images, the Library) keep their names and shapes, but a value
  `/api/media/:id/content[?postId=|offeringId=][&size=small|poster]` becomes an absolute
  `https://` address on the media host when that rendition has an active copy. A copy exists
  only while a signed-out visitor may open the file. Clients must accept both forms (the web
  app's `safeMediaUrl` does).
- Never rewritten: addresses with `key=` or `mediaKey=` (link-only), `reviewPostId=` (staff
  review), and `/api/share/*` link-preview images (the web prefixes its own origin; the API
  address then redirects).
- Removal: making a post, collection or file private, deleting it, moderation removal, a
  profile hidden, a plan change and account deletion queue a check; while it is pending the
  API answers with its own address again, and the worker removes the copy and purges its
  address from the Cloudflare cache.


## Bookings (M-133)

Any member with an active service can take bookings. Money goes to the seller's Paystack subaccount; Matlao's new-client fee is the split's `transaction_charge`. Amounts are minor units (pesewas).

- `GET /api/bookings/options?ids=a,b` (public, up to 50; no ids gives just the rules and range): `{ enabled, currency, rules, percentRange: { minimumBps, maximumBps, minimumMinor, homeMustExceedSalon }, services: { [offeringId]: { salonFeeBps, homeFeeBps, salonFeeMinor, homeFeeMinor, currency } } }`. The booking fee is the seller's percentage of the service price (`*Bps`, 1000 = 10%) and the amount it comes to (`*Minor`). Only priced services whose seller has a payout account appear.
- `GET /api/bookings/sellers/:sellerId` (public, M-202): what a profile shows about booking, in one read. `{ services: { [offeringId]: fees as in options }, timeZone, hoursSet, times: { [offeringId]: [startsAt] } }`. `times` holds up to four free starts in the next 14 days, two a day at most and three hours apart, and only for a seller with opening hours. A time that closes for booking within 20 minutes is left out, and so is one that overlaps the viewer's own booking. It is empty while payments are closed or the seller is paused. For a blocked viewer, a deactivated account and an account without a payout account the answer is empty, with the default time zone. It never says who booked or why a time is closed. The seller alone also gets `linkKey`, `paused`, `closed` (bookings or payments are switched off by Matlao, or the payout account is a practice one on a live server) and `hoursPlan` (the plan that opening hours start at, `null` when theirs has them).
- `GET /api/bookings/link/:sellerId?key=&offering=` (public): the seller's own link and up to 50 of its services, the `offering` asked for first. Clients booking with the key are never charged Matlao's fee.
- `GET /api/bookings/me`: `{ rules, asClient[], asSeller[] }` (50 each). Each booking has `status`, `statusLabel`, `feeMinor`, `refundStatus` and the `actions` allowed now; seller rows add `matlaoFeeMinor`, `feeReason`, `sellerGetsMinor`, `owesIfRefundedMinor` (what declining or cancelling would add to their debt as their share; 0 when switched off) and `owedBackMinor` (what a refund did add).
- `GET /api/bookings/seller`: payout account (last four digits only), own link path, fee limits (`minimumBps`, `maximumBps`, `minimumMinor`), Matlao fee rules with `introLeft`/`monthlyLeft`, the account's services with their fees, and `owed`: `{ owedMinor, creditMinor, owedSince, heldMinor, paused, pauseReason, limitMinor, limitDays, sellerOwesRefunds, pendingPayment }`.
- `POST /api/bookings/owed/pay` (owner): pays off what the seller owes Matlao through Paystack (to Matlao, no split; simulated at once on staging). Returns `owed` plus `paymentUrl`. Paystack returns to `/bookings/?tab=setup&owed=paid|pending|review`.
- `GET /api/bookings/payout/banks`: `{ bank[], mobile_money[] }` from Paystack (Ghana), cached a day.
- `PUT /api/bookings/payout` (owner, recent password): `{ settlementKind: 'bank'|'mobile_money', bankCode, accountNumber, businessName }` creates the Paystack subaccount (a labelled test record on simulated staging).
- `PUT /api/bookings/services/:offeringId` `{ salonPercent?, homePercent? }` (percent of the service price, such as 20 or 12.5; within the admin range; a set percentage means that visit is offered; home must be higher when both). The service needs a price above zero (409 otherwise). · `DELETE` turns bookings off. A service itself cannot be created or edited without a price (`POST`/`PATCH /api/offerings`, 400).
- `POST /api/bookings` `{ offeringId, mode: 'salon'|'home', startsAt, note?, linkKey?, acceptRules: true, clientRequestId }`: returns the booking with `feeBps` and `paymentUrl` (Paystack) or, on staging, `actions: ['simulate', …]`. Idempotent per `clientRequestId`. 409 when the seller's bookings are paused for unpaid debt. Matlao's fee (`matlaoDueMinor` on seller rows) is worked out from the service price; the split's `transaction_charge` (`matlaoFeeMinor`) takes it from the booking fee as far as it goes (leaving `paystackChargeRoomBps` for Paystack when the seller bears its charge) plus earlier debt (`debtRecoveredMinor`); the rest is added to what the seller owes.
- One client per seller's time by default (M-167). A booking holds the service's length from `startsAt` (one hour when the service has none), across all of the seller's services. An overlapping `POST /api/bookings` answers 409 and charges nothing. An unpaid booking holds its time only while its payment window is open, plus 5 minutes for a payment reported late. A payment that arrives later, when someone else has the time, is recorded as `declined` and refunded in full (`payment=taken`); it never becomes a second booking.
- Several clients at once (M-169, plans from `capacityFromPlan`, Pro to start). `PUT /api/bookings/services/:offeringId` also takes `capacity: { teamSize, clientsAtOnce, peoplePerClient }` (1 to `maximumTeam`; 403 on a lower plan; left out, the saved numbers stay). `teamSize` is one number for the whole account. At every moment a service has at most `clientsAtOnce` bookings and all of the seller's bookings need at most `teamSize` people. On a lower plan the saved numbers wait and one client at a time counts. `GET /api/bookings/seller` adds `capacity { allowed, plans, maximum, teamSize, defaultMinutes }`, and `durationMinutes`, `clientsAtOnce` and `peoplePerClient` to each service.
- Opening hours and days off (M-170, plans from `hoursFromPlan`, Plus to start). `PUT /api/bookings/schedule` `{ timeZone, finishByClose, closedOnHolidays, days }`: seven days, Sunday first, each `null` (closed) or `{ opens, closes, breakFrom, breakTo }` as "08:00". `DELETE` removes the hours. `POST /api/bookings/days-off` `{ from, to?, note? }` and `DELETE /api/bookings/days-off/:id`. Each answers with the same view as `GET /api/bookings/seller`, whose `schedule` holds the hours, `daysOff[]` (with the number of bookings already on them) and the coming public `holidays[]`. Existing bookings stay. Hours saved on a higher plan still hold after a step down and can then only be removed. `POST /api/bookings` outside them answers 409 with the reason and charges nothing.
- `GET /api/bookings/availability?offeringId=&startsAt=` (signed in): `{ hours: { timeZone, days, closed[] }, time: { open, placesLeft, yours, reason, endsAt, nextOpenAt } }`; `yours` means the caller already holds that time, and then no other time is offered; `time` is `null` without `startsAt`. `nextOpenAt` looks up to 31 days ahead. It never says who booked or why the seller is off.
- Review of a visit (M-201). `GET /api/bookings/:id/review` (the client only; 404 for anyone else): `{ booking: { id, offeringId, service, sellerId, sellerName, startsAt, endsAt, confirmedOnly }, state, review, lasted: { open, from, choices[] } }`. `state` is `open`, `early` (not over yet), `closed` (cancelled, refunded, missed or reported), `unavailable` (service removed, seller gone or a block) or `moderated`. `PUT` (CSRF) `{ rating, body, lasted? }` writes or changes the client's one review of that service and answers with the same view; `lasted` is `well`, `some` or `poor`, only while `lasted.open`. The worker asks once `reviewAskHours` (3) after the end and once `reviewLastedDays` (14) after it, each within 7 days of being due and at most once in 30 days for one client and seller (`booking:review|lasted:<id>`); 0 turns a question off. Both are in the `bookings` settings.
- Reminders (M-179). Both sides of a `confirmed` booking get a `booking` notice `firstReminderHours` (48) and again `lastReminderHours` (2) before `startsAt`, in Activity and as a device message. The worker writes each once (`booking:reminder-first|last:<id>` to the client, `booking:reminder-seller-first|last:<id>` to the seller). A booking confirmed inside a reminder's window skips it. Staff set both numbers in Admin › Bookings; 0 switches one off, and the first must come before the last. No text message, email or WhatsApp is sent.
- Moving a paid booking (M-200). `GET /api/bookings/:id/move?startsAt=` (either side): `{ open, reason, outsideHours, timeZone, endsAt, nextOpenAt }`; the booking's own time is not in its way, and `outsideHours` tells a seller that the time is outside their own hours, which they may still suggest. `POST /api/bookings/:id/move` `{ startsAt }` suggests it; the same suggestion twice is one. `POST /api/bookings/:id/move/:moveId` `{ answer }`: `accept` or `decline` by the other side, `withdraw` by the side that asked. Nothing moves before `accept`; then the booking has the new time, its old length and fee, and is `confirmed`. A suggested time is not held: `accept` answers 409 when it was taken meanwhile, and the suggestion stays. One suggestion waits at a time, each side may make `movesPerSide` (3; 0 switches it off), and it lapses after `moveAnswerHours` (24) or when either time begins. A seller's `decline` of a `requested` booking's suggestion confirms the booked time. A `requested` booking whose seller has suggested a time is declined `sellerAnswerHours` + `moveAnswerHours` after Matlao learned of the payment instead of `sellerAnswerHours`; `move.confirmBy` carries that moment, `null` once confirmed. 403 on suggesting when either side has blocked the other; a suggestion already open can still be answered. `canMove` is false for a seller who has no time left to wait for an answer before confirming. `GET /api/bookings/seller` adds `moving` (false when switched off, and then the rules do not mention it). `GET /api/bookings/me` adds `move { id, mine, startsAt, expiresAt, confirmBy }`, `canMove` and `moved { from, at }`; `GET /api/admin/bookings` adds `moved`. Notices: `booking:move:<moveId>:<step>` to the client, `booking:move-seller:<moveId>:<step>` to the seller. A moved booking is reminded of its new time.
- `POST /api/bookings/:id/simulate` (staging only) · `POST /api/bookings/:id/steps` `{ action, reason? }`: seller `confirm`, `decline` (reason, refund), `cancel` (reason, refund), `complete`, `client_no_show`; client `cancel` (fee kept), `report_no_show` (reason, goes to staff). The client may still report after the seller chose `complete` or `client_no_show`, for `noShowReportHours` (48) and until staff have decided once (M-211). Cancelling an unpaid booking asks Paystack first: a payment that has arrived is recorded and the booking returned as it then is (paid, `needs_review` when the amount differs, or declined and refunded when the time is gone), and while Matlao cannot look it up (payments switched off, no answer) the answer is 409 and the booking stays.
- Sponsorships (M-132, M-211). `POST /api/ads/sponsorships/quote` answers the price and `agreed { id, at, digest }`. `POST /api/ads/sponsorships` takes the same choices plus that `agreed`, and pays from the wallet. 409 when the stamp is missing, older than 15 minutes, or the price, the views or the choices differ from what was shown; 409 when sponsoring is paused. Neither charges anything. `agreed.id` becomes the booking's id: the same request again answers with the first booking, whatever its age.
- Confirmation on WhatsApp (M-178, plans from `whatsappFromPlan`, Max to start). `POST /api/bookings/:id/whatsapp` (the client, CSRF): `{ url: "https://wa.me/…", timeZone }` (the seller's, for the time in the message) for a paid booking still waiting or confirmed, when neither has blocked the other, the seller's plan includes it and the seller has saved a number; refused otherwise, and for anyone else. `GET /api/bookings/me` marks such a booking `whatsapp: true` and never carries the number. `GET /api/bookings/seller` adds `whatsapp { allowed, plans }`. Matlao sends nothing itself.
- `GET /api/bookings/paystack/callback?reference=` verifies with Paystack and redirects to `/bookings/?payment=paid|taken|pending|review`. Paystack webhooks for bookings arrive on `/api/billing/paystack/webhook`.
- Staff: `GET /api/admin/bookings` (each booking's `needsStaff` is true while it waits for a person, M-215), `PUT /api/admin/bookings/settings` (admin, recent password; key `bookings`), `POST /api/admin/bookings/:id/steps` `{ action: 'seller_no_show'|'client_kept'|'check_payment'|'retry_refund'|'mark_refunded', note }`, `POST /api/admin/bookings/sellers/:sellerId/owed` (admin, recent password) `{ amountMinor, note }` changes what a seller owes (positive adds, negative reduces). The setting `sellerOwesRefunds` (on to start) makes a seller owe Matlao their share whenever a paid booking is refunded, also when the client paid too late (M-211 addendum). The time to answer counts from when Matlao learned of the payment. `mark_refunded` also closes a `needs_review` booking (a payment that did not match) that staff refunded in Paystack: it becomes `declined` and `refunded`, and the seller's balance is not touched. `GET /api/admin/bookings` adds `owing[]`.

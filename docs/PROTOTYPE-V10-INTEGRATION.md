# V10 prototype reference and connected integration map

## Decision and current work

On 9 December 2026 the owner supplied Matlao-Next-PWA-v10.zip and identified v10
as the latest version. **Use v10 as the current prototype and interaction
reference.** Retain v7/v8 as history; an intermediate v9 import is unnecessary.

The owner clarified that excluding frontend work applied to the earlier
infrastructure prompt, not to all subsequent work. Bounded connected frontend
integration can now proceed. Reference adoption itself does not implement the
interface, replace apps/web, refresh preview mode or deploy a release. Identifying
a prototype as latest also does not approve every illustrated commercial rule.

The latest supplied Cursor report records an Access-protected staging Tunnel,
direct-origin denial and successful B2 object probes. The member callback reached
Matlao and refused unverified identities. The intended member later completed
verification and a successful sign-in at 23:51 UTC: one personal Free account,
owner membership and one active session, according to Cursor. An earlier refused
attempt belonged to a different unverified identity. These are supplied results,
not browser/provider checks repeated here. The 10 December follow-up reports
repeat account reuse/local logout, API restart survival and the 84c3393 web
deployment. Real upload and publication remain untested. Follow
[STAGING-NEXT-STEPS.md](STAGING-NEXT-STEPS.md) and the
[setup record](STAGING-SETUP-RECORD-2026-12-09.md) for current operational evidence.
Do not restart completed provisioning or make a frontend port a dependency of login.

## Source identity and independent validation

| Item | Result |
| --- | --- |
| Supplied archive | Matlao-Next-PWA-v10.zip |
| Archive bytes | 4,943,154 |
| Archive SHA256 | 10492fce981ba712e4e98f52af25b726c6590d13e54b7ac65aa001c54d3b91c5 |
| Package version | 0.10.0 |
| Source files | 294 |
| Test files / cases | 32 files; 118 tests passed |
| Build / TypeScript | Passed |
| Export checks | 43 HTML entry points; 172 linked local paths; 12 narration examples |
| Validation environment | Node 24.22.3; Corepack pnpm 11.19.0; frozen offline installation |
| Integrity after validation | All 294 archive files unchanged |
| Retained source | references/prototypes/v10/ |
| Integrity manifest | references/prototypes/v10-manifest.json |
| Supplied review | references/prototypes/v10-supplied-review.md |

Direct comparison with v8 found **11 added, 66 changed, 217 unchanged and zero
removed files**. Compared with v7: 18 added, 60 changed, 216 unchanged and zero
removed. Dependency declarations and pnpm-lock.yaml are unchanged from v8. The
connected workspace keeps its own package manager and lockfile.

The standalone supplied review exactly matches docs/REVIEW-v10.md inside the ZIP.
A v9 review is included as history; no separate v9 archive was audited. Test/build
results above were independently repeated against an isolated extraction. They
are not device, accessibility, separate-user or live-production acceptance.

## Product direction to preserve

The owner's corrections are specific: Matlao should feel social, retain the v7
mark, welcome people who neither made nor received what they post, use inclusive
language, and avoid prescribed front/back/parting labels on multiple images.
Media, people, narration and interaction should lead the experience. Articles and
commercial actions remain available without dominating the first encounter.

### Verified v7 identity restoration

The entire BrandMark function in src/components/Icon.tsx and all five files under
public/icons are byte-identical to v7. The mark retains #5D2748 with #FFE4C6 strokes.
V10 tokens include paper #FBFAF7, panel #F6F4EF, ink #2A2026 and plum #65324F.
This is an actual source restoration, not a new raspberry recolour.

The connected shell restored the shared v7 mark and v10 warm tokens at
06d3821e7ef9e94c670483bba24d3207f937f6b2. The stylesheet filename v8-shell.css
remains, but its relevant controls use the warm tokens. Sign in, Profile and Create
retain real routes. CI run 48382404831 passed on descendant 538dedc; Cursor reported
responsive browser checks. This slice is now included in the reported 84c3393
staging web release.
The media navigation slice is committed at 3dff8641a62d9d7aca40483ed0fcf151449a677d
with successful exact-commit CI run 48424822399 and operator-reported local browser
checks. Social presentation is committed at a23c5ae1adccd20d19ab053ac176f56c0e1c5179;
exact-commit CI run 48428997653 passed. Studio approval copy is committed at
84c3393c8bcb7bd5f7a388a5af726a301977569a, with exact-commit CI run 48432276214 passing.
Cursor reports focused local browser checks of these changes and a subsequent
staging web release at manifest sha256:1a02218f803b688b47acecd1ac74bac544e1bc092b9cacbcdf6c07641d1d8e0c.
Fresh login reached Create with the approval sentence and Library with its upload
panel. These slices are deployed; proceed to real creation/library acceptance
while preserving the connected media controls.

### Social behavior reflected in the source

Feed.tsx gives space to publisher identity, media, voice, social actions and shorter
captions. Desktop conversation previews lead back to posts. Portrait shortcuts
open collections; a separate People control filters authors. feedPeople() combines
catalogue, local-member and curated authors without duplicates; the caller excludes
hidden posts and blocked authors before constructing the list.

The composer says anyone can share inspiration and asks what stands out. Optional
public credit is distinct from the posting account, with No credit, This account
and Someone else choices. The stored stylingCredit name is retained for existing
prototype drafts. New collections default to Inspiration rather than My portfolio.

Photo controls use neutral numbering. New links use ?photo=2; older ?angle=2 links
remain readable. Invalid, repeated or conflicting selections return to the first
image. Optional share notes go in the caption, not the URL. Closing the share panel
clears its local note; copied text may remain in the system clipboard.

Commercial discovery is quieter: service links open the conversation/services
panel, and Shop is in the account menu. The prototype inserts eligible shop rails
after twelve posts only in unfiltered For You. Treat that cadence as prototype
presentation, not a newly approved advertising, entitlement or merchandising promise.

## Map the reference onto real connected contracts

### 1. Preserve identity, routes and runtime authority

The connected application uses SessionProvider, AccessLobby sessions and local
server authorization. The prototype uses a browser account chooser and simulated
personal/organization contexts. Do not import that authority model.

Connected routes include /, /studio/, /library/, /activity/, /me/, /post/?id=,
/explore/, /saved/, /community/, /collections/, /collection/?id=, /profile/?id=,
/domains/ and /shop/. The mode.ts helpers build post, profile and collection
links. Catalogue /look/... and /maker/... routes stay unavailable. Connected
Shop is the empty shelf, not the prototype checkout. Explore, Saved, Community,
profiles and collections read server state. Their layouts are not yet the full
reference screens, so none of those destinations is v10-complete.

Retain standalone Next output, private matlao-api rewrites, CSRF, secure cookies,
private response caching rules, PostgreSQL ownership and the explicit preview
boundary. Prototype static-export/offline configuration must not replace them.

### 2. Render actual media and share actual posts

Connected contracts.ts exposes Post.media[] with stable media IDs and image/video/audio
kinds. Commit 3dff8641 adds shared visualMedia filtering, PostFrame/PostMedia rendering,
neutral Photo/Video labels, query-selected detail media and selected-item copy links.
Feed.tsx renders the first visual item; the detail gallery uses the same visual order.
Audio remains outside that gallery and public narration stays in its own player.
One photo or legacy angle value selects an item; repeated/multiple/invalid/out-of-range
values fall back to the first. Type-correct numbered controls wrap on small screens.

Prototype framesFor() still hard-codes multiple photographs for a sample slug.
Its prototype share panel applies to catalogue posts; device/editorial posts use a
generic sharePath branch instead. Connected Post.copy now uses postPhotoPath and the
same selected visual index for real published post IDs. Keep that distinction between
prototype and connected behavior, preserve authorization, and qualify further sharing
interactions against the actual implemented route rather than copying sample slugs.

photoShare() always labels catalogue content an AI-generated concept. Real sharing
needs explicit provenance from the public post projection. Never label genuine work
as synthetic or hide synthetic provenance merely by reusing a different component.
Private notes, transcripts and signed object URLs must stay out of share captions,
query parameters and social metadata.

### 3. Use genuine account and credit metadata

Connected author data currently contains ID and displayName, not approved portrait
URLs or handles. The prototype creatorInfo() fallback uses fictional Sena imagery;
FeedNote constructs an @label from a display name. Neither is suitable for unknown
real accounts. Keep neutral initials/display names until server-backed metadata exists.

Optional credit needs a durable validated contract distinct from publishing ownership,
service-provider identity and permission to use the media. A display credit is not
proof of consent or permission. Personal/organization switching requires authorized
acting contexts; a prototype selector does not implement that backend capability.

### 4. Keep narration private where required

Reuse the narration player's presentation behind the existing PublicNarration gate:
public visibility, an allowed media URL and an available equivalent transcript.
Do not pass owner-only narration or context into the public player. Preserve separate
narration, standard minimum 60 seconds, Ultra 30, current maximum limits, per-use reuse
consent and the requirement for at least 300 grounded useful article words.

The player has user-controlled playback, preload=none, independent transcript access,
seeking and retry. Stored fixture waveforms do not create a real waveform pipeline.
Use the plain-track fallback until derived metadata exists. Reset state for a changed
asset/revision and test retry/seeking across the real delivery URL lifetime.

Responsive images likewise derive -sm.webp fixture names. Connected MediaItem has one
authorized URL, not that rendition convention. Add actual size/dimension/rendition
metadata before promising Data Saver savings; never manufacture private object paths.

### 5. Connect social and commercial surfaces honestly

The People list, conversations, reactions, saved posts and example follow graph use
local prototype projections. The sidebar selects particular sample posts. Implement
server-backed filtering, counts, visibility and pagination before presenting these
as genuine community activity. Preserve hidden/blocked/deleted content handling.

Existing connected discussions, reports, offerings and participant enquiries should
retain their permissions and durable records when restyled. Prices, durations,
availability, paid placements and sample checkout must not fill missing backend
fields. Organization publishing, following, full discovery, official shop, subscriptions
and automated enrichment remain separate acceptance slices.

## Bounded implementation sequence

| Order | Connected change | Acceptance |
| --- | --- | --- |
| 1, deployed | Restore v7 mark and v10 tokens; adapt shell/styles | Included in reported 84c3393 staging release; real routes preserved |
| 2, deployed | Shared media-array renderer and public narration | Included in 84c3393 staging release; live media/ownership acceptance pending |
| 3, deployed | Social feed/detail composition and truthful failed-media copy | Included in 84c3393 staging release; real published-post acceptance pending |
| 4, deployed | Studio submission explicitly requires human editorial approval | 84c3393; exact-commit CI passed; approval sentence seen on staging after cutover |
| Acceptance next | Real library upload/reuse, approved locality, submission and review | Preserve the deployed release; test ready media, publication and focused short-session recovery |
| 5, in source, not staging-accepted | Public profiles and collections, feed modes, follows, likes and private saves | Real counts and block rules in API tests. Portrait, handle, style taxonomy, waveform and full profile/detail layout remain unfinished. Do not mark the screens v10-complete |
| 6, in source, not staging-accepted | Explore, Saved, Community and the v10 masthead | Linked to server state. Featured members, the twelve-post shop rail and sample checkout stay off. Visual parity and a second-person staging journey are still open |
| 7 | Additional organization/commercial capabilities | Server entitlement, consent, money and operational acceptance for each enabled behavior |

The Studio footer now says “Your post becomes public after our team reviews and
approves it.” This matches the worker's needs_review transition. The copy task and
focused local check are complete; preserve the existing uploader/retry and composer
controls and exercise the real journey on the deployed staging release. Completed uploads, created
collections and submitted posts persist, but unsent form values and upload
reservations are held in component memory and do not survive a full reload.
Do not claim draft autosave, persistent resumable upload or cross-reload submission
idempotency. Existing tests cover processing/review/publication semantics; the next
acceptance requires actual uploaded media and publication, not another copy check.

One integration owner manages shared contracts/migrations. Use complete bounded
changes with meaningful ownership, privacy, navigation and recovery checks. Keep
infrastructure acceptance moving independently. First login, repeat account reuse,
local logout/re-entry, API restart and the web release are operator-reported passed.
Browser upload, publication and independent-user checks remain outstanding. Include
one recovery check near the observed five-minute expiry: the current 401 handler
can unmount the in-memory Studio form. Do not imply autosave or seamless renewal.
Tunnel/B2 smoke checks do not substitute for these journeys.

Recheck low-memory phones, weak connections, microphone denial, focus, reduced
motion, text enlargement and interrupted uploads against the integrated app. The
current connected single-PUT uploader does not gain persistent resumable upload
from this reference. Prototype test counts cannot substitute for these journeys.

The first combined product milestone should show a real person signing in, adding
media to their library, publishing through the existing grounded human review path,
and another person viewing and enquiring in a separate session. Keep original credit
and private-source boundaries intact. A later source reference does not reset the
launch clock or establish readiness of every proposed feature.

## References

- [Exact v10 source](../references/prototypes/v10/README.md)
- [Archive/per-file manifest](../references/prototypes/v10-manifest.json)
- [Supplied review, unchanged](../references/prototypes/v10-supplied-review.md)
- [Historical v8 findings](PROTOTYPE-V8-INTEGRATION.md)
- [Current contracts](API-CONTRACT.md)
- [Launch limitations](LAUNCH-STATUS.md)
- [Current Cursor handoff](CURSOR-HANDOFF.md)

The supplied Markdown and JSON exports contain the same 13 active-branch user
messages after formatting normalization. They inform one decision ledger, not
separate approvals. Private chat contents are not copied into this public source
reference. The supplied private preview and
its browser claims remain separate evidence from this source/build validation.

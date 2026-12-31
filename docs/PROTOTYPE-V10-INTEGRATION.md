# V10 prototype reference and connected integration map

## Decision and current work

On 9 December 2026 the owner supplied Matlao-Next-PWA-v10.zip and identified v10
as the latest version. **Use v10 as the current prototype and interaction
reference.** Retain v7/v8 as history; an intermediate v9 import is unnecessary.

The owner's later clarification is explicit: match v10's intended UI and UX and
build the backend capabilities they require. Do not limit fidelity to the current
API, remove reference interactions to avoid backend work, or declare an
approximation complete. Production identity, permissions and durable records
must support that experience. See [the social repair record](V10-SOCIAL-REPAIR-2026-12-10.md)
for the latest bounded fixes and remaining acceptance.

The owner clarified that excluding frontend work applied to the earlier
infrastructure prompt, not to all subsequent work. Bounded connected frontend
integration can now proceed. Reference adoption itself does not implement the
interface, replace apps/web, refresh preview mode or deploy a release. Identifying
a prototype as latest also does not approve every illustrated commercial rule.

For the latest component revisions and observed journeys, use the
[tracker](handoff/IMPLEMENTATION_STATUS.md) and [setup record](STAGING-SETUP-RECORD-2026-12-09.md).
The first repair `267e79c` passed CI 48766856653. Later evidence covers
same-member drafts, Explore and owner portfolio checks. Independent-person
privacy, enquiry/report and self-service signup checks remain open.

`91adc57` failed CI run
[48584802174](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48584802174)
during the web build. `93915bb` passed
[48603883773](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48603883773)
and was the earlier rollback pair. Guest feed and post checks passed on the repair. Do not restart
completed provisioning or treat reference adoption as deployment or complete v10
acceptance.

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
Since 31 December 2026 the files under public/icons are drawn from BrandMark instead (M-227);
the v7 files showed a letter M.

The connected shell restored the shared v7 mark and v10 warm tokens at
06d3821e7ef9e94c670483bba24d3207f937f6b2. That historical slice used v8-shell.css
with warm tokens. The later masthead uses v10-shell.css. Sign in, Profile
and Create retain real routes. CI run 48382404831 passed on descendant 538dedc; Cursor reported
responsive browser checks. This slice was included in the historical 84c3393
release and the subsequent bb777a8 editorial web image.
The media navigation slice is committed at 3dff8641a62d9d7aca40483ed0fcf151449a677d
with successful exact-commit CI run 48424822399 and operator-reported local browser
checks. Social presentation is committed at a23c5ae1adccd20d19ab053ac176f56c0e1c5179;
exact-commit CI run 48428997653 passed. Studio approval copy is committed at
84c3393c8bcb7bd5f7a388a5af726a301977569a, with exact-commit CI run 48432276214 passing.
Cursor reported focused local browser checks and the earlier 84c3393 deployment.
Those source/CI results are historical, retained within the later bb777a8 web
release. Real library upload, processing, playback and reviewed publication have
now been observed. Preserve them while qualifying new source and separate users.

### Social behavior in the retained v10 prototype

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

Use the latest staging record for the journeys actually exercised.
The source routes include /, /studio/, /library/, /activity/, /me/, /post/?id=,
/explore/, /saved/, /community/, /collections/, /collection/?id=, /profile/?id=,
/domains/ and /shop/. The mode.ts helpers build post, profile and collection
links. Since M-175 a public post opens at /looks/... and a public profile at /people/...; the first
addresses forward there, as do /look/<id>/ and /maker/<id>/. Connected
Shop is the empty shelf, not the prototype checkout. Explore, Saved, Community,
profiles and collections read server state. The connected profile uses the
portfolio composition: portrait or initials, name, a saved handle when one
exists, place summary, plan-limited biography, follow or owner editing, and
collection covers. Opening a collection shows that collection's published
posts. Staging comparison on 11 December 2026 confirmed that composition for
the signed-in Free owner and the Hair collection. It is not a v10-complete
profile: the live account has no saved handle or portrait, there is no
credited-creator field, and guest plus second-viewer checks stayed on the
disposable fixture. Saved and post detail remain separate slices. Shop stays
empty.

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

Use handle and portrait values only where returned by the relevant connected
contract. A post author projection can differ from a profile response. The prototype creatorInfo() fallback uses fictional Sena imagery;
FeedNote constructs an @label from a display name. Neither is suitable for unknown
real accounts. Keep neutral initials and display names where verified metadata is absent.

Optional credit needs a durable validated contract distinct from publishing ownership,
service-provider identity and permission to use the media. A display credit is not
proof of consent or permission. Personal/organization switching requires authorized
acting contexts; a prototype selector does not implement that backend capability.

### 4. Keep narration private where required

Reuse the narration player's presentation behind the existing PublicNarration gate:
public visibility and an allowed media URL. It plays before its transcript is ready (M-221).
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
Update 11 December 2026: photos now get a server-made 720-pixel WebP next to the
1600-pixel one (migration 0024, older photos backfilled by the worker). Media carry
smallUrl, smallWidth and smallHeight; PostFrame uses them in srcset, and Data Saver
(a device preference that follows Save-Data until changed) loads only the small one.

### 5. Connect social and commercial surfaces honestly

The retained prototype People list, conversations, reactions, saved posts and
example follow graph use local projections. The sidebar selects particular sample posts. Implement
server-backed filtering, counts, visibility and pagination before presenting these
as genuine community activity. Preserve hidden/blocked/deleted content handling.

Existing connected discussions, reports, offerings and participant enquiries should
retain their permissions and durable records when restyled. Prices, durations,
availability, paid placements and sample checkout must not fill missing backend
fields. Following, likes, private saves and discovery now have source contracts.
The social contracts are deployed. The running staging pair is source
`3b7a9d77e056e5e4be8b988433585162644f1bf5`, recorded in the latest section of
`docs/STAGING-SETUP-RECORD-2026-12-09.md`. The signed-in owner liked and saved
the Hair post from the collection and then removed both. A new comment was not
posted. Guest and second-person acceptance remain open. Organization
publishing, official shop, subscriptions and automated enrichment remain separate work.

## Bounded implementation sequence

| Order | Connected change | Acceptance |
| --- | --- | --- |
| 1, deployed | Restore v7 mark and v10 tokens; adapt shell/styles | Retained from the earlier bb777a8 editorial web; real routes preserved |
| 2, deployed | Shared media-array renderer and public narration | Image/audio processing and playback observed; different-user media denial remains open |
| 3, deployed | Social feed/detail composition and truthful failed-media copy | Existing published Hair post observed; independent-viewer privacy remains open |
| 4, deployed | Studio submission and human editorial review | One Hair post published with transcript, 381-word article and notification; same-account expiry recovery observed |
| Acceptance next | Independent-person visibility, privacy, enquiry/report and signup | Use the existing publication and specifically approved additional identities |
| 5, deployed, owner journey recorded | Public profile and collection portfolio | Staging owner saw initials, Osu, the Hair cover at 1122×1402, and the collection grid at 1440, 834 and 390. Editor opened and closed with no save. Guest and a second viewer were not live. Not v10-complete |
| 6, Explore deployed; Saved and post detail next | Explore grid, then Saved and post detail | Explore is in the earlier 11 December section. Saved presentation and post detail are the next separate slices. Featured members, the twelve-post shop rail and sample checkout stay off |
| 7 | Additional organization/commercial capabilities | Server entitlement, consent, money and operational acceptance for each enabled behavior |

The Studio footer says “Your post becomes public after our team reviews and
approves it.” This matches the worker's needs_review transition and the accepted
publication. Completed uploads, collections and submitted posts persist. Acknowledged account drafts restored on reload in the later Studio checks.
An unsaved form, a local File or an in-flight upload has no equivalent guarantee.
Different-account recovery remains open. Do not imply persistent resumable
upload, cross-reload submission idempotency or enabled online renewal.

One integration owner manages shared contracts/migrations. Preserve completed
login, library, publication and encrypted recovery evidence. The next social
release requires the candidate's full CI, applicable migrations and runtime grants,
a compatible API/worker/web pair, focused browser checks and independent-person
acceptance. Keep source implementation, image deployment and accepted outcomes
separate; prototype test counts do not establish them.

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

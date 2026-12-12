# V8 prototype reference and connected integration map

> Historical review: v10 is now the latest supplied reference. Read
> [PROTOTYPE-V10-INTEGRATION.md](PROTOTYPE-V10-INTEGRATION.md) for the current
> source assessment and the owner’s clarified scope. Statements below describe
> the earlier v8 adoption, not the latest staging or frontend-work status.

## Decision and current state

On 9 December 2026 the owner supplied Matlao-Next-PWA-v8.zip, the associated
assessment and updated UI conversation exports, and identified v8 as the latest
version. **Use v8 as the active frontend reference.** It includes the v7 product
behaviours; no intermediate v7 implementation or deployment is required.

The owner explicitly has not given Cursor the previous combined staging-plus-v7
prompt. This reference adoption prepares the corrected source and handoff. It
does not replace apps/web, upgrade its existing preview mode or deploy a v8 UI.

The connected application still originates from v4. Latest supplied host evidence
reports web b9b44bf, API/worker bddf1a9, accepted private routing and an activated
matlao-staging AccessLobby client. Public HTTPS, real callback/email verification,
private B2 and populated recovery remain unqualified. Continue
[STAGING-NEXT-STEPS.md](STAGING-NEXT-STEPS.md) alongside bounded frontend work.
The previous handoff commit 2672ca0586cb75c1dc1b1141c4c9a88584ce3795 passed
[CI run 48343666858](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48343666858).
That is evidence for its exact source, not for this later reference or a new host
release. Preserve the existing application and database while adapting the UI.

## Source identity and independently repeated checks

| Item | Verified result |
| --- | --- |
| Supplied archive | Matlao-Next-PWA-v8.zip |
| Archive bytes | 4,906,254 |
| Archive SHA256 | 84c5c41e6132de2e19fd511622d06946f14f5d13d9d4dc23c55ff4485b6802be |
| Package version | 0.8.0 |
| Source files | 283 |
| Test files | 29 |
| Test cases | 109 passed; zero failures, skips or cancellations |
| Independent runtime | Node 24.22.3 and pnpm 11.19.0 |
| Install | Supplied frozen lockfile, isolated offline installation |
| Build / TypeScript | Both passed |
| Export verification | 43 HTML entry points, 169 linked local paths, 12 narration examples |
| Source integrity after validation | All 283 archive files unchanged |
| Reference location | references/prototypes/v8/ |
| Integrity and comparison manifest | references/prototypes/v8-manifest.json |
| Supplied assessment | references/prototypes/v8-supplied-review.md |

Direct byte comparison with v7 found 7 added files, 41 changed, 235 unchanged and
zero removed. The package version changes from 0.7.0 to 0.8.0. Dependencies and the
prototype lockfile are unchanged. The connected root workspace retains its
existing pnpm 11.25 and lockfile; this adoption needs no dependency upgrade.

The three new tests cover swipe interpretation, slide-index wrapping and the
shape/completeness of the twelve fixture narration records. The export check
also inspects initial media selection and audio markup. These are meaningful
prototype checks, not 109 browser journeys or 169 end-to-end user flows.

This review did not independently repeat the supplied private-site revision,
browser interactions or physical-device/provider tests. Keep those attributed
to the supplied assessment. Tests and builds above were repeated against an
isolated extraction with no source modifications. Neither server was changed.

## What v8 adds to the existing integration scope

V8 revises the brand mark and visual tokens; desktop/sidebar, tablet and phone
navigation; creator portraits; feed cards and image framing; photo controls and
full-screen viewing; public narration controls; gallery tiles; portfolio covers;
account presentation and creation progress. The article remains supplementary
to a social, visual-first experience. Apply inclusive copy for all publishers.

The inherited v7 library, capture, collection, narration-consent, discovery and
commercial rules still need their mapped connected contracts. The historical
[PROTOTYPE-V7-INTEGRATION.md](PROTOTYPE-V7-INTEGRATION.md) preserves that analysis;
it is not the active design target.

## Concrete integration findings

### 1. Port the connected shell and its styles together

V8 src/components/shell-social.css hides .mn-mast-actions on desktop and hides
its links at tablet widths. The current connected/Shell.tsx puts Create and
Sign in/Profile inside that container; connected.css has no compensating rule.
Copying the stylesheet alone would hide these live controls.

Adapt shell markup and styles as one bounded change, or scope the new styles.
Verify guest sign-in, signed-in Profile/Create, focus visibility and mobile
clearance at all supported widths. The v8 mobile Explore destination is also
currently denied by connected next.config.ts. Keep functional navigation while
a real Explore route is implemented; never link to the denied preview route.

### 2. Use real account data and neutral fallbacks

PostMedia.tsx contains five fixture creator profiles. creatorInfo() falls back
to @creator and the fictional sena portrait, and AccountPortrait.tsx uses this
lookup for personal accounts. Gallery handle lookup is likewise fixture-based.

Connected Account and Post.author currently expose IDs and display names, not
portrait URLs or handles. Reuse the portrait layout with authorized profile
metadata when implemented. Until then use neutral initials. Do not represent a
real person with a fictional person's photograph or invented handle.

The prototype's personal/organization chooser remains a simulation. Display the
real session account now; enable organization selection only after the backend
supports authorized acting contexts. Account identity must remain clear during
creation, enquiries and media reuse.

### 3. Build one renderer over the real media array

The v8 PostMedia carousel derives three frames from one named catalogue look
and special-cases a sample video. New local member posts still use DevicePostCover.
Shared styling does not establish full gallery parity for all member content.

The connected Post already exposes media[]. Adapt the swipe/index/modal controls
to that array, stable asset IDs, real media types and approved renditions. Reuse
that renderer for real feed/detail contexts and appropriate portfolio previews.
Keep only the selected image initially requested where practical; provide
Previous/Next controls and keyboard access in addition to gestures. Verify
modal focus/return, scrolling and portrait framing in the integrated UI.

### 4. Data Saver needs actual rendition metadata

MediaPhoto and Media derive -sm.webp filenames and dimensions from catalogue
assets. Current connected MediaItem exposes one authorized url, not a responsive
rendition set. An /api/media/ID/content URL cannot be converted into a smaller
image by that filename rule.

Use the current authorized rendition as a valid fallback. Add server-provided
rendition URLs, sizes and dimensions before claiming smaller-image delivery.
Never derive a private object path in the browser. Data Saver is a device
preference, not account identity. Its server snapshot is false, so measure the
first request as well as post-hydration behaviour before promising data savings.

### 5. Reuse the narration player behind existing public-source checks

The new NarrationPlayer accepts audio, duration, optional transcript/waveform,
subject and presentation options. It uses preload=none, user-initiated playback,
a native seek slider, a separate transcript control, error/retry handling,
pause-on-unmount and one marked narration playing at a time.

Keep the current connected PublicNarration UI gate: public visibility, a URL
accepted by safeMediaUrl and a present transcript. Transcript equivalence is
an editorial acceptance requirement; the component does not establish fidelity.
A reusable presentation component is not authorization. Private audio, private
transcript and creator context must never enter the public player or metadata.

The fixture JSON supplies stored waveform values, 29 per example, for twelve
recordings. Their measured provenance is reported by the supplied assessment;
this audit verified the arrays, not their derivation. V8 adds no server waveform
pipeline. Use its plain-track fallback for genuine recordings
until actual derived metadata exists. Reset playback state for a changed asset
or revision and verify retry/seeking through the real delivery URL lifetime.

### 6. Discovery and commercial presentation need honest contracts

LookTiles, Gallery and the sample feed depend on browser-local saves, follows,
interests, catalogue records and promoted examples. Connected profiles, handles,
bookmarks and complete ranking/discovery APIs remain unfinished. Add complete
server/UI slices instead of presenting simulated engagement as real activity.

The redesigned services display fixture prices, currencies and durations that
the current connected Offering DTO does not expose. Preserve actual provider,
offering revision, enquiry participants and original creator credit. Add validated
fields when implemented; do not fill gaps with sample values. Paid placement,
checkout, bookings and peer communication delivery remain separate work.

## Reconcile the supplied review with explicit product decisions

| Topic | Current requirement |
| --- | --- |
| Article length | At least 300 useful grounded words remains the explicit product requirement. The supplied review's word target wording does not relax it. Request detail or hold insufficient material. |
| Narration | Standard minimum 60 seconds; Ultra 30. Current maximum remains five minutes. |
| Creator circles | V8 circles filter by creator. They do not implement paid Max/Ultra placement fulfilment or guarantee impressions. |
| Public source privacy | Preserve separate source records and per-use consent; make the public-article consequence clear without exposing raw private sources. |
| Upload recovery | Current connected uploader uses a single PUT and an in-memory retry reservation. Reload-persistent/multipart resumption is not implemented by this import. |
| Upload integrity | Preserve signed byte length, HeadObject length checks, immutable server copy and media decoding. The supplied review's checksum wording is not evidence of an application payload-checksum contract. |
| Shop navigation | V8 moves feed shortcuts into Filters and keeps shop category access. Preserve the required shop taxonomy access in its eventual connected implementation. |
| Organization context | The connected slice is personal-only. Visible prototype switching does not authorize organization actions. |
| Other domains | Hair only for publishing. Nineteen proposed scopes remain discovery/planning; tailoring is a recommendation for a later experiment. |
| Visual identity | V8 is the working Matlao reference. Its palette is not automatically a shared brand requirement for other ecosystem apps. |
| Prices and plan benefits | Previously unapproved pricing/quotas remain proposals. A new prototype version does not approve commercial promises or enable billing. |

## Implementation sequence and acceptance

Preserve the connected standalone Next runtime, private matlao-api rewrite,
SessionProvider, CSRF/session/ownership checks, PostgreSQL records, private B2
custody, background jobs, moderation and release controls. Retain the explicit
preview boundary. The snapshot remains outside apps/* and Docker build context.

| Sequence | Complete connected change | Evidence to record |
| --- | --- | --- |
| 1 | Shell, design tokens and compatible styles | Guest Sign in and real Profile/Create accessible on desktop, tablet and phone; no dead destination or demo actor |
| 2 | Media-array presentation and public narration | Actual published records, correct image/video controls, equivalent transcript, no private-source leak; no fixture waveforms or media paths |
| 3 | Feed/detail consistency and capture | Real post cards share the design; captured files use existing upload/processing; current loading, empty and failure states remain useful |
| 4 | Profile and media metadata | Authorized portraits/handles/credit and renditions; honest fallback for absent fields; cross-user ownership checks |
| 5 | Explore, collections, saved records, library labels and shortlist | Durable account-owned records, approved fine places, valid URLs, pagination/deduplication, removal/block handling |
| 6 | Further social/organization/commercial capabilities | Complete backend, entitlement, money and operational acceptance for each activated capability |

HTTPS/B2 setup can proceed independently of these bounded UI changes. One
integration owner manages shared migrations/contracts and merges completed
slices. The immediate launch milestone remains verified real login and durable
publishing; completing every prototype simulation is not a prerequisite for
making that foundation usable. Do not reset the launch clock when changing
reference versions; reforecast from the remaining real dependencies.

Use the existing source tests where they verify adapted pure behaviour. Add
meaningful checks for changed connected contracts, privacy and navigation; do
not merely count inherited prototype tests as production acceptance. Verify
keyboard/focus, touch, reduced motion and actual device behaviour where those
interactions change. Preserve existing server ownership/recovery tests.

The first complete product journey should show a real publisher submitting a
look, staff publishing it, another person viewing it on another device and the
intended eligible provider receiving and answering an enquiry with original
creator credit intact. Record every missing step rather than substituting
browser-local records.

## Source and evidence links

- [Exact v8 reference](../references/prototypes/v8/README.md)
- [Archive and per-file integrity](../references/prototypes/v8-manifest.json)
- [Supplied v8 assessment, unchanged](../references/prototypes/v8-supplied-review.md)
- [Inherited v7 integration findings](PROTOTYPE-V7-INTEGRATION.md)
- [Current staging continuation](STAGING-NEXT-STEPS.md)
- [Current API contracts](API-CONTRACT.md)
- [Current launch limitations](LAUNCH-STATUS.md)

The supplied Markdown/JSON UI exports were reconciled as the same ten user
messages on the active conversation branch. They supply context, not ten
independent approvals. Their private conversation content was not copied into
the public source snapshot. This audit does not claim access to every historical
item across the owner's ChatGPT account.

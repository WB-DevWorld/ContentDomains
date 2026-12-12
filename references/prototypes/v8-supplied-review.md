# Matlao v8 design and integration review

9 December 2026 · Eco MVP of Peers Apps · Private prototype 0.8.0

[Open Matlao](https://mane-atlas-studio-preview.elated-stone-6921.chatgpt.site/) · [Review responsive screens](https://mane-atlas-studio-preview.elated-stone-6921.chatgpt.site/views/) · [Download the tested source](https://mane-atlas-studio-preview.elated-stone-6921.chatgpt.site/downloads/Matlao-Next-PWA.zip)

## Release decision

Use v8 for owner review and moderated tests with fictional material. Use the visual components as the next design reference for the connected implementation. The hosted prototype is private. The connected application, its PR, staging and production were left unchanged.

**Product judgement.** I would ask a viewer to find a look, explain what they liked about it and get a response from someone who can make it happen in their area. That one task exposes errors in photography, attribution, sound, place, commercial relevance and delivery. A polished home screen alone cannot prove that the right provider ever received the request.

**The distinctive moment.** A viewer who loves Ama’s braids in Osu may need someone in Spintex. Ama keeps the post credit and the first offer. The alternative is Esi’s own offer and operating area. A useful test is whether the viewer can name the author, the person they contacted and what remains unconfirmed. If any one of those answers is unclear, the commercial interaction still needs work.

## What changed after v7

| Surface | v8 experience | Why it matters |
| --- | --- | --- |
| First visit | One prominent photo, the creator and locality, a distinct Follow control and direct reactions. The three feed modes lead the screen. | Visitors can start with people and work. The discovery article remains on the post page. |
| Photography | A single active frame replaces the split preview. First-photo framing protects the crown. The sample sequence has three user-controlled angles. The expanded viewer retains author and position. | The viewer can inspect the roots without leaving the post. A phone avoids requesting the hidden next image in the initial feed markup. |
| Spoken context | Play, pause, seek and read are separate. The 12 included spoken examples have measured durations and compact waveform data. Playback is initiated by the viewer. A second narration pauses the first. | A visitor in a noisy salon or on a limited connection can read immediately. A waveform does not require downloading the audio. |
| Trust | Sample catalogue cards say “AI concept.” The player identifies synthetic examples. Attribution, account identity and the service provider have distinct positions. | A paid alternative cannot be mistaken for authorship simply because it appears on the same post. Consistent labels across shares and every derivative image still need live verification. |
| Discovery | Explore and Saved use a shared gallery with creator links and bookmarks. Search understands the displayed creator handles as well as keywords, styles and places. | A saved look stays connected to its source. A member’s new upload no longer consumes the entire first discovery screen. |
| Profile | Portrait, name, handle, location and follow state lead into covers for named collections. Data Saver uses a single cover. | People browse a creator’s body of work before deciding whether to contact anyone. |
| Creation | Acting identity, account switch, photo/video input, separate narration, detail and review steps remain visible in context. A previously published local post also uses creator identity and accessible narration. | A salon operator can spot the wrong account before publishing. Physical permissions, interruptions and background uploads require device checks. |
| Navigation | Desktop exposes a left navigation column, large central feed and visual discovery column. Tablet keeps icon navigation. Phones keep five labelled destinations with Create in the centre. Feed shortcuts live in Filters. | The feed’s previous floating strip no longer competes with the photo or action row. The shop retains its own category access. |

The white background, raspberry accent, rounded presentation, portrait rings and revised mark are design proposals for this release. The rings filter by creator. They do not promise unseen, expiring stories. The shared Chameleon principles here are predictable actions, visible identity, progressive detail, recoverability, accessibility and adaptation to device resources. Review those outcomes with people before standardising the palette across any other app.

## Three-minute review

1. Open the Feed as a guest. Try the photo controls on Soft knotless braids, expand a photo, use the keyboard arrows, then Escape. Compare the full portrait with the feed crop. Open the transcript without starting playback.
2. Toggle Data saver in Filters. Pick a creator portrait to focus the feed. Clear that filter and search for @amabraids. Try a hashtag or locality. Switch between Following and Surprise me.
3. Choose the fictional Sena Addo account when prompted. Save the look, react, follow Ama, open comments and check Following. Select the creator’s name to open the collections. In a fresh guest session, a gated action may first require selecting the account and then repeating the action.
4. Select View services. The sample original offer is GH₵320 and four hours in Osu. The alternative is GH₵300 and three and a half hours in Spintex. The amounts are examples. Enquire opens the enquiry journey. It does not reserve an appointment.
5. Select Create. Confirm the publisher, inspect the sample-media option and switch between personal and organisation contexts. Use fictional inputs only. Try a short recording and a missing collection to see why publishing is unavailable.
6. The responsive viewer has 12 screen choices. Repeat the path at 390 × 844, 834 × 1112 and 1440 × 900. Use the full app on real hardware for microphone, camera, low-memory and keyboard testing.

## Decisions the later project records clarify

- Hair is the only open publishing domain. The other 19 entries support exploration and shortlisting. For a later trial, tailoring has a similar reference-to-local-maker journey. Measurements, fitting and fabric need their own brief and consent.
- The initial narration rule survives with a later plan exception. It is 60 seconds by default and 30 seconds on Ultra. A collection and a fine locality remain required. The publisher, stylist and person depicted can all differ. The post’s location, provider’s coverage, desired service area, shop market and delivery address serve different purposes.
- Pro and above can restrict playback. Private audio, the transcript, optional creator notes and a public article are separate records. Before using private material in a public article, make that consequence explicit. Require renewed authority when private media is reused publicly. Keep private media out of thumbnails, open graph metadata, analytics and offline caches.
- The original offering stays distinct from third-party alternatives. Member products attach to their owner’s work. For attaching services to another post, Plus and Pro require suitable different-area coverage. Max and Ultra can also qualify locally. Recheck ownership, relevance, blocking, refusal, quota and service area on every write and read. Show a provider’s own examples before a customer commits.
- The Free follow-20 rule deserves targeted observation. Track forced or immediately reversed follows and qualified return visits alongside follow counts. A number that rises only because of a gate can mislead a recommendation system.
- A public work item needs one durable address, an accessible equivalent for public narration, a correction path and accurate provenance. Keep the AI label consistent across human and crawler views. Treat roughly 20 search terms and 300 useful words as enrichment targets when evidence supports them. Never invent volume, price, technique or health claims. The private preview intentionally disables indexing.

## Connected implementation

[ContentDomains PR 1](https://github.com/WB-DevWorld/ContentDomains/pull/1) was open and unmerged at inspection. The [connected integration map](https://github.com/WB-DevWorld/ContentDomains/blob/6a742d76fc5a90dff017ea19e92d6e2a9af81775/docs/PROTOTYPE-V7-INTEGRATION.md) at revision `6a742d76fc5a90dff017ea19e92d6e2a9af81775` records the owner-supplied v7 source as a reference. The foundation started from v4. The preview and connected app select different shells and route implementations. The v7 reference commit itself did not port that UI into the connected screens. V8 is delivered separately for evaluation.

| Sequence | Reuse from v8 | Preserve or implement in the connected app | Acceptance check |
| --- | --- | --- | --- |
| 1. Navigation and identity | Shell layout, breakpoints, buttons, account presentation and visible context | Keep the connected shell, SessionProvider, AccessLobby session, CSRF protection, approved memberships and local authorization. Keep the standalone Next runtime and private API rewrite. | Switch context while a draft or enquiry is open. The wrong account cannot submit it or see private content. |
| 2. Public feed and detail | Feed layout, PostMedia, slide logic, NarrationPlayer, responsive controls and image framing | Use server-authorized post records, creator IDs, renditions, rights and stable links. Only return approved audio and matching public transcript. Keep B2 originals private and asset IDs independent of the storage provider. | A different device can open a reviewed post and read the public explanation. No signed original, private notes or restricted transcript appear in the response. |
| 3. Discovery and portfolios | LookTiles, gallery filters, saved states and collection covers | Use authorized cursor pagination, deduplication, moderation and block logic, server bookmarks, account-owned collection membership and canonical place IDs. | Save a post, change accounts, withdraw the post and reopen the saved list. No stale image survives the withdrawal. |
| 4. Creation and reuse | Camera input, timing feedback, attribution, draft affordances and media selection | Preserve actual upload reservation, checksum, completion, library ownership and revision conflict handling. Resolve current references before deleting an asset. Keep access to camera and precise location optional where a manual equivalent exists. | Interrupt an upload, reload, resume exactly once and ensure that an old private recording cannot silently reappear publicly. |
| 5. Enquiries and commerce | Original-credit treatment, service area selector, price, duration and explicit Enquire action | Persist the selected provider, offering revision, post and terms. Matlao owns the initial request. Connect Let’s Roll and CommsMesh for conversations and delivery receipts as available. ServicePilot confirms bookings. WooCommerce remains the official shop authority. | The intended provider receives one request and replies. Price changes do not rewrite the earlier enquiry. A duplicate callback never creates a second charge or dispatch. |
| 6. Search and recovery | Public text hierarchy and creator correction controls | Keep private sources separate. Use a durable worker with versioned inputs, measured keyword provenance, review, retry and retraction. Move orchestration to MindMesh when qualified. | Fail and retry a job, edit the original, then withdraw the source. No stale revision replaces the creator’s correction or appears in search. |

Do not import browser-local identity, sample engagement, role simulation, simulated payments, the preview service worker or unconditional static export onto the real-user origin. The production build needs its own regression suite and deployment evidence. Preserve the existing TypeScript, Next, Nest, PostgreSQL and Drizzle ownership model. This ZIP is a Next frontend. A separate backend, credentials and production deployment are outside it.

## Acceptance evidence and limits

| Check | Result |
| --- | --- |
| Direct archive comparison | 276 portable files in v7. V8 contains 283. Seven files added, 41 changed, 235 unchanged and none removed. |
| Reproducibility | Extracted into an independent directory, installed with a frozen lockfile, ran the full suite, built the Next application, ran TypeScript and checked the generated static export. The validation environment used Node 24.22.3 and pnpm 11.25.0. The package declares pnpm 11.19.0, which also passed export verification. |
| Automated checks | 109 passing, 0 failing. Three new tests cover directional gestures, wrapping and the supplied narration fixtures. Export checks also enforce initial image selection, absence of autoplay, audio preload policy and play/read controls. |
| Generated output | 43 HTML entry points, 169 distinct linked local paths and 12 spoken examples verified. This is a link and markup check, not 169 completed user journeys. |
| Browser checks | Desktop, tablet and phone CSS layouts, a previously published sample, service alternatives, creator filtering, handle search, guest gate, sample account continuation, like, save, follow, Following, comments, creator collections, Create entry, smaller media selection, photo controls, keyboard arrows and Escape, transcript, playback progress, pause and seek. |
| Deployment | Private site revision 9, application version 0.8.0. The hosted release archive contains the byte-identical source ZIP. Site source commit `3d7c69de659d455e5a1e89e38a63d47bd0e0b6fa`. |
| Source ZIP | 4,906,254 bytes. SHA-256 `84c5c41e6132de2e19fd511622d06946f14f5d13d9d4dc23c55ff4485b6802be`. |

The preview can demonstrate interactions between selected accounts in the same browser. A sample catalogue page can be opened on another permitted device. Newly composed records and interactions remain local. A clean build is not evidence of real-user delivery, microphone permission recovery, offline app installation, screen-reader usability, moderation readiness, refund reconciliation or low-end phone performance.

**Pilot recommendation.** Observe 5–10 businesses plus customers and nonprofessional creators. Include low-memory Android phones, iPhones, shared salon devices, a screen reader, intermittent data, silent browsing and a noisy workplace. Ask people to identify author and provider without coaching. Record the proportion of enquiries answered by the correct provider, time to first useful reply, publication abandonment at the voice step, incorrect attribution, data transferred per useful view, failed resumes and repeat publishing. Set targets from the pilot. Treat a privacy leak or wrong-recipient enquiry as a release blocker.

## Evidence and scope

The review used the project’s 30-entry source list, including paired Markdown/JSON exports and duplicate copies. The recording, revised commercial decisions, UI history, release and acceptance notes, ecosystem audit, peer plans, reference ZIPs, Chameleon material, relevant Space and conversation context and the GitHub integration map served different purposes. Equivalent copies were not counted as separate corroboration. The available evidence does not establish complete access to every historical item in the account.

The supplied ecosystem audit compares 20 social products and ten relevant hair and salon references. It is a pattern study, not a verified Ghana audience ranking. For this pass I checked the following primary sources for specific decisions.

- [Instagram’s original-poster credit](https://about.fb.com/news/2025/08/new-instagram-features-help-you-connect/amp/) and [TikTok’s viewer-paced photo browsing](https://newsroom.tiktok.com/inspiring-creativity-with-our-new-editing-tools-ca?lang=en-CA) informed credit and photo controls.
- [Fresha’s service portfolio](https://www.fresha.com/blog/fresha-service-portfolio-feature) and [GlowBook Ghana](https://glowbookhq.com/) show that inspiration can already lead to a booking. Test the handoff from someone else’s look to an appropriate provider and a real response.
- [W3C carousel guidance](https://www.w3.org/WAI/tutorials/carousels/functionality/) and [focus visibility guidance](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html) informed direct controls, slide position, keyboard behaviour and scroll clearance. No accessibility certification is claimed.
- [Chameleon Constitution](https://chatgpt.com/library?file_id=libfile_fde3_f-1f2a7f45eba88191b3643f1bbd7adccc_3735f07140e48191874e48091cc13b43&account_id=personal) and [acting-context principles](https://chatgpt.com/space/page_0aa4d1bc22608191ab9cc3449e1449bf) informed the visible account, user control and responsive choices.


# Matlao v9 design and integration handoff

Historical reference. See [the v10 review](REVIEW-v10.md) for the current interface.

9 December 2026 · Proposed release criteria for the private Next.js prototype

## What should feel different

A visitor sees a hairstyle, hears or reads how it was made, joins the conversation and finds someone who can do it in their chosen area. The author keeps the credit throughout. A useful first question is “Who did this, and who would receive my enquiry?”

V8 combined a white canvas, raspberry accents, ringed portraits, a left navigation rail and a familiar row of social icons. Together they invited an Instagram comparison. More importantly, the rings **filtered the feed**. Someone expecting an unseen Story could change their feed by accident. The v8 review described raspberry as a proposal. It was never a Chameleon requirement. A return to v7’s quieter gray helps the photography stand out, but color alone cannot fix misleading controls.

V9 uses a graphite shell, explicit creator filters with a clear reset, and an identifiable voice and discussion area beside the photograph on wide screens. Stack the same actions on phones, with stable, labelled navigation and an obvious Create action. Keep Follow, Save and replies familiar. Let people explore collections before opening services. Keep the article on the post page. Separate paid discovery from people the viewer chose to follow.

The **Chameleon Constitution v1.0** and **Execution Playbook** prioritize a product’s own visual identity, stable controls, visible acting identity and reversible adaptation. Data Saver may reduce image weight. It should leave the creator, explanation and next action easy to find. Gray controls still need visible focus and selected states independent of color.

A distinct appearance also deserves a launch review. Section 1 of [Ghana’s Protection Against Unfair Competition Act, 2000 (Act 589)](https://www.bcp.gov.gh/acc/registry/docs/PROTECTION%20AGAINST%20UNFAIR%20COMPETITION%20ACT%2C%202000%20%28ACT%20589%29-%20PA.pdf) covers likely commercial confusion, including the presentation of services. This design review cannot establish infringement or clear a mark. Obtain a local review of the name, icon, interface and independent asset records before launch.

## Evidence and limits

**Project lineage.** The supplied `Matlao-Next-PWA-v8.zip` contains 283 files. Its SHA-256 matches the [connected repository’s v8 manifest](https://github.com/WB-DevWorld/ContentDomains/blob/80dcf3466b0a205513e133f9afc4fe0740ded1d0/references/prototypes/v8-manifest.json), `84c5c41e6132de2e19fd511622d06946f14f5d13d9d4dc23c55ff4485b6802be`. The private site’s v8 source commit was `3d7c69de659d455e5a1e89e38a63d47bd0e0b6fa`. The *UI Mane Atlas Prototype* history and *Matlao v8 Design and Integration Review* describe that release. The 8 December *Product and Commercial Design v2* resolves earlier brainstorming on plans, location and narration.

**Earlier comparison.** The *Matlao Blueprint and Ecosystem Audit* examined 20 social and 10 hair or salon products. This was a design sample, with no Ghana popularity ranking. [Instagram](https://about.fb.com/news/2025/08/new-instagram-features-help-you-connect/amp/) illustrates original credit, [TikTok](https://newsroom.tiktok.com/inspiring-creativity-with-our-new-editing-tools-ca?lang=en-CA) viewer-paced photos and [Pinterest](https://help.pinterest.com/en/article/boards) named collections. [Fresha](https://www.fresha.com/blog/fresha-service-portfolio-feature) already links portfolio work to services. Matlao’s open question is whether a different local provider can respond usefully while the original attribution stays clear.

**Additional evidence reviewed for this handoff.** [Haas et al., MobileHCI 2020](https://doi.org/10.1145/3379503.3403561) surveyed 1,003 people and observed six frequent voice-message users. Voice can convey personality while costing the listener effort. Messaging research cannot establish the right minimum for a public hair post. Measure abandonment and offer silent reading. [GSMA’s Ghana research](https://www.gsma.com/newsroom/press-release/new-gsma-report-launches-at-digital-africa-summit-ghana-revealing-digital-transformation-could-add-20-billion-to-the-country/) distinguishes network coverage from actual use. Measure bytes per useful view on real phones before drawing performance conclusions.

## Acceptance gates

These are tests to run. The prototype uses fictional examples and browser-local state. Shared delivery, server authorization and payment outcomes require a connected environment.

| Journey | Evidence required |
| --- | --- |
| Recognize and navigate | Compare v8 and v9 with the wordmark covered. Ask viewers to predict a creator tap, clear a filter, follow, save, reply and return to the same look. Record Story expectations, mistaken affiliation and lost position. |
| Inspect a look | At 390, 834 and 1440 px, inspect the crown, change angle, read silently and return from full screen. Repeat with keyboard and screen reader. Check [direct controls](https://www.w3.org/WAI/tutorials/carousels/functionality/) and [unobscured focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html). Test throttling, interrupted uploads and microphone denial on Android and iPhone. |
| Publish with authority | Distinguish publisher, stylist and depicted person. Check permission to publish and reuse. Require a collection, fine locality and separate narration of at least 60 seconds, or 30 on Ultra. Only Hair accepts posts. Keep AI concepts and illustrative samples identifiable across surfaces. |
| Protect private material | For Pro+ private voice, require explicit authority before using its contents in public text. Switch accounts, reload and go Back. Inspect responses, caches and previews for restricted audio, waveform, duration, transcript or notes. Withdraw the post and check saved copies. |
| Reach the right provider | Use the Osu look and Spintex request. Keep the creator’s offer first, identify the alternative’s own work and location, and name the recipient before sending. Recheck coverage, tier, block, refusal and ownership on the server. Require an independent device to receive the enquiry and return a reply. An enquiry does not reserve a slot. |

Stop release for unauthorized disclosure or a wrong recipient. In the pilot, track useful replies, incorrect attribution, failed resumes, repeat publishing and immediately reversed follows. The Free follow-20 rule may inflate apparent interest.

## Connected implementation boundary

At inspection on 9 December, [ContentDomains PR 1](https://github.com/WB-DevWorld/ContentDomains/pull/1) was open at `80dcf3466b0a205513e133f9afc4fe0740ded1d0`. The foundation began with v4 and carries v7 and v8 references. [CI for that head](https://github.com/WB-DevWorld/ContentDomains/actions/runs/48347277220) succeeded with publishing skipped. The PR separately records local, uncommitted v8 shell work. Preserve and review that diff first. Neither that CI run nor a private preview establishes a staging deployment.

Port presentational components into the connected shell. Preserve AccessLobby sessions, local permissions, CSRF protection, private B2 originals, uncached private responses and the Next/Nest/PostgreSQL/Drizzle boundary. Keep simulated identity, payments, browser storage and the preview service worker isolated. Require a reviewed commit, CI for its exact revision and a staging receipt before testing real cross-device delivery.

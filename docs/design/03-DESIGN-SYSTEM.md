# Document 3 · Matlao design system

Version 1.0 · 12 December 2026 · Source of truth for Matlao interface work. Tokens live in [`apps/web/src/app/tokens.css`](../../apps/web/src/app/tokens.css).

**Authority.** Owner decision M-043: v10 governs appearance; the Chameleon standard governs behaviour, wording, states, settings transparency, accessibility (WCAG 2.2 AA) and performance. Admin pages are compact (M-041). Latest owner decisions win over this document; change this document when they change. Since M-136 (21 December 2026) every change must also meet the [Product Experience and Quality Standard](../quality/README.md) and pass its [quality gate](../quality/QUALITY-GATE.md); `scripts/quality/check-experience.mjs` enforces the mechanical parts of sections 12, 13 and 20.

**How to read it.** *Implemented* means it exists in the code today. *Standard* means it is the rule for new and edited work. *Inferred* means it was derived from repeated patterns in v10 rather than written down anywhere before. Values marked *new* were chosen in this work and are open to the owner's change.

## 1. Design philosophy and principles

1. **People and media first.** The photo, the person and their voice lead; text and commerce follow. *(v10, Design Review)*
2. **Warm, crafted, unhurried.** Warm paper, plum, a serif display face for moments of voice and a clean sans for work. *(v10)*
3. **Honest by default.** Labels say what is true now: "Made with AI", "These choices do not filter posts", "including sample reactions". No fake success, no simulated checkout. *(Chameleon constraint 2)*
4. **One primary action per view.** Plum fill for the action that moves the task on; everything else is soft or text. *(Inferred)*
5. **Inclusive.** Anyone may share inspiration; neutral photo numbering; transcripts for every public voice note. *(Owner, AGENTS.md)*
6. **Light on data and devices.** Data saver, small renditions, user-started audio, reduced motion. *(v10, M-031)*
7. **Predictable anchors.** Navigation, terms and control positions stay put across pages. *(Chameleon P05)*

## 2. Brand and visual identity

| Asset | Standard |
| --- | --- |
| Symbol | Rounded square, radius 14/44 of its side, fill `--brand-plum` `#5D2748`, three cream strands `--brand-cream` `#FFE4C6`, 2.2/44 stroke, round caps. Component `BrandMark` in `components/Icon.tsx`. Matches the supplied `Matlao-v10-Symbol.png` exactly. |
| Lockup | Symbol + "Matlao" wordmark in DM Sans, wordmark colour `--brand-wordmark` `#2C222C` (supplied `Matlao-v10-With-Name.png`). In the masthead the wordmark uses `--color-text-primary`. |
| Clear space | At least a quarter of the symbol's width on every side. *(new)* |
| Minimum size | 24px symbol on screen; 32px with wordmark. *(new)* |
| Don't | Recolour the symbol, put it on plum without a cream keyline, stretch it, or use `--brand-plum` as a UI colour (UI uses `--plum` `#65324F`). |
| App icons | `public/icons/*` (192, 512, maskable 512, Apple touch) are drawn from the same lines as `BrandMark` in `Icon.tsx` (M-227). Their addresses carry `?v=`; raise it with every change. |

## 3. Colour

### Primitives (implemented, `globals.css` and `tokens.css`)

| Token | Value | Use |
| --- | --- | --- |
| `--paper` | `#FBFAF7` | Page background |
| `--panel` | `#F6F4EF` | Subtle surfaces, table headers |
| `--ink` | `#2A2026` | Primary text |
| `--muted` | `#685E65` | Secondary text (5.9:1 on paper) |
| `--plum` | `#65324F` | Accent, primary buttons, current nav |
| `--plum-dark` | `#552740` | Accent hover/pressed |
| `--soft-plum` | `#EEE4E9` | Soft buttons, badges, chips |
| `--line` | `#E5E0DC` | Dividers, card borders (decorative only) |
| `--field-line` | `#958490` | Field borders, 3:1 (M-043) |
| `--focus-ring` | `#9B617C` | Focus outline |
| `--social-ink` / `--social-muted` | `#202322` / `#686B70` | v10 social layer text (see weakness W2) |
| `--danger-ink` · `--danger-surface` · `--danger-line` | `#8B382E` · `#FFF4EF` · `#EFD6C9` | Errors |
| `--success-ink` | `#3C624C` | Confirmed success |
| `--warning-ink` · surface · line | `#6B3A1C` · `#FBEFE4` · `#EFCFB2` | Warnings |
| `--info-ink` · surface · line | `#60495A` · `#F1EAF0` · `#E2D5DE` | Information |

### Semantic tokens (standard)

| Token | Points to | Rule |
| --- | --- | --- |
| `--color-bg-page` | `--paper` | Body background |
| `--color-bg-surface` | `#fff` | Cards, dialogs, inputs |
| `--color-bg-subtle` | `--panel` | Grouped areas, table headers |
| `--color-bg-accent-soft` | `--soft-plum` | Soft buttons, selected chips |
| `--color-text-primary` | `--ink` | Body and headings |
| `--color-text-secondary` | `--muted` | Metadata, help text |
| `--color-text-on-accent` | `#fff` | Text on plum |
| `--color-text-social` | `--social-ink` | Feed and social components only |
| `--color-accent` / `--color-accent-hover` | `--plum` / `--plum-dark` | Primary actions, current state |
| `--color-border` | `--line` | Decorative borders |
| `--color-border-field` | `--field-line` | Anything a person types in or toggles |
| `--color-focus` | `--focus-ring` | Focus outline |
| `--color-danger` / `--color-success` / `--color-warning` / `--color-info` | status inks | Status text; pair with the matching surface and line |

**Rules.** Never use colour alone for state; pair it with text or an icon. Text must reach 4.5:1 (3:1 at 24px+ or 18.66px bold). Field borders, focus rings and icon-only controls must reach 3:1. `--line` may not be the only boundary of an input. No new hex literal in a component: add a primitive, then a semantic token.

## 4. Typography

| Token | Value | Use |
| --- | --- | --- |
| `--font-display` | Cormorant Garamond Variable, Georgia | Page titles, empty-state titles, editorial moments. Never for UI labels or numbers. |
| `--font-body` | DM Sans Variable, system-ui | Everything else |
| `--text-xs` | 0.75rem | Floor for any text, including badges and table headers (M-043) |
| `--text-sm` | 0.82rem | Metadata, admin fields |
| `--text-md` | 0.9rem | Body in cards, buttons |
| `--text-base` | 1rem | Reading text, inputs on phones (prevents zoom) |
| `--text-lg` | 1.2rem | Section headings |
| `--text-xl` | 1.65rem | Admin page titles |
| `--text-display` | clamp(2.4rem, 4.5vw, 3.8rem) | Member page titles |
| Weights | 400 · 550 · 650 · 750 | Regular · display medium · UI semibold · eyebrow/badge bold |

Hierarchy: eyebrow (xs, bold, 0.13em tracking, uppercase, accent) → display title → muted lead (md, line-height 1.7, max 540px) → content. Line length 45–75 characters for reading text. Use rem everywhere so text follows the person's setting.

## 5. Spacing and sizing

4px base with half-steps for dense controls: `--space-0-5` 2 · `--space-1` 4 · `--space-1-5` 6 · `--space-2` 8 · `--space-3` 12 · `--space-4` 16 · `--space-5` 20 · `--space-6` 24 · `--space-8` 32 · `--space-10` 40 · `--space-12` 48 · `--space-16` 64.

Evidence: the most used gaps, paddings and margins in v10 are 12, 10, 8, 4, 6, 16, 14px; every integer from 2 to 24 appears. New work snaps to the scale; odd values (9, 11, 13, 15, 17px) are migrated when a file is next edited.

Sizing: interactive targets at least 24×24 (WCAG 2.2 2.5.8), 44×44 for primary touch targets (`--target-min`). Avatars 39px in lists, 56px in the people row (51px on phones). Icons 17–23px, from `components/Icon.tsx`.

## 6. Layout and grid

| Token | Value | Use |
| --- | --- | --- |
| `--content-max` | 1120px | Member pages (`.ct-page`) |
| `--admin-max` | 1240px | Admin pages |
| `--reading-max` | 780px | Forms and reading (`.ct-narrow`) |
| Feed | `minmax(0, 650px)` column + 220–290px aside, 56px gap | |
| Page gutter | 20px each side (40px total), 16px on admin | |

Explore and collection grids use `auto-fill` columns; profiles and collections use cover grids. Use CSS grid for two-dimensional layouts and flex for rows.

## 7. Responsive breakpoints

v10 uses 34 distinct media queries. Standardise on four width breakpoints, desktop-first as v10 is: **≤1140** (compact masthead), **≤900** (aside drops below or hides), **≤760** (phone layout, bottom bar, 58px masthead), **≤420** (narrow phone tweaks). Existing one-off queries (850, 860, 980, 990, 650, 600, 480, 380) are migrated to the nearest standard one when their file is edited, after a visual check. Also use `(hover: hover)`, `(pointer: coarse)` and `prefers-reduced-motion`.

## 8. Borders, radius and elevation

| Token | Value | Use |
| --- | --- | --- |
| `--radius-sm` | 6px | Admin fields and buttons, small chips |
| `--radius-md` | 9px | Status panels, form sections, member fields (8px today) |
| `--radius-lg` | 14px | Cards, post cards, tiles, brand mark |
| `--radius-xl` | 24px | Dialogs, large panels |
| `--radius-pill` | 999px | Pills, chips, Follow, Create |
| `--radius-round` | 50% | Avatars, icon buttons |
| `--shadow-card` | `0 2px 6px #40263712` | Raised cards on hover |
| `--shadow-raised` | `0 7px 22px #3823320b` | Menus, popovers |
| `--shadow-overlay` | `0 22px 90px #24152336` | Dialogs |

Borders are 1px `--color-border`; fields 1px `--color-border-field`; the current-page indicator is a 2px accent underline. Layering: masthead and admin tab bar sticky; menus above content; dialogs use the native top layer.

## 9. Iconography

One set, `components/Icon.tsx`: 24px viewBox, 1.65 stroke, round joins, `currentColor`, `aria-hidden`. The home glyph fills when current. Every icon-only button has an `aria-label` that names the object ("Save Soft knotless braids"). Don't mix icon libraries or emoji as icons.

## 10. Motion and interaction

`--duration-fast` 150ms (hover, press), `--duration-base` 200ms (menus, chips), `--duration-slow` 350ms (dialogs, media), `--ease-standard`. Motion explains a change; it never decorates. Every animation has a `prefers-reduced-motion: reduce` alternative (true today, M-044). No autoplaying audio; video waits for play under Data saver.

## 11. Component specifications

Class prefixes in use: `mn-` masthead/navigation, `sf-` feed and stream, `shp-` the shop's pages (M-144), `prm-` Promote (M-148), `ma-` social actions and dialogs, `mv-` voice player, `md-` domains, `ct-` connected pages. New components use the `ct-` layer only when no v10 component exists; otherwise port the v10 component.

| Component | Anatomy | Variants | States | Rules |
| --- | --- | --- | --- | --- |
| Button `.ct-button` | Label, optional leading icon | Primary (plum fill), Soft (`.ct-button-soft`, white, plum text), Text (`.ct-text-button`, `.ct-text-link`), Pill (`.mn-post-link`, Follow) | Default, hover (`--color-accent-hover`), focus ring, disabled (0.5 opacity, no hover), busy (label changes to "Saving…") | One primary per view. Labels are verbs. Busy keeps width. |
| Field `.ct-field` | Label, control, optional "Optional" tag, help (`.ct-field-note`), error | Text, select, textarea, file, checkbox and radio in a label | Default, focus, disabled, invalid (`aria-invalid` + message) | Visible label always; help is linked with `aria-describedby`; 1rem text on phones. |
| Number box `NumberBox` (M-196) | Text box with the number keyboard, message `.ct-box-issue` under it | Whole number, decimals, may be empty (no limit) | Default, invalid (keeps what was typed) | Use it in place of `type="number"`. A page without a form calls `numbersReady()` before it saves; it brings the wrong box into view. |
| Saved message `SavedNote`, `.ap-said` (M-196) | One line: saved, or what went wrong | Staff pages with long forms | Saved, problem | Stays in view under the header, wherever Save was pressed. |
| Card | `.sf-post` (feed), `.ct-post-card`, tiles | Post, tile, person, collection | Default, hover (desktop), selected | 14px radius, 1px line, white surface. |
| Photo carousel `.sf-media` | Photo, count top right, “Made with AI” top left (lower right on a video), round arrows | Photo, video | Loading, failed with Try again | Arrows end 5% above the photo's lower edge, and at half height on a video. The voice player `.mv-player` never lies over the picture: it stands under it, above the icons, in the feed and on the post page (M-136 addendum, 29 December). |
| Masthead and nav | Mark, destinations, search, tools, account | Desktop, compact, phone | Current (underline / filled glyph) | Do not add destinations; add to the account menu. |
| Admin tab bar `.ct-admin-nav` | Label "Admin", links | | Current underline | Sticky under the masthead. |
| Table `.ct-admin-table` in `.ct-admin-table-wrap` | Header row on `--color-bg-subtle`, uppercase xs headings | | Row hover optional | `th scope="col"`, horizontal scroll inside the wrapper, never the page. |
| Dialog | Native `<dialog>`, title, close, body, actions | `.ma-dialog` (social, v10), `.ct-dialog` (connected forms) | Open, busy (Escape blocked while sending) | Converge on one dialog style (W4). Focus returns to the opener. |
| Question before a deletion `IdentityCheck.tsx` (M-219) | `.ct-dialog`: question, one line, one button, a way out, a tip | Every deletion; the shell shows it by itself when the API answers `deletion_check_required`, so a page writes nothing | Asked, window open, signed in again, other account, busy, error | Never delete from the sign-in itself: the person presses once more. Focus starts on the title and returns to the button that was pressed. |
| Menu | `<details>` + panel | Account menu | Open, closed | Close on outside click, focus out and Escape. |
| Tabs | Text buttons with underline | Feed tabs, Activity tabs, post Comments/Services | Current | Use real tab semantics when panels swap in place. |
| Chips `.sf-topic-rail button`, `.md-family-filters button` | Label | Filter, removable selected chip | Pressed (`aria-pressed`) | Only show a filter that filters. |
| Badge `.ct-admin-badge`, eyebrow, "Made with AI" | Short label | Role, status, provenance | | xs text minimum. |
| Status panels `.ct-info`, `.is-warning`, `.ct-problem`, `.ct-success-text` | Message, optional action | Info, warning, error, success | | Errors say what happened and what to do; include Try again when retry is safe. |
| Loading `.ct-loading` | Spinner + text | | | Always says what is loading ("Opening your library…"). |
| Empty `.ct-empty-card` | Mark, display title, one sentence, optional action | | | Explain the next step, never just "No data". |
| Shop bar `.shp-bar` (M-144, M-224) | Shop, Saved, Orders, Bag with count; Ask the shop, and Compare with its number while products are chosen (a second row on a phone, which scrolls away) | Shelf, product, saved, bag, orders | Current underline; bag outlined | On every shop page, sticky under the masthead; static on a phone held sideways. |
| Shop card `.shp-card` | Photo, category, title, two lines of text, price, note, one full-width action | Simple (Add to bag), with options (Choose options), partner (Buy on …), sold out (Tell me when it’s back; See details for a partner’s) | In bag, busy, sold out, waiting for it, New, no photo yet | 2 across on phones, 3 on tablets, 4 on desktops. Notes say only what the shop knows. |
| Save a product `.shp-save`, `.shp-save-word` (M-145) | Bookmark over the card photo; bookmark and word on the product page | Saved products page adds "Tell me about" checkboxes | Off, saved (filled), waiting for the list, busy | The same bookmark as posts. Notices are off until the member turns them on. Removing on the saved page offers Undo. |
| Prices for several `.shp-steps` (M-183) | One row for each step: how many, price each | Product page, for the chosen version | Current step marked | Only when the store has steps. The line under the buttons says the price each and together. M-184: a last row leads to "Ask for a wholesale price" where the store names the number. |
| Ask the shop `.shp-ask`, `.shp-request`, `.shp-requests` (M-182) | One line with a link on the product page; a page with the form and the member's requests | From a product (already filled in), from an empty search (the words filled in) | Sent, looking for it, can be bought, can't be had | Always say that asking is not an order. M-184: in place of the buying buttons where the shop must be asked first. |
| Shop filters `.shp-find`, `.shp-panel`, `.shp-applied` | Search, category chips, count, Filters panel, sort, removable chosen filters | Hidden filters under 8 products | Open, checked, applied, no match | Never offer a filter that leads to an empty shelf. Choices live in the address. |
| Buy bar `.shp-buybar` | Price, chosen options, one button | Phones only | Shown once the main button is out of view | Sits above the phone bar; the install card waits. In checkout (`.shp-paybar`) it is the main button itself, always shown. |
| Checkout `.shp-checkout` (M-151) | Steps, one task, order summary with one button `.shp-side` | Bag, delivery, pay | Missing detail, loading prices, could not load, busy | One task a step; the step is in the address. Settled things are one line with Change (`.shp-chosen`, `.shp-receipt-name`). Two columns from 761 px. |
| Message `.shp-toast` | Text, optional link, close | | | Stays in view without moving the page; `role="status"`. |
| Plan cards `.mb-goal` (M-203) | Plan name, goal in bold, price, up to five lines with a tick | Membership | Chosen, focus ring, current plan | Radio roles with arrow keys. The goal is written in `plan-goals.ts`; every number and feature comes from the plan settings. Three stand first, the others in a closed `details` that opens when one of them is chosen |
| Choice cards `.shp-choices` (M-151) | Radio, name, price, description | Delivery, payment | Chosen (border and tick), focus ring, loading, could not load | Real radio buttons, so arrow keys work. The whole card is the target. Descriptions come from the shop unchanged; a delivery choice shows its own once chosen. |
| Send a payment `.shp-momo` (M-151, M-224) | Time left, then three numbered steps: amount and account with Copy, proof, send; the rest under More help | Waiting, last minutes (more time), being checked, closed | Busy, field error, service not answering | One page per order. Never says paid before the shop confirms. The install card is hidden here. |
| Steps `.shp-steps` | Four or five short labels | Delivery, pickup, quoted delivery | Done, now, next | Only steps the shop has confirmed; hidden for cancelled and refunded orders. |
| Step flow `.prm-progress`, `.prm-columns` (M-148) | Three labelled bars, "Step 1 of 3", one question, one full-width button | Post preview beside the step from 900 px, one line above it below that | Done, current | One question a step. Rare settings go in `.prm-details` with a working default. |
| Choice row `.prm-option` | Radio, bold choice, one short line | | Selected, focus | Up to four. The whole row is the target. |
| Post tile `.prm-posts` | Square photo, title | Link, or checkbox for several | Hover, checked, no photo | 2 across on phones, 3 on tablets, 4 on desktops. |
| Status `.prm-status`, `.prm-card` | Photo, title, one word of status, what happens next, numbers, one action | | Not paid yet, Being checked, Running, Finished, Not approved | Plain words, never the server's status name. |
| Review before a change `.mb-review` (M-190) | Question as title, when it happens, now and new side by side, gains, losses, what happens to what you have, costs, two buttons always in view | Starting, upgrade, smaller plan, billing period, renewal, cancelling, keeping | Loading, refused and shown again, busy (Escape waits), payment still to do, done | For changes to a plan. Gains may be folded, losses never. The confirm button names the act; the other keeps things as they are. |
| Offer line `.ct-offer-line` (M-220) | Small photo or the provider's initials, name and price, "By …" and when it is somebody else "Recommended by …" or "Paid partnership with …", arrow | At the foot of a post in the feed, under the post's words on its page; a provider's own service in Services | Hover, focus; own, recommended, paid, with and without photo or price | The last thing in the card, below the conversation, behind one thin line. No box, colour, label or button: the post comes first. One link with one destination. The provider always stands before the author. |
| Others line `.ct-offer-others` (M-220) | "Similar services from …" and how many others, arrow | In the feed, below the author's own row | Hover, focus; one, two or many providers, with and without the author's own row | Words only: no photo, price or button. Opens the post at its services, never a provider. Never says that the provider made the look. |
| Add my service, others switch (`OtherServices.tsx`, M-220) | One's own services to choose from, one question, Cancel and Add; for the author one tick box | Under Services on a post | Closed, opening, not loaded with retry, plan too small, no service yet, busy, refused, added; switch on, off, busy, refused | A quiet text button until it is opened. Says who is told and who reads the answer. |
| Offer sheet `.ct-offer-sheet`, story `.ct-offer-story` (M-220) | Photos with name and price on them, "Offered by" with View profile, who recommends it and the way into the post, free times, their words, one review, one main button | From the bottom on phones, beside the photo from 760 px; the same story as a card in Services and on a profile | Opening, not loaded with retry, no longer offered, message form open, sent, the viewer's own, taken off | Opens over the post and leaves it where it was. Close, Escape, the phone's Back and a press beside it close it; while a form is open neither Escape nor a press beside it does. At most one filled button: Book, or Ask when it takes no bookings. A post's photos never stand for somebody else's service. |
| Service picker `.ct-pick` (M-220) | The member's own offerings, a search for somebody else's service, the chosen one with Change and Remove, the payment box | Studio step 3 and the author's own post | Opening, nothing found, not loaded with retry, chosen, no longer available | The same rows and steps for one's own and for somebody else's. Says beside the choice what the provider is told. |
| Voice player `.mv-*` | Play, label, duration, track or waveform, Transcript | Inline, under the picture | Playing, paused, error with retry | User-started; transcript always available for public narration. |

## 12. Component states (every interactive component)

Default · hover (pointer devices only) · focus-visible (3px `--color-focus`, 3px offset) · pressed/selected (`aria-pressed`, `aria-current`, `aria-selected`) · disabled (explain why nearby if not obvious) · busy (label changes; repeated submits blocked) · error (message in text, linked to the field) · success (confirmed by the server, never optimistic for money, privacy or deletion).

Chameleon state wording: distinguish **sent** ("Sending report…"), **processing** ("Your post is being checked"), **confirmed** ("Your report was received. Reference: …") and **failed** ("We couldn't save. Try again.").

## 13. Accessibility requirements

**Keeping one's place (M-213).** `focus-keeper.ts` in the shell gives the focus back after a button was switched off or taken away, so `disabled={busy}` is fine. The keeper returns to a button only if it is a switch (`aria-pressed`, `role="switch"`), a "Show more" button of a list (`.sf-more-posts`, `.ma-page-more`) or has `data-repeatable`; mark a button so only when pressing it twice by accident costs nothing (+ and − in the bag). Beside every other button it stops at the group, the question or the new `role="alert"` message, where Enter does nothing. So a form that refuses a press should say why in a `role="alert"`. When a press opens a form or shows a result, still move the focus there yourself; the keeper then stays out of the way. Buttons with `role="tab"` or `"radio"` need `arrowKeys` from `arrow-keys.ts` on their group. A button with `aria-pressed` keeps one name in both states ("Like", never "Unlike"); Follow, which shows "Following", says what it shows. A button that asks and the one that confirms are two elements (give them a `key`), so that a held Enter cannot do both.

WCAG 2.2 AA across journeys, proven by manual as well as automated checks (Chameleon). Specifically: skip link; landmarks (`header`, `nav` with labels, `main#content`); one visible or screen-reader `h1` per page (`.sf-sr` is the visually hidden utility); names on every control; text contrast 4.5:1 and non-text 3:1; target size 24px minimum; keyboard access to everything including carousels (arrow keys) and dialogs; focus never hidden behind the sticky masthead; transcripts for voice; alt text on media ("Photo 1 shared by …", "(made with AI)"); live regions for list counts and async results; 200% zoom and 320px width without loss; reduced motion honoured.

## 14. Navigation and information architecture conventions

Five member destinations, fixed: Feed, Explore, Create, Activity, Profile (phone) and Feed, Explore, Saved, Community plus tools (desktop). Secondary destinations live in the account menu. Staff pages live under `/admin/` with the tab bar. Paths end with `/` and use query ids (`/post/?id=`, `/profile/?id=`, `/collection/?id=`) built only through `mode.ts` helpers. Photo selection uses `?photo=N`. Back links name their destination ("‹ Explore", "← Back to the feed").

## 15. Naming conventions

Tokens: `--{category}-{role}-{variant}` (`--color-text-secondary`, `--space-4`, `--radius-lg`). Classes: `{prefix}-{block}-{element}` in kebab case, state as `is-*` or ARIA attributes, never new prefixes. Components: PascalCase files in `features/connected`, one exported page component each. CSS files: `v10-*.css` for ported v10 stylesheets (kept diffable against the prototype), `connected.css` for the connected layer, `admin.css` for staff density.

## 16. Frontend implementation guidelines

- Import order: `globals.css` (primitives, base), `tokens.css` (semantic), then component sheets.
- Use semantic tokens in new and edited rules. Don't edit a `v10-*.css` file except to fix a defect; put adaptations in `connected.css` with a comment naming the reason, so the v10 diff stays readable.
- No inline styles except computed values (waveform heights, progress).
- Use the `mode.ts` path helpers, the `api.ts` client (CSRF, credentials) and the `Loading`, `Problem`, `Empty` shell helpers.
- Every class used in a component must be defined somewhere (see the check in Document 4).

## 17. Reusability and composition rules

Compose pages from: page header (`.ct-heading` with eyebrow, title, lead, optional action) · content · state component. Reuse `PostFrame/PostMedia`, `PostActions`, `NarrationPlayer`, `FollowControl`, `ReportPost`, `CollectionPostGrid`, `MorePosts`. Lists that page use `usePages`/`usePostPages` and `MorePosts`.

## 18. Introducing new components or patterns

Before adding one: check v10 for an equivalent (port it); check this document for an existing component; write down the job, states and wording; use only semantic tokens; add it to section 11; check it at 1440, 834 and 390 and with keyboard. Promote a pattern to shared only after it works in a second place (Chameleon working method step 6).

## 19. Extending existing components

Add a variant with a modifier class or a prop, not a copy. Keep accessible names and states. If a v10 component needs a connected-only change, wrap it or add a scoped rule in `connected.css` rather than forking the v10 stylesheet.

## 20. Quality assurance and consistency

For every interface change: typecheck, web tests, build; the undefined-class check; screenshots at 1440, 834 and 390; keyboard pass; contrast check of any new colour pair; wording review against Chameleon (status words, no jargon such as environment variable names in member-facing text); record evidence in the tracker. Visual acceptance against v10 is by side-by-side screenshots, not memory.

## Known weaknesses and the plan for each

| ID | Weakness | Decision |
| --- | --- | --- |
| W1 | No token layer; 288 hex values, 96 font sizes, 62 radii, 34 media queries in v10 | **Replace** literals with tokens gradually; tokens file added now. |
| W2 | Two neutral families (warm `--ink/--muted` and cool `#202322/#686B70` in the social layer) | **Refine:** keep both now (v10 look); propose converging the social layer on the warm pair after a side-by-side review with the owner. |
| W3 | Two component layers (`ct-*` older connected pages, v10 `mn/sf/ma` ports) | **Refine:** port v10 components page by page; keep `ct-*` for pages v10 does not have (admin, moderation). |
| W4 | Three dialog styles (`ma-dialog`, `ct-dialog`, `ct-ex-dialog`) | **Replace** with one dialog component using `ma-dialog` visuals. |
| W5 | Breakpoints scattered | **Refine** to four standard breakpoints. |
| W6 | Undefined class names in components | **Fix** as found; add a check to CI. |
| W7 | Controls shown before their capability exists (style chips) | **Preserve the honesty, remove the control** until it works. |

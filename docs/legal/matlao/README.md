# Matlao legal and help pages

These are the sources for the policy and help pages in the Matlao app (decisions M-069 and M-152):

| File | App page | Status |
| --- | --- | --- |
| [terms-of-service.md](terms-of-service.md) | `/terms/` | 1.0, in force from 26 December 2026 |
| [privacy-notice.md](privacy-notice.md) | `/privacy/` | 1.0, in force from 26 December 2026 |
| [shop-terms.md](shop-terms.md) | `/shop/terms/` | 1.0, in force from 26 December 2026 |
| [shop-returns.md](shop-returns.md) | `/shop/returns/` | 1.0, in force from 26 December 2026 |
| [hair-returns.md](hair-returns.md) | `/shop/returns/hair/` | 1.0, in force from 26 December 2026 |
| [shop-delivery.md](shop-delivery.md) | `/shop/delivery/` | 1.0, in force from 26 December 2026 |
| [buyer-protection.md](buyer-protection.md) | `/shop/protection/` | 1.0, in force from 26 December 2026 |
| [wallet-rules.md](wallet-rules.md) | `/wallet/rules/` | 1.0, in force from 26 December 2026 |
| [fraud-rules.md](fraud-rules.md) | `/trust/fraud/` | 1.0, in force from 26 December 2026 |
| [community-rules.md](community-rules.md) | `/rules/` | Draft 0.1, 13 December 2026 |
| [help.md](help.md) | `/help/` | Draft 0.1, 24 December 2026 |

The first four were adapted from AccessLobby's drafts (DesignJenius, 12 December 2026) and written from what Matlao does in its code on `main` at `821712c`: sign-in through AccessLobby, posts with narration and transcripts, AI transcription and articles (OpenAI, Anthropic), "Made with AI" photos, storage on Backblaze B2, Cloudflare, WooCommerce payments, Data Saver photo caching, Download my data and Delete my account (M-063).

**The owner approved the pages marked 1.0 for use from the shop's launch, on 23 December 2026 (M-152). Legal review is still outstanding**, so no page may say or suggest that a lawyer has reviewed it. A page shows "Draft, not yet in force" until its "In force from" row holds a date. Help shows its draft version at the foot instead (M-154 addendum). None of them is indexed by search engines.

## Placeholders to fill

Search for `[OWNER TO CONFIRM` in the two drafts. A page in force carries no placeholder: what is not known is left out rather than guessed. Open items:

- The legal entity that runs Matlao. AccessLobby's owner gave DesignJenius, Festac Town, Lagos, Nigeria. On 21 December 2026 the owner gave Matlao's address (No. 1 Adjei Adjetey Street, Ashaley Botwe, Accra, Ghana), WhatsApp 0596021590 (messages only), support@matlao.com and privacy@matlao.com. The owner then gave the registered business name, BPA CETECH GLOBAL LTD, and WhatsApp reply hours: 9am to 4pm, Monday to Friday, answered as soon as possible.
- The Matlao contact email (used for help, privacy requests and appeals).
- The data-protection contact, and the Data Protection Commission (Ghana) registration number.
- The effective date of the community rules and help page.
- Refunds of plan payments when a member changes their mind (the terms cover only double and wrong charges).
- AI providers' data-use and retention terms, and whether they train on member content.
- Backblaze B2 storage region, the server host and country, and transfer safeguards.
- How long backups, logs and the records kept after deletion are held.
- Response times for privacy requests and appeals.
- How members label their own AI-made images.
- Matlao account suspension (not built; staff ask AccessLobby today).

## How the app shows them

The app cannot read this folder when its container image is built (only `apps/web` is copied), so the text is copied into `apps/web/src/features/connected/legal-sources.ts`. After editing a file here, run from the repository root:

```
node apps/web/scripts/sync-legal.mjs
```

The web test `legal-pages.test.ts` fails if the copy and these files differ. The page reads the version and date from the table at the top of each file.

Supported markdown: `##` and `###` headings, paragraphs, `-` and `1.` lists, tables, `**bold**`, `` `code` `` and links. Links to the other files here become links to their app pages.

## Changing a page in force

1. Change the text, raise the version and set the new "In force from" date. An order keeps the terms its buyer saw when paying.
2. Run the sync script and the web tests, then release.
3. A lawyer should review all of them for Ghana (Electronic Transactions Act, 2008, Act 772, on returns; Data Protection Act, 2012, Act 843) and any other market. The first question is whether hair must still be sealed for a change of mind.

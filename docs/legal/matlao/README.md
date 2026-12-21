# Matlao legal and help pages (drafts)

These are the sources for four pages in the Matlao app (decision M-069):

| File | App page | Status |
| --- | --- | --- |
| [terms-of-service.md](terms-of-service.md) | `/terms/` | Draft 0.1, 13 December 2026 |
| [privacy-notice.md](privacy-notice.md) | `/privacy/` | Draft 0.1, 13 December 2026 |
| [community-rules.md](community-rules.md) | `/rules/` | Draft 0.1, 13 December 2026 |
| [help.md](help.md) | `/help/` | Draft 0.1, 13 December 2026 |

They were adapted from AccessLobby's drafts (DesignJenius, 12 December 2026) and written from what Matlao does in its code on `main` at `821712c`: sign-in through AccessLobby, posts with narration and transcripts, AI transcription and articles (OpenAI, Anthropic), "Made with AI" photos, storage on Backblaze B2, Cloudflare, WooCommerce payments, Data Saver photo caching, Download my data and Delete my account (M-063).

**A lawyer must review every document before it is published.** Each page shows "Draft, not yet in force" until then, and none of them is indexed by search engines.

## Placeholders to fill

Search for `[OWNER TO CONFIRM` in these files. Open items:

- The legal entity that runs Matlao. AccessLobby's owner gave DesignJenius, Festac Town, Lagos, Nigeria. On 21 December 2026 the owner gave Matlao's address (No. 1 Adjei Adjetey Street, Ashaley Botwe, Accra, Ghana), WhatsApp 0596021590 (messages only), support@matlao.com and privacy@matlao.com. The owner then gave the registered business name, BPA CETECH GLOBAL LTD, and WhatsApp reply hours: 9am to 4pm, Monday to Friday, answered as soon as possible.
- The Matlao contact email (used for help, privacy requests and appeals).
- The data-protection contact, and the Data Protection Commission (Ghana) registration number.
- Governing law and courts, and the effective date.
- AI providers' data-use and retention terms, and whether they train on member content.
- Who hosts WooCommerce and which payment providers it uses; the refund policy.
- Backblaze B2 storage region, the server host and country, and transfer safeguards.
- How long backups, logs and the records kept after deletion are held.
- Response times for privacy requests and appeals.
- How members label their own AI-made images.
- Matlao account suspension (not built; staff ask AccessLobby today).
- Whether Matlao is a party to deals between members.

## How the app shows them

The app cannot read this folder when its container image is built (only `apps/web` is copied), so the text is copied into `apps/web/src/features/connected/legal-sources.ts`. After editing a file here, run from the repository root:

```
node apps/web/scripts/sync-legal.mjs
```

The web test `legal-pages.test.ts` fails if the copy and these files differ. The page reads the version and date from the table at the top of each file.

Supported markdown: `##` and `###` headings, paragraphs, `-` and `1.` lists, tables, `**bold**`, `` `code` `` and links. Links to the other files here become links to their app pages.

## Before publishing

1. Fill every placeholder.
2. Have a lawyer review all four documents for Ghana (Data Protection Act, 2012, Act 843) and any other market.
3. Remove the "Draft" box, set the version and the "In force from" date, run the sync script and release.

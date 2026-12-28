import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { headingId, inForce, legalLayout, linkTarget, pageBlocks, parseInline, parseLegal } from "../src/features/connected/legal-markdown.ts";
import { legalSources } from "../src/features/connected/legal-sources.ts";

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
const FILES = { terms: "terms-of-service.md", privacy: "privacy-notice.md", rules: "community-rules.md", help: "help.md", shopTerms: "shop-terms.md", returns: "shop-returns.md", hairReturns: "hair-returns.md", delivery: "shop-delivery.md", protection: "buyer-protection.md", wallet: "wallet-rules.md", fraud: "fraud-rules.md" } as const;
type Key = keyof typeof FILES;
const DRAFTS: Key[] = ["rules", "help"];
const IN_FORCE = (Object.keys(FILES) as Key[]).filter(key => !DRAFTS.includes(key));
const draft = (file: string) => readFileSync(new URL("../../../docs/legal/matlao/" + file, import.meta.url), "utf8");

test("the app's copy of the policies matches docs/legal/matlao (run apps/web/scripts/sync-legal.mjs)", () => {
  for (const [key, file] of Object.entries(FILES)) assert.equal(legalSources[key as keyof typeof FILES], draft(file), file);
});

test("policies in force carry a version and a date, and leave nothing undecided or marked as a draft", () => {
  for (const key of IN_FORCE) {
    const doc = parseLegal(legalSources[key]);
    assert.ok(doc.title, key);
    assert.equal(doc.version, key === "privacy" ? "1.2" : "1.0", key);
    assert.equal(doc.effective, key === "privacy" ? "28 December 2026" : "26 December 2026", key);
    assert.equal(inForce(doc), true, key);
    assert.doesNotMatch(legalSources[key], /TO CONFIRM|\bDraft\b|not in force|\[[a-z ]+\](?!\()/, key);
    // Nothing claims a review that has not happened.
    assert.doesNotMatch(legalSources[key], /lawyer (has )?(reviewed|approved)|legally approved|certified/i, key);
  }
  assert.equal(inForce(parseLegal("# T\n\n| | |\n| --- | --- |\n| In force from | **[OWNER TO CONFIRM: effective date]** |")), false);
});

test("the pages still in draft say so, and their opening draft box is replaced by the page notice", () => {
  for (const key of DRAFTS) {
    const doc = parseLegal(legalSources[key]);
    assert.equal(inForce(doc), false, key);
    assert.ok(doc.title, key);
    assert.equal(doc.version, "Draft 0.1", key);
    assert.equal(doc.date, key === "help" ? "24 December 2026" : "13 December 2026", key);
    assert.equal(doc.blocks[0].kind, "quote", key);
    assert.notEqual(pageBlocks(doc)[0].kind, "quote", key);
    assert.ok(doc.blocks.filter(block => block.kind === "heading").length >= 4, key);
    assert.match(legalSources[key], /\[OWNER TO CONFIRM/, key);
  }
});

test("the drafts describe what Matlao actually does", () => {
  const privacy = legalSources.privacy;
  for (const fact of ["AccessLobby", "OpenAI", "Anthropic", "Made with AI", "Backblaze B2", "Cloudflare", "Paystack", "Medusa", "Consolidated Businesses", "WooCommerce", "MoMo", "up to one day", "30 days", "Download my data", "Act 843", "Data Protection Commission", "18 or older", "__Host-matlao_session"]) assert.ok(privacy.includes(fact), fact);
  assert.match(privacy, /tell the Data Protection Commission and the people affected/);
  const rules = legalSources.rules;
  for (const fact of ["Harassment", "Hate", "under 18", "Nudity", "Scams", "Spam", "Impersonation", "without rights", "Misleading AI images", "Unsafe hair and beauty claims", "within 24 hours", "**hide**", "**remove**", "**suspend**", "within 7 days", "\"Made with AI\" label"]) assert.ok(rules.includes(fact), fact);
  assert.match(legalSources.terms, /\*\*18 or older\*\*/);
  for (const fact of ["Report or block", "Delete account", "Keep my account", "community-rules.md", "/help/contact/", "support@matlao.com", "privacy@matlao.com", "+233 59 602 1590", "Ashaley Botwe"]) assert.ok(legalSources.help.includes(fact), fact);
  assert.match(draft("README.md"), /Legal review is still outstanding/);
});

test("links between drafts become app pages, and unsafe addresses become plain text", () => {
  assert.deepEqual(linkTarget("community-rules.md#appeals"), { href: "/rules/#appeals", external: false });
  assert.deepEqual(linkTarget("privacy-notice.md"), { href: "/privacy/", external: false });
  assert.deepEqual(linkTarget("https://www.dataprotection.org.gh"), { href: "https://www.dataprotection.org.gh", external: true });
  assert.equal(linkTarget("javascript:alert(1)"), null);
  assert.equal(linkTarget("//evil.example/"), null);
  assert.equal(linkTarget("http://insecure.example/"), null);
  assert.deepEqual(parseInline("see [this](javascript:void0) now"), [{ kind: "text", text: "see this now" }]);
  assert.equal(headingId("5. Appeals"), "appeals");
  assert.equal(headingId("16. Contact and complaints"), "contact-and-complaints");
  // The help page's appeal link lands on a heading that exists.
  assert.ok(parseLegal(legalSources.rules).blocks.some(block => block.kind === "heading" && block.id === "appeals"));
});

test("bold, placeholders, code, lists and tables are read without HTML", () => {
  assert.deepEqual(parseInline("A **[OWNER TO CONFIRM: x]** and **b**, `c` <i>"), [
    { kind: "text", text: "A " }, { kind: "strong", text: "[OWNER TO CONFIRM: x]", placeholder: true },
    { kind: "text", text: " and " }, { kind: "strong", text: "b", placeholder: false },
    { kind: "text", text: ", " }, { kind: "code", text: "c" }, { kind: "text", text: " <i>" },
  ]);
  const doc = parseLegal("# T\n\n| | |\n| --- | --- |\n| Version | V1 |\n| Date of this draft | D |\n\n| What | Why |\n| --- | --- |\n| a | b |\n\n1. one\n2. two\n- three\n\nline one\nline two\n\n```\nnode x\n```\n#### four");
  assert.equal(doc.title, "T");
  assert.equal(doc.version, "V1");
  assert.equal(doc.date, "D");
  const [meta, table, ordered, unordered, paragraph, last] = doc.blocks;
  assert.ok(meta.kind === "table" && meta.head === null && meta.rows.length === 2);
  assert.ok(table.kind === "table" && table.head?.length === 2 && table.rows.length === 1);
  assert.ok(ordered.kind === "list" && ordered.ordered && ordered.items.length === 2);
  assert.ok(unordered.kind === "list" && !unordered.ordered && unordered.items.length === 1);
  assert.deepEqual(paragraph, { kind: "paragraph", content: [{ kind: "text", text: "line one line two" }] });
  assert.deepEqual(last, { kind: "paragraph", content: [{ kind: "text", text: "#### four" }] });
  assert.equal(doc.blocks.length, 6);
});

test("the shop's rules agree with each other and with what the owner approved (M-152)", () => {
  const { returns, hairReturns, delivery, protection, shopTerms } = legalSources;
  assert.match(returns, /Tell us within 14 days/);
  assert.match(returns, /within 5 working days of receiving it/);
  assert.match(returns, /within 2 working days after we approve it/);
  assert.match(returns, /Within 30 days for hair, haircare and beauty products, 90 days for hair tools and other goods/);
  assert.match(returns, /never replace a refund you are owed with store credit/);
  assert.match(hairReturns, /as long as the product pack is still sealed/);
  assert.match(hairReturns, /covered even after you open it/);
  assert.match(delivery, /We do not offer cash on delivery/);
  assert.match(delivery, /no later than 14 days after your payment is confirmed/);
  assert.match(protection, /We decide within 10 working days/);
  // One appeal period, and one rule for a pack opened after a late delivery, on every page that says it.
  for (const text of [returns, protection, legalSources.fraud]) assert.match(text, /You have 14 days to disagree|appeal( once,)? within 14 days/);
  assert.match(delivery, /An opened hair pack is fine in this case/);
  assert.match(hairReturns, /opened, not worn \| No, unless it arrived late/);
  for (const text of [returns, shopTerms]) assert.match(text, /the one that is better for you applies/);
  for (const text of [returns, shopTerms]) assert.match(text, /Consolidated Businesses/);
  for (const text of [returns, hairReturns, delivery, protection, shopTerms, legalSources.fraud]) assert.match(text, /\/help\/contact\/|WhatsApp|reference number/);
});

test("every link between the policies leads to a page that exists", () => {
  for (const key of Object.keys(FILES) as Key[]) for (const [, href] of legalSources[key].matchAll(/\]\(([^)\s]+)\)/g)) {
    const target = linkTarget(href);
    assert.ok(target, `${key}: ${href}`);
    if (target.external || target.href.startsWith("#")) continue;
    const path = target.href.split(/[?#]/)[0];
    assert.doesNotThrow(() => read(`app${path}page.tsx`), `${key}: ${href}`);
  }
});

test("the pages exist, show the draft notice only while a page is a draft, and ask search engines not to index them", () => {
  for (const [route, key] of [["terms", "terms"], ["privacy", "privacy"], ["rules", "rules"], ["help", "help"], ["shop/returns", "returns"], ["shop/returns/hair", "hairReturns"], ["shop/delivery", "delivery"], ["shop/protection", "protection"], ["shop/terms", "shopTerms"], ["wallet/rules", "wallet"], ["trust/fraud", "fraud"]]) {
    const page = read(`app/${route}/page.tsx`);
    assert.match(page, /robots: \{ index: false, follow: false \}/, route);
    assert.ok(page.includes(`<LegalPage page="${key}" />`), route);
  }
  const legal = read("features/connected/Legal.tsx");
  assert.match(legal, /!inForce\(doc\) && <DraftNotice doc=\{doc\} \/>/);
  // Help opens with how to reach us, then one folded question each; it keeps its draft version at the foot.
  assert.match(legal, /help \? <HelpTopics/);
  assert.match(legal, /help && !inForce\(doc\) && <p className="ct-legal-dates ct-help-version">/);
  const topics = legalSources.help.match(/^## .+$/gm) ?? [];
  assert.equal(topics[0], "## Other ways to reach us");
  assert.match(legalSources.help.split("\n## ")[1], /WhatsApp[\s\S]*support@matlao\.com[\s\S]*call 112/, "contact details and the emergency number are never folded away");
  assert.match(legal, /Draft, not yet in force/);
});

test("help and the policies are linked from the menu, sign-up, Studio review and problem screens", () => {
  const shell = read("features/connected/Shell.tsx");
  for (const href of ["/help/", "/rules/", "/terms/", "/privacy/"]) assert.ok(shell.includes(`<Link href="${href}">`), href);
  assert.match(shell, /export function Problem[\s\S]*?href="\/help\/">Get help<\/Link>/);
  assert.match(read("app/not-found.tsx"), /href="\/help\/">Get help/);
  assert.match(read("features/connected/SignInProblem.tsx"), /href="\/help\/">Get help/);
  const links = read("features/connected/legal-links.tsx");
  assert.match(links, /By creating an account you agree to the <Link href="\/terms\/">Terms<\/Link> and <Link href="\/privacy\/">Privacy notice<\/Link>/);
  // Every screen that offers "Create an account" says what the person agrees to.
  const dir = new URL("../src/features/connected/", import.meta.url);
  const offering = readdirSync(dir).filter(file => file.endsWith(".tsx") && readFileSync(new URL(file, dir), "utf8").includes(">Create an account<"));
  assert.ok(offering.length >= 5);
  for (const file of offering) {
    const source = readFileSync(new URL(file, dir), "utf8");
    assert.equal(source.split("<SignupConsent />").length, source.split(">Create an account<").length, file);
  }
  const studio = read("features/connected/Studio.tsx");
  assert.match(studio, /hidden=\{step !== 3\}[\s\S]*href="\/rules\/" target="_blank"/);
  const account = read("features/connected/Account.tsx");
  assert.match(account, /<LegalLinks \/>/);
  // The shell must not carry the policy text.
  assert.doesNotMatch(shell, /legal-sources|from "\.\/Legal"/);
  assert.doesNotMatch(links, /legalSources/);
});

test("the returns rule is said where people decide: product, bag, checkout and orders (M-152)", () => {
  const promise = read("features/connected/ShopPromise.tsx");
  // Hair's sealed-pack rule is on the page itself, never only behind the link.
  assert.equal(promise.match(/[Hh]air and beauty items must still be sealed/g)?.length, 2);
  assert.match(promise, /By paying, you agree to the <a href="\/shop\/terms\/" target="_blank"/);
  assert.match(read("features/connected/ShopParts.tsx"), /<ReturnsPromise \/>/);
  assert.match(read("features/connected/ShopProduct.tsx"), /!redirect && <p><ReturnsPromise \/>/);
  const shop = read("features/connected/Shop.tsx");
  assert.ok(shop.indexOf("<PayingMeans />") > 0 && shop.indexOf("<PayingMeans />") < shop.lastIndexOf("type=\"submit\""));
  assert.match(shop, /order\.goodsPaidAt && <OrderHelp \/>/);
});

test("a policy in force opens with the answer: its first lines, then In short, then the full text (M-152)", () => {
  for (const key of ["returns", "hairReturns", "delivery", "protection"] as const) {
    const doc = parseLegal(legalSources[key]);
    const all = pageBlocks(doc);
    const { lead, short, blocks } = legalLayout(all, true);
    assert.equal(lead[0].kind, "paragraph", key);
    assert.ok(!lead.some(block => block.kind === "table"), key);
    assert.ok(short.length === 1 && short[0].kind === "list" && short[0].items.length <= 4, key);
    // Only the dates table and the "In short" heading are drawn another way; no rule is lost.
    assert.equal(lead.length + short.length + blocks.length, all.length - 2, key);
  }
  // The terms name the company and the law in their first table, so it stays.
  assert.ok(legalLayout(pageBlocks(parseLegal(legalSources.terms)), true).lead.some(block => block.kind === "table"));
  const draftBlocks = pageBlocks(parseLegal(legalSources.rules));
  assert.deepEqual(legalLayout(draftBlocks, false), { lead: [], short: [], blocks: draftBlocks });
});

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

// M-073 and M-074: FLAIROC links leave through the counted redirect; Admin > Revenue exists.
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

test("FLAIROC links go through /api/out/flairoc in a new tab, never straight to the stored address", () => {
  const shop = read("../src/features/connected/Shop.tsx");
  const rails = read("../src/features/connected/ShopRails.tsx");
  const links = read("../src/features/connected/shop-catalog.ts");
  assert.match(links, /`\/api\/out\/flairoc\/\$\{encodeURIComponent\(id\)\}\?src=\$\{src\}&market=\$\{encodeURIComponent\(market\)\}`/);
  for (const source of [shop, rails]) {
    assert.doesNotMatch(source, /href=\{p\.url\}/);
    assert.match(source, /href=\{flairocHref\(p\.id, "(shop|explore)", market\)\} target="_blank" rel="nofollow noopener noreferrer"/);
    assert.match(source, /View on FLAIROC (?:<span aria-hidden="true">)?↗/);
  }
});

test("Admin > Revenue is registered for admins and finance staff and states what it does not report", () => {
  assert.ok(existsSync(new URL("../src/app/admin/revenue/page.tsx", import.meta.url)));
  assert.match(read("../src/features/connected/admin-sections.ts"), /\{ href: "\/admin\/revenue\/", label: "Revenue", show: duty\("revenue\.view"\),/);
  const page = read("../src/features/connected/AdminRevenue.tsx");
  assert.match(page, /\/api\/admin\/revenue\?from=/);
  assert.match(page, /view\.flairoc\.note/);
  assert.match(page, /view\.campaigns\.note/);
  assert.match(page, /view\.costs/);
});

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");

test("the wallet has a page, an admin page and links from the menu, settings and admin nav (M-100)", () => {
  assert.ok(existsSync(new URL("../src/app/wallet/page.tsx", import.meta.url)));
  assert.ok(existsSync(new URL("../src/app/admin/wallet/page.tsx", import.meta.url)));
  assert.match(read("menu-groups.ts"), /href: "\/wallet\/", label: "Wallet"/);
  assert.match(read("Account.tsx"), /href="\/wallet\/">Open wallet/);
  assert.match(read("admin-sections.ts"), /\/admin\/wallet\//);
});

test("a top-up needs the no-withdrawal, no-refund rule accepted, and plans and Promote can be paid from the wallet", () => {
  const wallet = read("Wallet.tsx");
  assert.match(wallet, /acceptRules: accepted/);
  assert.match(wallet, /disabled=\{busy \|\| !accepted/);
  assert.match(wallet, /can’t be withdrawn or refunded/);
  assert.match(read("Membership.tsx"), /payWith: "wallet"/);
  assert.match(read("PromoteResults.tsx"), /step\(c, "wallet"/);
  assert.match(read("PromoteFlow.tsx"), /key: "wallet"/);
  assert.doesNotMatch(read("Shop.tsx"), /\/api\/wallet/, "the shop does not take wallet money");
});

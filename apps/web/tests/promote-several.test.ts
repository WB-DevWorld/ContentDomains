import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("several posts and places at once have their own page, and a blocked delete says how to spend down (M-108, M-148)", () => {
  const several = read("src/features/connected/PromoteSeveral.tsx");
  assert.match(several, /\/api\/promotions\/bundle\/quote/);
  // Both ways to pay go through one request that carries the quote the buyer agreed to.
  assert.match(several, /"\/api\/promotions\/bundle\/" \+ method, \{[^\n]*agreed: quote\?\.agreed/);
  assert.match(several, /buy\("wallet"\)/);
  assert.match(several, /buy\("checkout"\)/);
  assert.match(several, /by card or Mobile Money/i);
  assert.match(read("src/app/promote/several/page.tsx"), /PromoteSeveral/);
  // Old links and bookmarks to the one long page still arrive.
  assert.match(read("src/features/connected/Promote.tsx"), /#several[\s\S]*\/promote\/several\//);
  const account = read("src/features/connected/Account.tsx");
  assert.match(account, /To delete, spend the balance to/);
  assert.match(account, /href="\/promote\/several\/"/);
  assert.match(account, /href="\/plans\/"/);
  assert.match(read("src/features/connected/Wallet.tsx"), /href="\/promote\/several\/"/);
});

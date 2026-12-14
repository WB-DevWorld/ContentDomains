import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("several posts and places at once from the wallet, and a blocked delete says how to spend down (M-108)", () => {
  const promote = read("src/features/connected/Promote.tsx");
  assert.match(promote, /id="several"/);
  assert.match(promote, /\/api\/promotions\/bundle\/quote/);
  assert.match(promote, /\/api\/promotions\/bundle\/wallet/);
  assert.match(promote, /\/api\/promotions\/bundle\/checkout/);
  assert.match(promote, /by card or mobile money/);
  assert.match(promote, /At most 10 posts, 5 places and 20 campaigns at once/);
  const account = read("src/features/connected/Account.tsx");
  assert.match(account, /To delete, spend the balance to/);
  assert.match(account, /href="\/promote\/#several"/);
  assert.match(account, /href="\/plans\/"/);
  assert.match(read("src/features/connected/Wallet.tsx"), /Promote several at once/);
});

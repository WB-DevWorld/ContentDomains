import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");

test("sign-out offers Matlao only or every connected app, from the menu and the account page", () => {
  for (const file of ["Shell.tsx", "Account.tsx"]) {
    const source = read(file);
    assert.match(source, /leave\("this_app"\)/, file);
    assert.match(source, /leave\("all_connected_apps"\)/, file);
    assert.match(source, /Sign out of Matlao/, file);
    assert.match(source, /Sign out of all apps/, file);
    assert.doesNotMatch(source, /\/api\/auth\/logout/, file + " uses the shared sign-out");
  }
  const helper = read("signout.ts");
  assert.match(helper, /body: \{ scope \}/);
  // Only an https AccessLobby page from the server's answer is followed, never a script or credentials URL.
  assert.match(helper, /url\.protocol === "https:" && !url\.username && !url\.password/);
  // Both places leave nothing behind for the next person on the device.
  assert.match(helper, /clearDrafts\(\); clearShopLocal\(\); clearProgress\(\); clearComments\(\);/);
});

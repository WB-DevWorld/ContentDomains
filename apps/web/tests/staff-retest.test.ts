import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { secondsLong } from "../src/features/studio/narration.ts";

const read = (file: string) => readFileSync(new URL("../src/features/connected/" + file, import.meta.url), "utf8");

// What the second staff test of staging found (M-231).
test("a voice note that is too short is named with its length and never sent", () => {
  const panel = read("Library.tsx");
  const check = panel.indexOf("await shortVoice(file, minimumVoice)");
  assert.ok(check > 0 && check < panel.indexOf("await uploadFile(sending"), "checked before anything is sent");
  assert.match(panel, /Record at least \$\{minimumVoice\} seconds to continue\./);
  assert.match(readFileSync(new URL("../src/features/studio/narration.ts", import.meta.url), "utf8"), /decodeAudioData[\s\S]*catch \{ return null; \}/, "a wrong header, or a browser that cannot read the length, leaves it to the server");
  assert.match(read("Studio.tsx"), /<UploadPanel [^\n]*minimumVoice=\{minimum\}/);
});

test("a length is said in whole seconds, also when a browser decodes a little less", () => {
  assert.deepEqual([0.4, 1.9, 2, 2.9999, 3, 3.98, 59.2].map(secondsLong), ["about 1 second", "about 1 second", "2 seconds", "3 seconds", "3 seconds", "3 seconds", "59 seconds"]);
});

test("a control that would be refused says so before it is used", () => {
  assert.match(read("ManagedAccounts.tsx"), /manager && item\.canSwitchIn !== false && <button/);
  const own = read("OwnOfferings.tsx");
  assert.match(own, /session\?\.account\.managed && !current\) return <p/);
});

test("a setting that is read only when opened never claims to be on", () => {
  const settings = read("AskSetting.tsx");
  assert.doesNotMatch(settings, /note="People can/);
  assert.equal(settings.match(/note="Choose if people can/g)?.length, 2);
  assert.match(settings, /Saved\. This is off\./);
});

test("a seller reads what a booking brings in whole sentences", () => {
  const bookings = read("Bookings.tsx");
  for (const words of bookings.match(/const REASON_LABEL[\s\S]*?\};/)![0].matchAll(/: "([^"]+)"/g)) assert.match(words[1]!, /^This .*\.$/);
  assert.match(bookings, /You get \{b\.sellerGetsMinor === b\.feeMinor/);
});

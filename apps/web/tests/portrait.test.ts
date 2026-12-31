import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { openToEveryone } from "../src/features/connected/visibility.ts";

const read = (name: string) => readFileSync(new URL("../src/features/connected/" + name, import.meta.url), "utf8");

test("only a public photo, or one that follows its post, can be a profile picture without asking", () => {
  assert.equal(openToEveryone(undefined), true);
  assert.equal(openToEveryone({ visibility: "public" }), true);
  for (const visibility of ["private", "person", "link"] as const) {
    assert.equal(openToEveryone({ visibility }), false, visibility);
    assert.equal(openToEveryone({ visibility, follows: "post" }), true, visibility);
  }
});

test("every picture of a person falls back to initials when it does not load", () => {
  const portrait = read("Portrait.tsx");
  assert.match(portrait, /if \(!url \|\| failed === url\) return <span aria-hidden="true">\{initials\(name\)\}<\/span>/);
  assert.match(portrait, /onError=\{\(\) => setFailed\(url\)\}/);
  assert.match(portrait, /complete && image\.current\.naturalWidth === 0/, "also when it failed before the page was ready");
  for (const name of ["ProfilePortfolio.tsx", "community-cards.tsx"]) {
    assert.match(read(name), /<Portrait url=/, name);
    assert.doesNotMatch(read(name), /<img src=\{[a-z.]*portraitUrl\}/, name);
  }
});

test("a photo that is not public is asked about in place, and becomes public only with the save", () => {
  const profile = read("ProfilePortfolio.tsx");
  const editor = profile.slice(profile.indexOf("function ProfileEditor"), profile.indexOf("function PortfolioView"));
  assert.match(editor, /Your profile picture is seen by everyone, and this photo is not public yet\. Make it public\?/);
  assert.match(editor, /id !== saved && !photo\?\.shownPublicly/);
  assert.match(editor, />Use this photo</);
  assert.match(editor, />Choose another</);
  assert.match(editor, /if \(asking && portraitAssetId !== saved\) \{ question\.current\?\.focus\(\); return; \}/, "an open question is answered before saving");
  assert.match(editor, /agreed \? \{ makePortraitPublic: true as const \}/);
  assert.match(editor, /error\.code === "portrait_not_public"/);
  assert.equal(editor.match(/await api\(/g)?.length, 1, "the save is the only request");
  assert.doesNotMatch(editor, /\/visibility/);
});

test("the owner is told when others see initials, and the library warns before the picture is closed", () => {
  const profile = read("ProfilePortfolio.tsx");
  assert.match(profile, /\{own && <PortraitNotice /);
  assert.match(profile, /Other people see your initials, not this picture\./);
  assert.match(read("Library.tsx"), /profilePicture=\{item\.profilePicture\}/);
  const control = read("CollectionPrivacy.tsx");
  assert.match(control, /profilePicture && selected !== "public"/);
  assert.ok(control.indexOf("This is your profile picture.") < control.indexOf('onClick={() => void save()}'), "the warning stands before Save");
});

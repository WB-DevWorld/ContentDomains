import assert from "node:assert/strict";
import { test } from "node:test";
import { canStartAgain, wordsToFill, writtenByNote } from "../src/features/connected/transcript-state.ts";

test("the AI's words go in only when somebody asked and the field is still empty (M-233)", () => {
  const ready = { state: "ready", transcript: "Knotless braids" } as const;
  assert.equal(wordsToFill("", ready, true), "Knotless braids");
  assert.equal(wordsToFill("  ", ready, true), "Knotless braids");
  assert.equal(wordsToFill("My own words", ready, true), null);
  // Somebody who cleared the field on purpose, or came back to the page, is left alone.
  assert.equal(wordsToFill("", ready, false), null);
  assert.equal(wordsToFill("", { state: "working" }, true), null);
  assert.equal(wordsToFill("", null, true), null);
});

test("the AI's words are offered again only when the text differs from them", () => {
  assert.equal(canStartAgain("Braids", "Braids "), false);
  assert.equal(canStartAgain("", "Braids"), true);
  assert.equal(canStartAgain("Twists", "Braids"), true);
  assert.equal(canStartAgain("Twists", undefined), false);
});

test("the creator reads whose words are on their post", () => {
  const day = () => "1 January 2027";
  assert.equal(writtenByNote({ writtenBy: "creator", correctedAt: "x" }, day), "Checked by you on 1 January 2027.");
  assert.equal(writtenByNote({ writtenBy: "creator" }, day), "These are your own words.");
  assert.match(writtenByNote({ writtenBy: "matlao" }, day), /misheard/);
  assert.equal(writtenByNote({ writtenBy: null }, day), "");
  assert.equal(writtenByNote(undefined, day), "");
});

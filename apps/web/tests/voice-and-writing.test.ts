import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { contactNeeds } from "../src/features/connected/contact-topics.ts";
import { HEARD_LEVEL, isSilent, loudness } from "../src/features/connected/hearing.ts";
import { postFacts } from "../src/features/connected/structured-data.ts";
import { applyMark } from "../src/features/studio/rich-format.ts";

const read = (name: string) => readFileSync(new URL("../src/features/" + name, import.meta.url), "utf8");

test("the writing buttons change the chosen words, and take the marks off again (issue 1)", () => {
  assert.deepEqual(applyMark("soft curls", 5, 10, "bold"), { value: "soft **curls**", start: 5, end: 14 });
  assert.deepEqual(applyMark("soft **curls**", 5, 14, "bold"), { value: "soft curls", start: 5, end: 10 });
  assert.deepEqual(applyMark("soft **curls**", 7, 12, "bold"), { value: "soft curls", start: 5, end: 10 });
  assert.equal(applyMark("soft curls", 0, 5, "italic").value, "_soft_ curls", "a space at the edge stays outside");
  assert.equal(applyMark("one\n\ntwo", 0, 8, "bold").value, "**one**\n\n**two**", "marks never cross a line");
  assert.deepEqual(applyMark("soft ", 5, 5, "bold"), { value: "soft ****", start: 7, end: 7 }, "typing continues between the marks");
  assert.equal(applyMark("wash $& go", 5, 7, "bold").value, "wash **$&** go");
});

test("the writing buttons leave no stray marks behind", () => {
  // Bold on, two words, bold off: typing goes on outside the marks.
  assert.deepEqual(applyMark("**soft**", 6, 6, "bold"), { value: "**soft**", start: 8, end: 8 });
  assert.deepEqual(applyMark("a ****", 4, 4, "bold"), { value: "a ", start: 2, end: 2 }, "pressed twice on nothing");
  assert.equal(applyMark("**soft** curls", 4, 4, "bold").value, "**soft** curls");
  assert.equal(applyMark("- wash\n1. comb", 0, 14, "bold").value, "- **wash**\n1. **comb**", "a list stays a list");
  assert.deepEqual(applyMark("**soft curls**", 2, 6, "bold"), { value: "soft **curls**", start: 0, end: 4 });
  assert.equal(applyMark("a **b** c", 0, 9, "bold").value, "**a b c**");
  assert.equal(applyMark("**a** b **c**", 5, 8, "bold").value, "**a b c**");
  assert.equal(applyMark("_soft_ curls", 0, 12, "bold").value, "**_soft_ curls**");
  assert.deepEqual(applyMark("a   b", 1, 4, "bold"), { value: "a   b", start: 1, end: 4 });
  assert.equal(applyMark("\nwash", 0, 0, "bullets").value, "- \nwash");
});

test("Bullets and Numbers work on whole lines and replace each other", () => {
  assert.equal(applyMark("wash\ncomb\ndry", 2, 7, "bullets").value, "- wash\n- comb\ndry");
  assert.equal(applyMark("- wash\n- comb", 0, 13, "numbers").value, "1. wash\n2. comb");
  assert.equal(applyMark("1. wash\n2. comb", 0, 15, "numbers").value, "wash\ncomb");
  assert.deepEqual(applyMark("", 0, 0, "bullets"), { value: "- ", start: 2, end: 2 });
  assert.equal(applyMark("wash\ncomb", 0, 5, "bullets").value, "- wash\ncomb", "a line the selection only reaches stays as it is");
});

test("the text box is handed to its buttons", () => {
  assert.match(read("studio/RichText.tsx"), /<textarea\s+ref=\{box\}/);
});

test("silence is told from a quiet voice, and nothing is said when it could not be measured (V4)", () => {
  const tone = (level: number) => Float32Array.from({ length: 800 }, (_, i) => level * Math.sin(i / 3));
  assert.ok(loudness(tone(0.0005)) < HEARD_LEVEL);
  assert.ok(loudness(tone(0.02)) > HEARD_LEVEL, "a whisper counts");
  assert.equal(isSilent({ checks: 240, heard: 2 }), true, "one press of a button is not a voice");
  assert.equal(isSilent({ checks: 240, heard: 30 }), false);
  assert.equal(isSilent({ checks: 0, heard: 0 }), false);
});

test("a public voice note and its words are in the page's description; a private one is in neither (V2)", () => {
  const post: any = { id: "3f1c2b9e-8d4a-4c7b-9e2f-1a2b3c4d5e6f", caption: "Fade", publishedAt: "2026-12-19T10:15:50Z", author: { id: "a", displayName: "Ama" }, media: [], article: "**Clean** lines_here and _soft_ edges",
    narrationVisibility: "public", narration: { url: "/api/media/n/content", durationSeconds: 64.4, transcript: "I started at the neck." } };
  const facts = postFacts(post, "https://matlao.example") as any;
  assert.deepEqual(facts.audio, { "@type": "AudioObject", contentUrl: "https://matlao.example/api/media/n/content", duration: "PT64S", uploadDate: "2026-12-19T10:15:50Z", transcript: "I started at the neck." });
  assert.equal(facts.articleBody, "Clean lines_here and soft edges");
  const waiting = postFacts({ ...post, narration: { ...post.narration, transcript: undefined, transcriptPending: true } }, "https://matlao.example") as any;
  assert.ok(waiting.audio && !("transcript" in waiting.audio));
  const hidden = JSON.stringify(postFacts({ ...post, narrationVisibility: "private" }, "https://matlao.example"));
  assert.ok(!hidden.includes("AudioObject") && !hidden.includes("neck"));
});

test("Contact says what is still missing, one thing at a time (issue 18)", () => {
  const full = { topic: "account", message: "It does not open.", email: "", signedIn: true };
  assert.equal(contactNeeds(full), null);
  assert.equal(contactNeeds({ ...full, topic: "" })?.field, "topic");
  assert.equal(contactNeeds({ ...full, message: " Help " })?.text, "Write at least 10 characters. 6 more to go.");
  assert.equal(contactNeeds({ ...full, signedIn: false })?.field, "email");
});

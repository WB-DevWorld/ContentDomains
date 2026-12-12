import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { qrMatrix, qrPath } from "../src/features/connected/qr.ts";

// Reference matrices from the Python "qrcode" 8.x encoder (byte mode, level M, forced mask).
// On 12 December 2026 all 8 masks matched for texts of 1 to 213 bytes (versions 1 to 10).
const rows = (text: string, mask: number) => qrMatrix(text, mask)!.map(row => row.map(dark => (dark ? "1" : "0")).join(""));
const digest = (text: string, mask: number) => createHash("sha256").update(rows(text, mask).join("\n")).digest("hex");

test("the QR encoder matches a reference encoder", () => {
  assert.deepEqual(rows("https://matlao.com/", 2), ["1111111000001100101111111", "1000001001111011101000001", "1011101011101010101011101", "1011101011101100001011101", "1011101010100100101011101", "1000001011000111101000001", "1111111010101010101111111", "0000000011111010000000000", "1011111001011001001111100", "0101000101111100100100010", "0100101001011111001101011", "0000000000111100111110001", "1111111100011010011010111", "1110010110000000010101010", "1010001001011001111111011", "1001110100110010101110001", "1000101011110000111110100", "0000000010101111100011000", "1111111001100110101010111", "1000001011001100100011010", "1011101011101011111110101", "1011101011000000011011111", "1011101010111001000001101", "1000001000110011110111001", "1111111011010000001111111"]);
  // Version 10 (with version information) and version 6.
  assert.equal(digest("y".repeat(213), 5), "3465dca996b8a21e7bbedb4797eca93bf3dd2f3fc41d4b5c1c0ee30230ac5a91");
  assert.equal(digest("https://staging.matlao.com/post/?id=4f1c2d3e-aaaa-bbbb-cccc-1234567890ab&from=qr-code-desktop", 7), "6485a5731a72c369de63e8c949f46d2316203bea1ffa6b1442f26cf2e171b7d0");
});

test("the code picks a mask, refuses text that is too long, and draws a quiet zone", () => {
  const matrix = qrMatrix("https://staging.matlao.com/")!;
  assert.equal(matrix.length, 29);
  assert.equal(qrMatrix("z".repeat(214)), null);
  const path = qrPath(matrix);
  assert.equal(path.size, 37);
  assert.match(path.d, /^M4 4h1v1h-1z/);
});

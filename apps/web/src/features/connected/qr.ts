// A small QR code encoder for the "Get Matlao on your phone" code (M-060).
// Byte mode, error correction level M, versions 1 to 10 (up to 213 bytes), with the
// standard mask choice. Written here to avoid a new dependency; checked against a
// reference encoder in tests/app-install-qr.test.ts.

// [error correction codewords per block, blocks in group 1, data codewords each, blocks in group 2, data codewords each]
const BLOCKS_M: [number, number, number, number, number][] = [
  [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44],
];
const ALIGNMENT: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]);

function generator(degree: number) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) { next[j] ^= poly[j]; next[j + 1] ^= mul(poly[j], EXP[i]); }
    poly = next;
  }
  return poly;
}

function remainder(data: number[], degree: number) {
  const gen = generator(degree);
  const out = [...data, ...new Array(degree).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const factor = out[i];
    if (factor !== 0) for (let j = 0; j < gen.length; j++) out[i + j] ^= mul(gen[j], factor);
  }
  return out.slice(data.length);
}

function bch(value: number, poly: number, bits: number) {
  let v = value << bits;
  const top = Math.floor(Math.log2(poly));
  for (let i = Math.floor(Math.log2(v)); i >= top; i--) if (v & (1 << i)) v ^= poly << (i - top);
  return (value << bits) | v;
}

function codewords(bytes: Uint8Array, version: number) {
  const [ec, b1, d1, b2, d2] = BLOCKS_M[version - 1];
  const capacity = b1 * d1 + b2 * d2;
  const bits: number[] = [];
  const push = (value: number, length: number) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0; data.length < capacity; pad++) data.push(pad % 2 ? 0x11 : 0xec);
  const blocks: number[][] = [];
  let at = 0;
  for (let i = 0; i < b1 + b2; i++) { const size = i < b1 ? d1 : d2; blocks.push(data.slice(at, at + size)); at += size; }
  const ecBlocks = blocks.map(block => remainder(block, ec));
  const out: number[] = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const block of blocks) if (i < block.length) out.push(block[i]);
  for (let i = 0; i < ec; i++) for (const block of ecBlocks) out.push(block[i]);
  return out;
}

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  r => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

function build(version: number, data: number[], mask: number) {
  const size = version * 4 + 17;
  const grid: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r: number, c: number, dark: boolean) => { grid[r][c] = dark; fixed[r][c] = true; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const rr = r0 + r, cc = c0 + c;
      if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(rr, cc, ring !== 2 && ring !== 4);
    }
  }
  const centres = ALIGNMENT[version - 1];
  for (const r of centres) for (const c of centres) {
    if (fixed[r][c]) continue;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) set(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  set(size - 8, 8, true);
  const format = bch((0b00 << 3) | mask, 0x537, 10) ^ 0x5412;
  const bit = (i: number) => ((format >> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
  set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
  for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
  for (let i = 0; i < 8; i++) set(8, size - 1 - i, bit(i));
  for (let i = 8; i < 15; i++) set(size - 15 + i, 8, bit(i));
  if (version >= 7) {
    const info = bch(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = ((info >> i) & 1) === 1;
      const a = Math.floor(i / 3), b = (i % 3) + size - 11;
      set(a, b, bit); set(b, a, bit);
    }
  }
  let index = 0;
  const total = data.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < size; v++) {
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        const upward = ((right + 1) & 2) === 0;
        const r = upward ? size - 1 - v : v;
        if (fixed[r][c]) continue;
        let dark = false;
        if (index < total) { dark = ((data[index >>> 3] >>> (7 - (index & 7))) & 1) === 1; index++; }
        grid[r][c] = dark !== MASKS[mask](r, c);
      }
    }
  }
  return grid;
}

function penalty(grid: boolean[][]) {
  const size = grid.length;
  let score = 0;
  for (let pass = 0; pass < 2; pass++) {
    for (let a = 0; a < size; a++) {
      let run = 1;
      const line: boolean[] = [];
      for (let b = 0; b < size; b++) line.push(pass === 0 ? grid[a][b] : grid[b][a]);
      for (let b = 1; b <= size; b++) {
        if (b < size && line[b] === line[b - 1]) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      for (let b = 0; b + 10 < size + 1; b++) {
        const slice = line.slice(b, b + 11).map(x => (x ? 1 : 0)).join("");
        if (slice === "10111010000" || slice === "00001011101") score += 40;
      }
    }
  }
  for (let r = 0; r < size - 1; r++) for (let c = 0; c < size - 1; c++) {
    const v = grid[r][c];
    if (grid[r][c + 1] === v && grid[r + 1][c] === v && grid[r + 1][c + 1] === v) score += 3;
  }
  const dark = grid.flat().filter(Boolean).length;
  score += Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  return score;
}

/** Returns the QR matrix (true = dark) for the text, or null when it is longer than 213 bytes. */
export function qrMatrix(text: string, forcedMask?: number): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const version = BLOCKS_M.findIndex(([, b1, d1, b2, d2], i) => {
    const capacityBits = (b1 * d1 + b2 * d2) * 8;
    return 4 + (i + 1 < 10 ? 8 : 16) + bytes.length * 8 <= capacityBits;
  }) + 1;
  if (version === 0) return null;
  const data = codewords(bytes, version);
  if (forcedMask !== undefined) return build(version, data, forcedMask);
  let best: boolean[][] | null = null;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const grid = build(version, data, mask);
    const score = penalty(grid);
    if (score < bestScore) { best = grid; bestScore = score; }
  }
  return best;
}

/** An SVG path for the dark modules, with a 4-module quiet zone. */
export function qrPath(matrix: boolean[][]) {
  const parts: string[] = [];
  matrix.forEach((row, r) => row.forEach((dark, c) => { if (dark) parts.push(`M${c + 4} ${r + 4}h1v1h-1z`); }));
  return { d: parts.join(""), size: matrix.length + 8 };
}

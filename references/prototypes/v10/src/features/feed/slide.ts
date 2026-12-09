/** Ignore vertical scrolls, taps and ambiguous diagonal gestures. */
export function slideGesture(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export function slideIndex(current: number, step: number, total: number) {
  if (total < 2) return 0;
  return (((current + step) % total) + total) % total;
}

/** Public links count from one. Ignore invalid or repeated values. */
export function angleIndex(query: string, total: number) {
  const params = new URLSearchParams(query);
  // Keep existing v9 links usable. Never guess between two conflicting photos.
  const values = [...params.getAll("photo"), ...params.getAll("angle")];
  if (values.length !== 1 || !/^[1-9]\d*$/.test(values[0])) return 0;
  const n = Number(values[0]);
  return Number.isSafeInteger(n) && n <= total ? n - 1 : 0;
}

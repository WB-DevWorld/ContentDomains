/** Ignore vertical scrolls, taps and ambiguous diagonal gestures. */
export function slideGesture(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) <= 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}

export function slideIndex(current: number, step: number, total: number) {
  if (total < 2) return 0;
  return (((current + step) % total) + total) % total;
}

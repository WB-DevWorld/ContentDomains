// Decision history is append-only (see check-memory.mjs). The one exception is a redaction
// for public-repository safety (M-141): a recorded line may change only if its new text
// carries the marker below. A line is redacted at most once: a recorded line that already
// carries the marker stays identical. A redaction shortens or replaces, it does not add
// claims: the new line without the marker is no longer than the recorded line. Every other
// recorded line stays identical, no recorded line is added or removed, and new text may
// still follow the recorded history.
export const REDACTION_MARKER = '[redacted M-141]';

export function keepsHistory(prior, current) {
  if (current.startsWith(prior)) return true;
  const before = prior.split('\n');
  const after = current.split('\n');
  const closed = prior.endsWith('\n');
  if (closed) before.pop();
  if (after.length < before.length) return false;
  for (let i = 0; i < before.length; i++) {
    const last = !closed && i === before.length - 1;
    const same = last ? after[i].startsWith(before[i]) : after[i] === before[i];
    if (same) continue;
    if (!after[i].includes(REDACTION_MARKER)) return false;
    if (before[i].includes(REDACTION_MARKER)) return false;
    if (withoutMarker(after[i]).length > before[i].length) return false;
  }
  // What follows the recorded lines is new text, appended as usual.
  return true;
}

function withoutMarker(line) {
  return line.replaceAll(` ${REDACTION_MARKER}`, '').replaceAll(REDACTION_MARKER, '');
}

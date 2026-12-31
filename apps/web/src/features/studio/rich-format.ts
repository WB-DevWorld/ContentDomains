/** The four writing buttons, as plain functions on the text box's value and selection. */
export type Mark = "bold" | "italic" | "bullets" | "numbers";
export type Edit = { value: string; start: number; end: number };

const WRAP = { bold: "**", italic: "_" } as const;
const LIST = /^(?:[-*]|\d+\.) /;

/**
 * Bold and Italic wrap the chosen words, or take the marks off again. Marks never cross a line,
 * because the published text reads each line by itself. With nothing chosen, both marks appear
 * and typing continues between them. Bullets and Numbers work on every line the selection touches.
 */
export function applyMark(value: string, from: number, to: number, mark: Mark): Edit {
  return mark === "bold" || mark === "italic" ? wrap(value, from, to, WRAP[mark]) : list(value, from, to, mark);
}

function wrap(value: string, from: number, to: number, mark: string): Edit {
  if (from === to) return { value: value.slice(0, from) + mark + mark + value.slice(from), start: from + mark.length, end: from + mark.length };
  const chosen = value.slice(from, to), size = mark.length;
  if (value.slice(0, from).endsWith(mark) && value.slice(to).startsWith(mark))
    return { value: value.slice(0, from - size) + chosen + value.slice(to + size), start: from - size, end: to - size };
  const lines = chosen.split("\n");
  const marked = (text: string) => text.length > 2 * size && text.startsWith(mark) && text.endsWith(mark);
  const written = lines.filter(line => line.trim());
  const remove = written.length > 0 && written.every(line => marked(line.trim()));
  // Spaces at the edge of a selection (a double click takes one along) stay outside the marks.
  const next = lines.map(line => {
    const text = line.trim();
    if (!text) return line;
    return line.replace(text, () => remove ? text.slice(size, -size) : marked(text) ? text : mark + text + mark);
  }).join("\n");
  return { value: value.slice(0, from) + next + value.slice(to), start: from, end: from + next.length };
}

function list(value: string, from: number, to: number, mark: "bullets" | "numbers"): Edit {
  const start = value.lastIndexOf("\n", from - 1) + 1;
  // A selection that ends at the start of a line does not touch that line.
  const last = to > from && value[to - 1] === "\n" ? to - 1 : to;
  const stop = value.indexOf("\n", last), end = stop < 0 ? value.length : stop;
  const lines = value.slice(start, end).split("\n");
  const own = mark === "bullets" ? /^[-*] / : /^\d+\. /;
  const written = lines.filter(line => line.trim());
  const remove = written.length > 0 && written.every(line => own.test(line));
  let number = 0;
  const next = lines.map(line => {
    if (!line.trim() && lines.length > 1) return line;
    const text = line.replace(LIST, "");
    return remove ? text : (mark === "bullets" ? "- " : ++number + ". ") + text;
  }).join("\n");
  const caret = start + next.length;
  return { value: value.slice(0, start) + next + value.slice(end), start: from === to ? caret : start, end: caret };
}

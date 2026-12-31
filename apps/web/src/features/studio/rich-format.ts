/** The four writing buttons, as plain functions on the text box's value and selection. */
export type Mark = "bold" | "italic" | "bullets" | "numbers";
export type Edit = { value: string; start: number; end: number };

const WRAP = { bold: "**", italic: "_" } as const;
const LIST = /^(?:[-*]|\d+\.) /;

/**
 * Bold and Italic mark the chosen words, or take the marks off when all of them have it. Marks never
 * cross a line and never cover the sign of a list, because the published text reads each line by itself.
 * With nothing chosen, both marks appear and typing continues between them; pressing again steps out
 * of them. Bullets and Numbers work on every line the selection touches.
 */
export function applyMark(value: string, from: number, to: number, mark: Mark): Edit {
  return mark === "bold" || mark === "italic" ? wrap(value, from, to, WRAP[mark]) : list(value, from, to, mark);
}

const lineStart = (value: string, at: number) => at ? value.lastIndexOf("\n", at - 1) + 1 : 0;

type Letter = { text: string; at: number; on: boolean };

/** The letters of a line without this mark, each with its place and whether the mark covers it. */
function letters(line: string, offset: number, mark: string): Letter[] {
  const found: Letter[] = [], pattern = mark === "**" ? /\*\*([^*\n]+)\*\*/g : /_([^_\n]+)_/g;
  let next = 0;
  const add = (from: number, to: number, on: boolean) => { for (let i = from; i < to; i++) found.push({ text: line[i], at: offset + i, on }); };
  for (const match of line.matchAll(pattern)) {
    add(next, match.index, false);
    add(match.index + mark.length, match.index + match[0].length - mark.length, true);
    next = match.index + match[0].length;
  }
  add(next, line.length, false);
  return found;
}

function wrap(value: string, from: number, to: number, mark: string): Edit {
  if (from === to) return atCaret(value, from, mark);
  const first = lineStart(value, from), stop = value.indexOf("\n", to), last = stop < 0 ? value.length : stop;
  let offset = first;
  const lines = value.slice(first, last).split("\n").map(line => {
    const sign = LIST.exec(line)?.[0] ?? "";
    const row = { sign, letters: letters(line.slice(sign.length), offset + sign.length, mark) };
    offset += line.length + 1;
    return row;
  });
  const chosen = lines.flatMap(line => line.letters).filter(letter => letter.at >= from && letter.at < to);
  const words = chosen.filter(letter => letter.text.trim());
  if (!words.length) return { value, start: from, end: to };
  const on = !words.every(letter => letter.on);
  for (const letter of chosen) letter.on = on;
  let written = "", start = -1, end = -1;
  lines.forEach((line, n) => {
    written += (n ? "\n" : "") + line.sign;
    for (let i = 0; i < line.letters.length;) {
      const covered = line.letters[i].on;
      let next = i;
      while (next < line.letters.length && line.letters[next].on === covered) next++;
      // Spaces at the edges stay outside the marks.
      let left = i, right = next;
      if (covered) {
        while (left < right && !line.letters[left].text.trim()) left++;
        while (right > left && !line.letters[right - 1].text.trim()) right--;
      }
      for (let k = i; k < next; k++) {
        const opens = covered && k === left && left < right, closes = covered && k === right - 1 && left < right;
        if (line.letters[k] === words[0]) start = first + written.length;
        if (opens) written += mark;
        written += line.letters[k].text;
        if (closes) written += mark;
        if (line.letters[k] === words[words.length - 1]) end = first + written.length;
      }
      i = next;
    }
  });
  return { value: value.slice(0, first) + written + value.slice(last), start, end };
}

function atCaret(value: string, at: number, mark: string): Edit {
  const size = mark.length, to = (place: number, text = value): Edit => ({ value: text, start: place, end: place });
  const before = value.slice(lineStart(value, at), at), after = value.slice(at).split("\n")[0];
  const inside = before.split(mark).length % 2 === 0;
  if (inside && after.startsWith(mark)) {
    if (before.endsWith(mark)) return to(at - size, value.slice(0, at - size) + value.slice(at + size));
    return to(at + size);
  }
  if (inside && after.includes(mark)) return to(at); // In the middle of marked words: choose them to take the marks off.
  if (!inside && before.endsWith(mark) && before.length > size) return to(at - size);
  return to(at + size, value.slice(0, at) + mark + mark + value.slice(at));
}

function list(value: string, from: number, to: number, mark: "bullets" | "numbers"): Edit {
  const start = lineStart(value, from);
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

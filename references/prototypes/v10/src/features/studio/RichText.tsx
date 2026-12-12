"use client";
import { useId, useRef, useState } from "react";
import "./writing.css";

// Content is stored as a small plain-text markup format. Rendering only constructs
// text and these named React elements, so links, HTML and embedded media stay inert.
function inline(value: string) {
  return value
    .split(/(\*\*[^*\n]+\*\*|_[^_\n]+_)/g)
    .map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? (
        <strong key={i}>{part.slice(2, -2)}</strong>
      ) : part.startsWith("_") && part.endsWith("_") ? (
        <em key={i}>{part.slice(1, -1)}</em>
      ) : (
        part
      ),
    );
}
export function RichView({ value }: { value: string }) {
  const lines = value.replace(/\r/g, "").split("\n");
  const blocks = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i++];
    if (!line.trim()) continue;
    const list = /^(?:[-*]|\d+\.) /.exec(line);
    if (!list) {
      blocks.push(<p key={i}>{inline(line)}</p>);
      continue;
    }
    const ordered = /^\d/.test(list[0]);
    const pattern = ordered ? /^\d+\. / : /^[-*] /;
    const items = [line.replace(pattern, "")];
    while (i < lines.length && pattern.test(lines[i]))
      items.push(lines[i++].replace(pattern, ""));
    const rows = items.map((item, n) => <li key={n}>{inline(item)}</li>);
    blocks.push(ordered ? <ol key={i}>{rows}</ol> : <ul key={i}>{rows}</ul>);
  }
  return <div className="mt-rich-view">{blocks}</div>;
}

export default function RichText({
  label,
  value,
  onChange,
  maxLength = 16000,
}: {
  label: string;
  value: string;
  onChange(value: string): void;
  maxLength?: number;
}) {
  const id = useId();
  const box = useRef<HTMLTextAreaElement>(null);
  const past = useRef<string[]>([]);
  const future = useRef<string[]>([]);
  const [preview, setPreview] = useState(false);
  function update(next: string) {
    if (next === value || next.length > maxLength) return;
    past.current = [...past.current.slice(-79), value];
    future.current = [];
    onChange(next);
  }
  function format(mark: "bold" | "italic" | "bullets" | "numbers") {
    const el = box.current;
    if (!el) return;
    const a = el.selectionStart,
      b = el.selectionEnd;
    const selected = value.slice(a, b) || "text";
    const formatted =
      mark === "bold"
        ? "**" + selected + "**"
        : mark === "italic"
          ? "_" + selected + "_"
          : selected
              .split("\n")
              .map(
                (line, index) =>
                  (mark === "bullets" ? "- " : index + 1 + ". ") + line,
              )
              .join("\n");
    update(value.slice(0, a) + formatted + value.slice(b));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a, a + formatted.length);
    });
  }
  function restore(back: boolean) {
    const stack = back ? past : future,
      other = back ? future : past;
    const previous = stack.current.pop();
    if (previous === undefined) return;
    other.current.push(value);
    onChange(previous);
  }
  return (
    <div className="mt-rich-editor">
      <label htmlFor={id}>{label}</label>
      <div
        role="group"
        aria-label={label + " formatting"}
        className="mt-rich-actions"
      >
        {(["bold", "italic", "bullets", "numbers"] as const).map((mark) => (
          <button
            key={mark}
            type="button"
            disabled={preview}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => format(mark)}
          >
            {mark}
          </button>
        ))}
        <button
          type="button"
          disabled={preview || !past.current.length}
          onClick={() => restore(true)}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={preview || !future.current.length}
          onClick={() => restore(false)}
        >
          Redo
        </button>
        <button
          type="button"
          aria-pressed={preview}
          onClick={() => setPreview(!preview)}
        >
          {preview ? "Write" : "Preview"}
        </button>
      </div>
      {preview ? (
        <RichView value={value} />
      ) : (
        <textarea
          id={id}
          rows={5}
          value={value}
          maxLength={maxLength}
          onChange={(e) => update(e.target.value)}
        />
      )}
    </div>
  );
}

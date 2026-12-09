"use client";
export default function TopicRail({
  selected,
  onStyle,
  onTag,
}: {
  selected: string;
  onStyle: (style: string) => void;
  onTag: (tag: string) => void;
}) {
  return (
    <nav className="sf-topic-rail" aria-label="Quick topic filters">
      <div id="quick-chips">
        {["All styles", "Braids", "Cuts", "Natural", "Twists"].map((s) => (
          <button
            key={s}
            aria-pressed={selected === s}
            onClick={() => onStyle(s)}
          >
            {s}
          </button>
        ))}
        {["updo", "curls", "knotless"].map((t) => (
          <button key={t} onClick={() => onTag(t)}>
            #{t}
          </button>
        ))}
      </div>
    </nav>
  );
}

"use client";
import Link from "next/link";
import { useState } from "react";
import { officialIn, externalIn } from "@/features/shop/catalog";
import { useMarket } from "@/features/shop/useMarket";
import Icon from "@/components/Icon";

export default function TopicRail({
  selected,
  onStyle,
  onTag,
}: {
  selected: string;
  onStyle: (style: string) => void;
  onTag: (tag: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const market = useMarket();
  return (
    <nav className="sf-topic-rail" aria-label="Quick topic and shop filters">
      <button
        type="button"
        className="sf-rail-toggle"
        aria-expanded={open}
        aria-controls="quick-chips"
        onClick={() => setOpen(!open)}
        aria-label={open ? "Hide topic shortcuts" : "Show topic shortcuts"}
      >
        <Icon name={open ? "x" : "filter"} size={15} />
      </button>
      {open && (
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
          {["updo", "barbering", "parting"].map((t) => (
            <button key={t} onClick={() => onTag(t)}>
              #{t}
            </button>
          ))}
          {officialIn(market) &&
            ["Styling tools", "Accessories"].map((c) => (
              <Link href={"/shop/?category=" + encodeURIComponent(c)} key={c}>
                {c}
              </Link>
            ))}
          {externalIn(market) && (
            <Link href="/shop/?category=FLAIROC">FLAIROC wigs ↗</Link>
          )}
        </div>
      )}
    </nav>
  );
}

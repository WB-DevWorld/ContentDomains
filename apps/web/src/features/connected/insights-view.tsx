"use client";
import "./insights.css";

// Shared pieces of the Insights pages (M-125): period buttons, number tiles and one
// bar chart of a daily count. One series, so no legend; each bar has a tooltip with its
// day and value, and the tiles above carry the totals as text.

export type Pair = { now: number; before: number };
export const PERIOD_DAYS = [7, 28, 90] as const;
const fmt = (value: number) => value.toLocaleString("en-GH");

export function change(pair: Pair): string {
  if (pair.before === 0) return pair.now === 0 ? "No change" : "New this period";
  const percent = Math.round(((pair.now - pair.before) / pair.before) * 100);
  return percent === 0 ? "Same as before" : `${percent > 0 ? "+" : "−"}${Math.abs(percent)}% on the period before`;
}

export function Periods({ days, onChange }: { days: number; onChange: (days: number) => void }) {
  return <div className="in-periods" role="group" aria-label="Period">
    {PERIOD_DAYS.map(d => <button key={d} type="button" className="ct-button ct-button-soft" aria-pressed={days === d} onClick={() => onChange(d)}>Last {d} days</button>)}
  </div>;
}

export function Tiles({ items }: { items: { label: string; pair?: Pair; value?: number }[] }) {
  return <ul className="in-tiles">{items.map(item => <li className="in-tile" key={item.label}>
    <span>{item.label}</span>
    <strong>{fmt(item.pair ? item.pair.now : item.value ?? 0)}</strong>
    {item.pair && <small>{change(item.pair)}</small>}
  </li>)}</ul>;
}

/** Daily counts as thin bars anchored to the baseline, rounded at the data end. */
export function DailyBars({ title, rows, unit }: { title: string; rows: { day: string; value: number }[]; unit: string }) {
  const width = 640, height = 140, left = 4, right = 4, base = 118;
  const max = Math.max(1, ...rows.map(r => r.value));
  const step = (width - left - right) / Math.max(1, rows.length);
  const bar = Math.max(2, Math.min(14, step - 2));
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const label = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString("en-GH", { day: "numeric", month: "short", timeZone: "UTC" });
  return <figure className="in-chart">
    <figcaption className="ap-section"><h2>{title}</h2></figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}: ${fmt(total)} ${unit} over ${rows.length} days, at most ${fmt(max)} on one day.`}>
      <line className="in-axis" x1={left} x2={width - right} y1={base} y2={base} />
      {rows.map((r, i) => {
        const h = r.value === 0 ? 0 : Math.max(2, (r.value / max) * (base - 14));
        const x = left + i * step + (step - bar) / 2;
        const radius = Math.min(4, bar / 2, h);
        return <g key={r.day}>
          <rect className="in-bar-hit" x={left + i * step} y={0} width={step} height={base}><title>{`${label(r.day)}: ${fmt(r.value)} ${unit}`}</title></rect>
          {h > 0 && <path className="in-bar" d={`M${x} ${base}V${base - h + radius}Q${x} ${base - h} ${x + radius} ${base - h}H${x + bar - radius}Q${x + bar} ${base - h} ${x + bar} ${base - h + radius}V${base}Z`}><title>{`${label(r.day)}: ${fmt(r.value)} ${unit}`}</title></path>}
        </g>;
      })}
      {rows.length > 0 && <>
        <text x={left} y={height - 4}>{label(rows[0].day)}</text>
        <text x={width - right} y={height - 4} textAnchor="end">{label(rows[rows.length - 1].day)}</text>
        <text x={width - right} y={10} textAnchor="end">{`Most in a day: ${fmt(max)}`}</text>
      </>}
    </svg>
  </figure>;
}

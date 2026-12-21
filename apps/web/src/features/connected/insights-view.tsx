"use client";
import "./insights.css";

// Shared pieces of the Insights pages (M-125): period buttons, number tiles and one
// bar chart of a daily count. One series, so no legend; each bar has a tooltip with its
// day and value, and the tiles above carry the totals as text.

export type Pair = { now: number; before: number };
export const PERIOD_DAYS = [7, 28, 90, 365, 1918] as const;
/** A tile's number: with the period before when the plan shows change, otherwise the number alone. */
export type Measure = Pair | number;
export function periodLabel(days: number): string {
  if (days === 365) return "Last year";
  if (days === 1918) return "All (5 years 3 months)";
  return `Last ${days} days`;
}
const fmt = (value: number) => value.toLocaleString("en-GH");

export function change(pair: Pair): string {
  if (pair.before === 0) return pair.now === 0 ? "No change" : "New this period";
  const percent = Math.round(((pair.now - pair.before) / pair.before) * 100);
  return percent === 0 ? "Same as before" : `${percent > 0 ? "+" : "−"}${Math.abs(percent)}% on the period before`;
}

export function Periods({ days, options = PERIOD_DAYS, onChange }: { days: number; options?: readonly number[]; onChange: (days: number) => void }) {
  if (options.length < 2) return null;
  return <div className="in-periods" role="group" aria-label="Period">
    {options.map(d => <button key={d} type="button" className="ct-button ct-button-soft" aria-pressed={days === d} onClick={() => onChange(d)}>{periodLabel(d)}</button>)}
  </div>;
}

/** Tiles for the measures a plan includes; a measure the plan leaves out is not shown. */
export function Tiles({ items }: { items: { label: string; pair?: Measure; value?: number }[] }) {
  const shown = items.filter(item => item.pair !== undefined || item.value !== undefined);
  return <ul className="in-tiles">{shown.map(item => {
    const pair = typeof item.pair === "object" ? item.pair : undefined;
    const value = pair ? pair.now : typeof item.pair === "number" ? item.pair : item.value ?? 0;
    return <li className="in-tile" key={item.label}>
      <span>{item.label}</span>
      <strong>{fmt(value)}</strong>
      {pair && <small>{change(pair)}</small>}
    </li>;
  })}</ul>;
}

/** Daily counts as thin bars anchored to the baseline, rounded at the data end. */
export function DailyBars({ title, rows, unit, bucket = "day" }: { title: string; rows: { day: string; value: number }[]; unit: string; bucket?: "day" | "month" }) {
  const width = 640, height = 140, left = 4, right = 4, base = 118;
  const max = Math.max(1, ...rows.map(r => r.value));
  const step = (width - left - right) / Math.max(1, rows.length);
  const bar = Math.max(2, Math.min(14, step - 2));
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const label = (day: string) => new Date(day + "T00:00:00Z").toLocaleDateString("en-GH", bucket === "month" ? { month: "short", year: "numeric", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
  const per = bucket === "month" ? "month" : "day";
  return <figure className="in-chart">
    <figcaption className="ap-section"><h2>{title}</h2></figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${title}: ${fmt(total)} ${unit} over ${rows.length} ${per}s, at most ${fmt(max)} in one ${per}.`}>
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
        <text x={width - right} y={10} textAnchor="end">{`Most in a ${per}: ${fmt(max)}`}</text>
      </>}
    </svg>
  </figure>;
}

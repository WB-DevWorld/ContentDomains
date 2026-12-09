import type { CSSProperties } from "react";
const paths = {
  expand:
    "M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4M4 15v4a1 1 0 0 0 1 1h4m6 0h4a1 1 0 0 0 1-1v-4",
  layers: "m12 3 10 5-10 5L2 8l10-5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  shuffle:
    "M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2.5 0 4-1.6 5.2-3.4M14 8.5Q15.5 6 18 6h3m-3-3 3 3-3 3",
  lens: "M12 2C7 2 3 6 3 11c0 4.8 4.2 8.5 9 11 4.8-2.5 9-6.2 9-11 0-5-4-9-9-9Zm0 5v8m-4-4h8",
  sparkle:
    "M10 3c.9 6 2 7 8 8-6 .9-7.1 2-8 8-1-6-2-7.1-8-8 6-1 7-2 8-8ZM19 2v5m-2.5-2.5h5M18 16v5m-2.5-2.5h5",
  next: "m9 5 7 7-7 7",
  bag: "M5 8h14l1 13H4L5 8Zm3 1V6a4 4 0 0 1 8 0v3",
  activity:
    "M19 10c0-4-2.5-7-7-7s-7 3-7 7c0 4-2 6-2 6h18s-2-2-2-6Zm-9 9a2 2 0 0 0 4 0",
  discover:
    "m15.4 8.6-2.1 5.1-4.7 1.7 1.7-4.7 5.1-2.1ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z",
  collection: "M3 7h6l2 2h10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm2-3h6l2 2h6",
  makers:
    "M15 20v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2m10-12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0Zm3-3a3.5 3.5 0 0 1 0 7m1 3c1.5.4 2.6 1.7 2.6 3.5V20",
  saved: "M6 4.8C6 3.8 6.8 3 7.8 3h8.4c1 0 1.8.8 1.8 1.8V21l-6-4-6 4V4.8Z",
  studio: "M4 9h16v10H4V9Zm0 0L3 5l15-3 1 4-15 3Zm4 6 1 0m3 0h4",
  pin: "M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  plus: "M12 5v14M5 12h14",
  search: "M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-1.4 4.6L21 21",
  filter:
    "M3 7h7m5 0h6M3 17h11m5 0h2M15 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm4 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
  down: "m7 10 5 5 5-5",
  x: "m6 6 12 12m0-12L6 18",
  book: "M3 4c4-1 6 0 9 2 3-2 5-3 9-2v14c-3-1-6 0-9 2-3-2-6-3-9-2V4Zm9 2v14",
  menu: "M3 6h18M3 12h18M3 18h18",
  user: "M15.6 7.5a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 0 1 7.2 0ZM4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2",
  info: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9-1v5m0-9v.1",
  leaf: "M4 20c0-9 4-15 15-16 1 10-5 16-13 14m0 0 9-10",
  check: "m4 12 5 5 11-11",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
};
export type IconName = keyof typeof paths;
export default function Icon({
  name,
  size = 20,
  fill = false,
  style,
}: {
  name: IconName;
  size?: number;
  fill?: boolean;
  style?: CSSProperties;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function BrandMark() {
  return (
    <svg
      className="brand-mark"
      viewBox="0 0 44 44"
      width="38"
      height="38"
      fill="none"
      aria-hidden="true"
    >
      <rect x="0" y="0" width="44" height="44" rx="14" fill="#5d2748" />
      <g stroke="#ffe4c6" strokeWidth="2.2" strokeLinecap="round">
        <path d="M7 28c5-1 3-16 10-16s2 20 9 20 4-18 12-19" />
        <path d="M7 32c8-1 6-15 10-15s1 19 10 19" />
        <path d="M18 8c10-2 5 18 10 18 3 0 4-13 9-16" />
      </g>
    </svg>
  );
}

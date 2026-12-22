"use client";
import { lengthInches, lengthPlace } from "./shop-journey";

// The figure is seen from behind. Its crown is at y=16 and one inch of straight hair is 6.4 units.
const CROWN = 16, INCH = 6.4;

/** Where each length on sale usually ends (M-144). Only for options given in inches. */
export default function LengthGuide({ options, chosen }: { options: string[]; chosen?: string }) {
  const lengths = options.map(option => ({ option, inches: lengthInches(option) })).filter((item): item is { option: string; inches: number } => item.inches !== null).sort((a, b) => a.inches - b.inches);
  if (lengths.length < 2) return null;
  const pick = lengths.find(item => item.option === chosen);
  return <details className="shp-length">
    <summary>Which length is right for me?</summary>
    <div>
      <svg viewBox="0 0 200 230" role="img" aria-label={"A figure from behind with lines where " + lengths.map(item => item.option).join(", ") + " hair ends"}>
        <path className="shp-body" d="M100 16c-19 0-29 15-29 34 0 17 8 30 17 36v11c-8 8-36 9-46 21-8 10-10 60-11 112h138c-1-52-3-102-11-112-10-12-38-13-46-21V86c9-6 17-19 17-36 0-19-10-34-29-34Z" />
        {pick && <path className="shp-hair" d={`M100 ${CROWN}c-24 0-34 18-34 40V${Math.max(58, CROWN + pick.inches * INCH)}h68V56c0-22-10-40-34-40Z`} />}
        {lengths.map((item, at) => { const y = CROWN + item.inches * INCH; return y > 228 ? null : <g key={item.option} className={item === pick ? "is-chosen" : undefined}>
          <line x1="40" x2="160" y1={y} y2={y} /><text x={at % 2 ? 36 : 164} y={y + 4} textAnchor={at % 2 ? "end" : "start"}>{item.inches}″</text></g>; })}
      </svg>
      <ul>{lengths.map(item => <li key={item.option} data-chosen={item === pick || undefined}><strong>{item.option}</strong> ends {lengthPlace(item.inches)}</li>)}</ul>
      <p className="ms-fine">A guide for straight hair measured from the crown. Your height changes where it falls, and curls and coils sit several inches shorter.</p>
    </div>
  </details>;
}

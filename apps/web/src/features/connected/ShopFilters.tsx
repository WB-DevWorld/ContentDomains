"use client";
import { useEarlyText } from "./early-text";
import { useId, useState } from "react";
import Icon from "@/components/Icon";
import { SHOP_SORTS, type ShopFilters } from "./shop-helpers";
import { PRICE_BANDS, facetsOf, optionKey, optionLabel, toggle, type RefinableProduct, type Refine } from "./shop-refine";

type Props = {
  filters: ShopFilters; refine: Refine; typed: string; categories: string[]; pool: RefinableProduct[]; count: number; busy: boolean; error: string;
  /** Fewer than a handful of products needs no filters (EA-035): only categories and search stay. */
  simple: boolean; partner: boolean;
  /** M-157: the price bands are in cedis, so they are left out while the shelf shows dollars. */
  priceBands: boolean;
  onType(value: string): void; onSearch(): void; change(next: Partial<ShopFilters>): void; onRefine(next: Refine): void; onClear(): void;
};

/** Search, categories, sorting and filters for the shelf, the same at every size (M-144). */
export default function ShopFilterBar({ filters, refine, typed, categories, pool, count, busy, error, simple, partner, priceBands, onType, onSearch, change, onRefine, onClear }: Props) {
  const [open, setOpen] = useState(false);
  const searchBox = useEarlyText(onType);
  const panel = useId();
  const facets = facetsOf(pool, filters.inStock);
  const chips: { label: string; remove(): void }[] = [
    ...(filters.q ? [{ label: "“" + filters.q + "”", remove: () => { onType(""); change({ q: "" }); } }] : []),
    ...(filters.category !== "All" ? [{ label: filters.category, remove: () => change({ category: "All" }) }] : []),
    ...(!filters.inStock ? [{ label: "Out of stock shown", remove: () => change({ inStock: true }) }] : []),
    ...(filters.source !== "all" ? [{ label: filters.source === "matlao" ? "Matlao only" : "FLAIROC only", remove: () => change({ source: "all" }) }] : []),
    ...refine.prices.map(id => ({ label: PRICE_BANDS.find(band => band.id === id)!.label, remove: () => onRefine({ ...refine, prices: toggle(refine.prices, id) }) })),
    ...refine.options.map(value => ({ label: optionLabel(value), remove: () => onRefine({ ...refine, options: toggle(refine.options, value) }) })),
  ];
  const inPanel = refine.prices.length + refine.options.length + Number(!filters.inStock) + Number(filters.source !== "all");
  return <div className="shp-find">
    <form className="shp-search" role="search" aria-label="Search the shop" onSubmit={event => { event.preventDefault(); onSearch(); }}>
      <Icon name="search" size={19} />
      <input ref={searchBox} type="search" aria-label="Search the shop" value={typed} maxLength={80} placeholder="Search the shop: comb, satin, wig…" onChange={event => onType(event.target.value)} />
    </form>
    {categories.length > 1 && <div className="shp-chips" role="group" aria-label="Shop categories">
      {["All", ...categories].map(name => <button type="button" key={name} aria-pressed={filters.category === name} onClick={() => change({ category: name })}>{name}</button>)}
    </div>}
    <div className="shp-tools">
      <span role="status">{busy ? "Updating…" : count === 1 ? "1 product" : count + " products"}</span>
      {!simple && <>
        <button type="button" className="shp-filter-button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(value => !value)}><Icon name="filter" size={18} />Filters{inPanel > 0 && <b>{inPanel}</b>}</button>
        <label className="shp-sort"><span>Sort</span><select value={filters.sort} onChange={event => change({ sort: event.target.value as ShopFilters["sort"] })}>{SHOP_SORTS.map(sort => <option key={sort.value} value={sort.value}>{sort.label}</option>)}</select></label>
      </>}
    </div>
    {error && <p className="ms-fine" role="alert">{error}</p>}
    <div id={panel} className="shp-panel" hidden={simple || !open}>
      {priceBands && facets.bands.length > 0 && <fieldset><legend>Price</legend><div>{facets.bands.map(band => <label key={band.id}><input type="checkbox" checked={refine.prices.includes(band.id)} onChange={() => onRefine({ ...refine, prices: toggle(refine.prices, band.id) })} /><span>{band.label}</span></label>)}</div></fieldset>}
      {facets.options.map(facet => <fieldset key={facet.name}><legend>{facet.name}</legend><div>{facet.options.map(option => { const value = optionKey(facet.name, option); return <label key={value}><input type="checkbox" checked={refine.options.includes(value)} onChange={() => onRefine({ ...refine, options: toggle(refine.options, value) })} /><span>{option}</span></label>; })}</div></fieldset>)}
      {partner && <fieldset><legend>Sold by</legend><div>{([["all", "Everyone"], ["matlao", "Matlao shop"], ["flairoc", "FLAIROC"]] as const).map(([value, label]) => <label key={value}><input type="radio" name="shp-source" checked={filters.source === value} onChange={() => change({ source: value })} /><span>{label}</span></label>)}</div></fieldset>}
      <fieldset><legend>Availability</legend><div><label><input type="checkbox" checked={!filters.inStock} onChange={event => change({ inStock: !event.target.checked })} /><span>Show out of stock too</span></label></div></fieldset>
      {refine.prices.length > 0 && pool.some(p => p.currency !== "GHS") && <p className="ms-fine">Price choices are in cedis, so products priced in another currency are left out.</p>}
      {(refine.prices.length > 0 || refine.options.length > 0 || filters.sort.startsWith("price")) && partner && <p className="ms-fine">FLAIROC shows its prices on its own site, so price and option choices apply to the Matlao shop only.</p>}
      <button type="button" className="ms-primary" onClick={() => setOpen(false)}>{count === 1 ? "Show 1 product" : `Show ${count} products`}</button>
    </div>
    {chips.length > 0 && <div className="shp-applied" role="group" aria-label="Your filters">
      {chips.map(chip => <button type="button" key={chip.label} onClick={chip.remove} aria-label={"Remove filter " + chip.label}>{chip.label} <Icon name="x" size={14} /></button>)}
      <button type="button" className="ms-linkish" onClick={onClear}>Clear all</button>
    </div>}
  </div>;
}

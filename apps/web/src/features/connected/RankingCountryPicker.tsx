"use client";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Icon from "../../components/Icon";
import { useFocusReturn } from "./focus-return";
import { countryName, groupByRegion, regionOf, searchCountries } from "./ranking-countries";

// Country picker for Rankings: a button that opens a panel in place with a search box
// and every country that has a ranking, recent ones first, then grouped by region.
// Works as a combobox: type to filter, Up/Down to move, Enter to choose, Escape to close.
export type CountryRow = { countryCode: string; lists: number; years: number[]; latest: { id: string; topic: string; audience: string; year: number; leaders: string[] } };

export function RankingCountryPicker({ countries, value, recent, onChoose, onShowAll }: {
  countries: CountryRow[]; value: string; recent: string[]; onChoose: (code: string) => void; onShowAll: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const { trigger, close } = useFocusReturn(setOpen);
  const panel = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const byCode = useMemo(() => new Map(countries.map(row => [row.countryCode, row])), [countries]);
  const codes = useMemo(() => countries.map(row => row.countryCode), [countries]);

  // Sections as shown, and the flat order Up/Down walks through.
  const sections = useMemo(() => {
    if (query.trim()) { const found = searchCountries(codes, query); return found.length ? [{ region: found.length === 1 ? "Match" : found.length + " matches", codes: found }] : []; }
    const recentShown = recent.filter(code => byCode.has(code) && code !== value).slice(0, 4);
    return [...(recentShown.length ? [{ region: "Recent", codes: recentShown }] : []), ...groupByRegion(codes, value ? regionOf(value) : undefined)];
  }, [query, codes, recent, byCode, value]);
  const flat = useMemo(() => sections.flatMap(section => section.codes.map(code => ({ code, key: section.region + ":" + code }))), [sections]);

  useEffect(() => { setActive(0); }, [query]);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => { if (!panel.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, trigger]);
  useEffect(() => { list.current?.querySelector<HTMLElement>('[data-active="true"]')?.scrollIntoView({ block: "nearest" }); }, [active, open]);

  const choose = (code: string) => { setQuery(""); close(); if (code !== value) onChoose(code); };
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!flat.length) return;
      setActive(index => (index + (event.key === "ArrowDown" ? 1 : -1) + flat.length) % flat.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (flat[active]) choose(flat[active].code);
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (query) setQuery(""); else close();
    }
  };

  let index = -1;
  return <div className="rk-picker">
    <span className="rk-picker-label" id={id + "-label"}>Country</span>
    <button ref={trigger} type="button" className="rk-picker-button" aria-haspopup="listbox" aria-expanded={open} aria-labelledby={id + "-label " + id + "-value"}
      onClick={() => setOpen(current => !current)}>
      {value && <span className="rk-tab-code" aria-hidden="true">{value}</span>}
      <span id={id + "-value"}>{value ? countryName(value) : "Choose a country"}</span>
      <Icon name="down" size={16} />
    </button>
    {open && <div ref={panel} className="rk-picker-panel">
      <div className="rk-picker-search">
        <Icon name="search" size={16} />
        <input autoFocus type="search" role="combobox" aria-expanded="true" aria-controls={id + "-list"} aria-autocomplete="list"
          aria-activedescendant={flat[active] ? id + "-" + flat[active].key : undefined} aria-label={"Search " + countries.length + " countries"}
          placeholder={"Search " + countries.length + " countries"} value={query} onChange={event => setQuery(event.target.value)} onKeyDown={onKey} />
      </div>
      {flat.length ? <ul ref={list} id={id + "-list"} role="listbox" aria-label="Countries with rankings" className="rk-picker-list">
        {sections.map(section => <li key={section.region} role="group" aria-label={section.region}>
          <span className="rk-picker-group" aria-hidden="true">{section.region}</span>
          <ul role="presentation">
            {section.codes.map(code => {
              index += 1;
              const mine = index;
              const row = byCode.get(code);
              // experience-ok: listbox option; the search box handles arrow keys and Enter through aria-activedescendant.
              return <li key={code} id={id + "-" + section.region + ":" + code} role="option" aria-selected={code === value} data-active={mine === active}
                className="rk-picker-option" onPointerMove={() => setActive(mine)} onClick={() => choose(code)}>
                <span className="rk-tab-code" aria-hidden="true">{code}</span>
                <span className="rk-picker-name">{countryName(code)}</span>
                <span className="rk-picker-count">{row?.lists ?? 0} {row?.lists === 1 ? "ranking" : "rankings"}</span>
                {code === value && <Icon name="check" size={16} />}
              </li>;
            })}
          </ul>
        </li>)}
      </ul> : <p className="rk-picker-empty" role="status">No country with a ranking matches “{query.trim()}”.</p>}
      <button type="button" className="rk-picker-all" onClick={() => { setQuery(""); setOpen(false); onShowAll(); }}>See all {countries.length} countries <span aria-hidden="true">→</span></button>
    </div>}
  </div>;
}

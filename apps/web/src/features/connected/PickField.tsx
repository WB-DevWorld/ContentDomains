"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import Icon from "@/components/Icon";
import { api, errorText } from "./api";
import type { Place, PlaceSearch, PublicPerson } from "./contracts";
import { pickOptions, placeDetail, type PickOption } from "./pick-options";
import "./pick-field.css";

type Found = { typed: string; options: PickOption[]; close?: boolean };

/**
 * One choice from a long list, found by typing the start of its name (M-223). Before anything is typed
 * it offers `known`; `search` asks the server for the rest. Up and Down move, Enter chooses, Escape closes
 * the list and not the dialog around it. A name typed out in full counts without being pressed, also when
 * the answer comes later; other words stay in the box with a note, and `onLeave` gets them.
 */
export function PickField({ label, everything, value, known, search, onChoose, onLeave, nothing, unfinished }: {
  label: string;
  /** The words for no choice, such as "All locations". */
  everything: string;
  value: PickOption | null;
  known: PickOption[];
  search?: (typed: string, signal: AbortSignal) => Promise<{ options: PickOption[]; close?: boolean }>;
  onChoose: (option: PickOption | null) => void;
  /** The words left in the box without a choice, or "" once there is one. */
  onLeave?: (typed: string) => void;
  /** What to do when nothing has that name. */
  nothing: string;
  /** What to do when words were left without a choice. */
  unfinished: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  /** Moved to with the arrows or the pointer; null is the current choice, or the first match. */
  const [moved, setMoved] = useState<number | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [issue, setIssue] = useState("");
  const [left, setLeft] = useState(false);
  const [noted, setNoted] = useState(false);
  /** The height of a list that has closed but still takes its room, until the press that closed it has landed. */
  const [held, setHeld] = useState<number | null>(null);
  const list = useRef<HTMLUListElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const pressed = useRef(false);
  const ask = useRef(search);
  ask.current = search;
  const wanted = (typed ?? "").trim();
  useEffect(() => {
    setIssue(""); setMoved(null);
    if (wanted.length < 2 || !ask.current) { setFound(null); return; }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      ask.current!(wanted, controller.signal).then(answer => { if (!controller.signal.aborted) setFound({ typed: wanted, ...answer }); })
        .catch(error => { if (!controller.signal.aborted) setIssue(errorText(error)); });
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [wanted]);
  const answered = found?.typed === wanted ? found : null;
  const waiting = Boolean(search) && wanted.length >= 2 && !answered && !issue;
  const isChosen = (option: PickOption | null) => option === null ? !value : value !== null && (option.id === value.id || (value.id === value.name && option.name === value.name));
  // The current choice is always there to keep, also when it came from the server.
  const { options, whole } = pickOptions(value && !wanted && !known.some(isChosen) ? [value, ...known] : known, answered?.options ?? [], wanted);
  const chosenAt = options.findIndex(isChosen);
  const at = Math.min(moved ?? (wanted ? 0 : Math.max(0, chosenAt)), options.length - 1);
  useEffect(() => {
    if (!open) return;
    const press = () => { pressed.current = true; };
    document.addEventListener("pointerdown", press, true);
    return () => { document.removeEventListener("pointerdown", press, true); pressed.current = false; };
  }, [open]);
  useEffect(() => {
    if (held === null) return;
    const release = () => setHeld(null);
    // However long the press takes. A press that ends as a scroll gives no click, so the end of the press counts too, a moment later.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ended = () => { timer = setTimeout(release, 100); };
    window.addEventListener("click", release);
    window.addEventListener("pointerup", ended); window.addEventListener("pointercancel", ended);
    return () => { clearTimeout(timer); window.removeEventListener("click", release); window.removeEventListener("pointerup", ended); window.removeEventListener("pointercancel", ended); };
  }, [held]);
  // A dialog that scrolls shows the whole list, not its first two rows.
  useEffect(() => { if (open) panel.current?.scrollIntoView({ block: "nearest" }); }, [open, options.length]);
  useEffect(() => { if (open) list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: "nearest" }); }, [at, open]);
  function choose(option: PickOption | null) { onChoose(option); onLeave?.(""); setTyped(null); setOpen(false); setLeft(false); setMoved(null); }
  // The answer to words that were already left: the whole name counts, anything else gets a note. The note
  // waits a moment, so that nothing moves under the press that took the person out of the box.
  const finish = useRef(choose);
  finish.current = choose;
  useEffect(() => {
    setNoted(false);
    if (!left || waiting) return;
    if (whole) { finish.current(whole); return; }
    const timer = setTimeout(() => setNoted(true), 400);
    return () => clearTimeout(timer);
  }, [left, waiting, whole?.id]);
  function leave() {
    if (open && pressed.current) setHeld(panel.current?.offsetHeight ?? null);
    setOpen(false); setMoved(null);
    if (typed === null) return;
    if (!wanted) { if (value) choose(null); else setTyped(null); }
    else if (whole) choose(whole);
    else { setLeft(true); onLeave?.(wanted); }
  }
  function onKey(event: KeyboardEvent<HTMLInputElement>) {
    pressed.current = false; // Leaving with a key holds no room.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); return; }
      if (options.length) setMoved((at + (event.key === "ArrowDown" ? 1 : -1) + options.length) % options.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open && options.length) choose(options[at]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault(); event.stopPropagation();
      setOpen(false); setTyped(null); setMoved(null);
    }
  }
  const said = !open || !wanted ? "" : waiting ? "Searching…" : options.length ? (answered?.close ? "No exact match. Did you mean one of these?" : options.length === 1 ? "1 match" : options.length + " matches") : issue ? "" : `Nothing is called “${wanted}”. ${nothing}`;
  const listed = open && options.length > 0;
  return <div className="pf-field">
    <label htmlFor={id}>{label}</label>
    <div className="pf-box">
      <input id={id} type="text" role="combobox" autoComplete="off" autoCorrect="off" spellCheck={false} maxLength={80} enterKeyHint="done"
        aria-expanded={listed} aria-controls={listed ? id + "-list" : undefined} aria-autocomplete="list" aria-activedescendant={listed ? id + "-" + at : undefined} aria-describedby={noted ? id + "-note" : undefined}
        placeholder={everything} value={typed ?? value?.name ?? ""}
        onFocus={event => { setLeft(false); onLeave?.(""); event.currentTarget.select(); }} onClick={() => setOpen(true)}
        onChange={event => { setTyped(event.target.value); setOpen(true); }} onKeyDown={onKey} onBlur={leave} />
      <Icon name="down" size={16} />
    </div>
    {/* In the page: over it, the list would hide "Apply filters". Its room is kept until a press outside has landed, so that nothing moves away under it. */}
    {!open && held !== null && <div className="pf-panel pf-held" style={{ height: held }} />}
    {open && <div ref={panel} className="pf-panel" onPointerDown={event => event.preventDefault()} onMouseDown={event => event.preventDefault()}>
      {options.length > 0 && <ul ref={list} id={id + "-list"} role="listbox" aria-label={label}>{options.map((option, index) =>
        // experience-ok: listbox option; the box above handles arrow keys and Enter through aria-activedescendant.
        <li key={option?.id ?? "all"} id={id + "-" + index} role="option" aria-selected={isChosen(option)} data-active={index === at} onPointerMove={() => setMoved(index)} onClick={() => choose(option)}>
          <span><strong>{option?.name ?? everything}</strong>{option?.detail && <small>{option.detail}</small>}</span>
          {isChosen(option) && <Icon name="check" size={16} />}
        </li>)}</ul>}
      {issue ? <p role="alert">{issue}</p> : said && <p aria-hidden="true">{said}</p>}
    </div>}
    {noted && <p className="pf-note" id={id + "-note"}>{unfinished}</p>}
    <span className="sf-sr" role="status">{said || (noted ? unfinished : "")}</span>
  </div>;
}

const placeOption = (place: Place): PickOption => ({ id: place.id, name: place.name, detail: placeDetail(place) });

/** A place found by any of its names. `towns` also offers a whole town, for lists that read what lies in it. */
export function PlaceField({ value, known, towns = false, onChoose, onLeave }: { value: PickOption | null; known: Place[]; towns?: boolean; onChoose: (place: PickOption | null) => void; onLeave?: (typed: string) => void }) {
  return <PickField label="Post location" everything="All locations" value={value} known={known.map(placeOption)} nothing="Check the spelling or try a town nearby." unfinished={onLeave ? "Matlao will look for a place of this name." : "Choose a place from the list to filter by it."} onChoose={onChoose} onLeave={onLeave}
    search={async (typed, signal) => {
      const answer = await api<PlaceSearch>("/api/places?q=" + encodeURIComponent(typed), { signal });
      const items = [...(towns ? (answer.broad ?? []).filter(place => place.kind !== "region" && place.kind !== "country") : []), ...answer.items];
      return items.length ? { options: items.slice(0, 20).map(placeOption) } : { options: (answer.suggestions ?? []).slice(0, 6).map(placeOption), close: true };
    }} />;
}

const personOption = (person: PublicPerson): PickOption => ({ id: person.id, name: person.displayName,
  ...(person.publishedCount ? { detail: person.publishedCount === 1 ? "1 post" : person.publishedCount + " posts" } : {}) });

/** A person or account found by name. With `only`, just the people given, such as those a member follows. */
export function PersonField({ value, known, only = false, onChoose }: { value: PickOption | null; known: PublicPerson[]; only?: boolean; onChoose: (person: PickOption | null) => void }) {
  return <PickField label="Person or account" everything="Everyone" value={value} known={known.map(personOption)}
    nothing={only ? "Only people you follow are listed here." : "Check the spelling or try fewer letters."} unfinished="Choose a person from the list to filter by them." onChoose={onChoose}
    search={only ? undefined : async (typed, signal) => ({ options: (await api<{ items: PublicPerson[] }>("/api/people?q=" + encodeURIComponent(typed), { signal })).items.slice(0, 20).map(personOption) })} />;
}

"use client";
import { useEffect, useState } from "react";
import { api } from "./api";
import { useSession } from "./session";

type Person = { id: string; displayName: string; handle: string | null };

/**
 * People whose name or handle matches the @name being typed (M-146). It sits right after the
 * comment box, so Tab reaches it. A search that fails shows nothing: the comment can still be posted.
 */
export function MentionPicker({ query, onPick }: { query: string; onPick: (handle: string) => void }) {
  const { session } = useSession();
  const [found, setFound] = useState<{ query: string; people: Person[]; failed?: boolean }>({ query: "", people: [] });
  useEffect(() => {
    if (!session) return;
    const request = new AbortController();
    const timer = setTimeout(() => {
      api<{ items: Person[] }>("/api/people/share-search?handles=1&q=" + encodeURIComponent(query), { signal: request.signal })
        .then(answer => setFound({ query, people: answer.items.slice(0, 5) }))
        .catch(() => { if (!request.signal.aborted) setFound({ query, people: [], failed: true }); });
    }, 250);
    return () => { clearTimeout(timer); request.abort(); };
  }, [query, session]);
  const people = found.people;
  return <>
    <span className="ma-social-sr" role="status">{found.query !== query || found.failed ? "" : people.length ? `${people.length} ${people.length === 1 ? "person" : "people"} to mention. Press Tab to choose.` : "No one found with that name."}</span>
    {people.length > 0 && <ul className="ma-mention-list" aria-label="People to mention">
      {people.map(person => <li key={person.id}><button type="button" onClick={() => onPick(person.handle!)}><strong>{person.displayName}</strong> <span>@{person.handle}</span></button></li>)}
    </ul>}
  </>;
}

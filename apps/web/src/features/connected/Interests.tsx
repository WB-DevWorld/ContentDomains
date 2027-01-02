"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { api, errorText } from "./api";
import { styleCategories } from "./domains";
import { useFocusReturn } from "./focus-return";
import { listText } from "./interests";
import { useResource } from "./resource";
import { useSession } from "./session";
import { OrganizationHint } from "./OrganizationHint";
import { Loading, Problem } from "./Shell";
import "./community-cards.css";
import "./interests.css";

type Answer = { interests: string[] | null };
const PATH = "/api/me/interests";

function StyleChoices({ chosen, disabled, onChange }: { chosen: string[]; disabled: boolean; onChange: (next: string[]) => void }) {
  return <div className="it-chips" role="group" aria-label="Styles you like">
    {styleCategories.map(name => <button type="button" key={name} className="cc-pill" aria-pressed={chosen.includes(name)} disabled={disabled}
      onClick={() => onChange(chosen.includes(name) ? chosen.filter(item => item !== name) : [...chosen, name])}>{name}</button>)}
  </div>;
}

/** Saves the choice and keeps the busy and error state in one place. */
function useSaveInterests() {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  async function save(interests: string[], saved: () => void) {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api<Answer>(PATH, { method: "PUT", csrfToken: session.csrfToken, body: { interests } }); saved(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return { busy, issue, save };
}

/**
 * Asked once, at the top of For you, of a member who has not chosen or skipped yet (M-146).
 * `asked` is the feed's own answer, so the page makes no extra request to know.
 */
export function InterestsCard({ asked, onSaved }: { asked: boolean; onSaved: () => void }) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [done, setDone] = useState<"" | "saved" | "skipped">("");
  const { busy, issue, save } = useSaveInterests();
  const result = useRef<HTMLParagraphElement>(null);
  const heading = useId();
  useEffect(() => { if (done) result.current?.focus(); }, [done]);
  if (done) return <p ref={result} tabIndex={-1} className="it-card it-done">{done === "saved"
    ? <>Your feed now starts with {listText(chosen)}. <Link className="ct-text-link" href="/people/">Find people to follow</Link></>
    : <>No problem. You can choose styles any time in <Link className="ct-text-link" href="/account/#settings">your settings</Link>.</>}</p>;
  if (asked) return null;
  return <section className="it-card" aria-labelledby={heading}>
    <h2 id={heading}>Which styles do you like?</h2>
    <p>Pick any, and your feed starts with them. Only you see this.</p>
    <StyleChoices chosen={chosen} disabled={busy} onChange={setChosen} />
    <div className="it-actions">
      <button type="button" className="ct-button" disabled={busy || !chosen.length} onClick={() => void save(chosen, () => { setDone("saved"); onSaved(); })}>{busy ? "Saving…" : "Save"}</button>
      <button type="button" className="ct-text-button" disabled={busy} onClick={() => void save([], () => setDone("skipped"))}>Not now</button>
    </div>
    {issue && <Problem message={issue} />}
    <OrganizationHint at="joined" />
  </section>;
}

/** The same choice in the account's settings. It is read only when opened. */
export function InterestsSetting() {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [note, setNote] = useState("");
  const [chosen, setChosen] = useState<string[] | null>(null);
  const answer = useResource<Answer>(open ? PATH : null, session?.account.id ?? "guest");
  const { busy, issue, save } = useSaveInterests();
  const current = chosen ?? answer.data?.interests ?? [];
  return <li className="it-setting"><div><strong>Styles you like</strong><small role="status">{note || "Your For you feed starts with the styles you pick. Only you see them."}</small>
    {open && (answer.error ? <Problem message={answer.error} retry={answer.reload} /> : !answer.data ? <Loading text="Opening your styles…" /> : <>
      <StyleChoices chosen={current} disabled={busy} onChange={setChosen} />
      <div className="it-actions">
        <button type="button" className="ct-button" disabled={busy} onClick={() => void save(current, () => { setNote(current.length ? `Saved. Your feed starts with ${listText(current)}.` : "Saved. Your feed shows the newest posts first."); setChosen(null); close(); })}>{busy ? "Saving…" : "Save"}</button>
        <button type="button" className="ct-text-button" disabled={busy} onClick={() => { setChosen(null); close(); }}>Cancel</button>
      </div>
      {issue && <Problem message={issue} />}
    </>)}</div>
    <button ref={trigger} type="button" className="ct-text-button" aria-expanded={open} onClick={() => { setNote(""); if (open) { setChosen(null); close(); } else setOpen(true); }}>{open ? "Close" : "Choose"}<span className="sf-sr"> styles you like</span></button>
  </li>;
}

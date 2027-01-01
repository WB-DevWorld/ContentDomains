"use client";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useFocusReturn } from "./focus-return";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import "./ask-look.css";

type Settings = { open: boolean };

type Words = { path: string; title: string; note: string; label: string; hint?: string };

/** Settings › Questions about your looks (M-173). */
export const AskSetting = () => <OnOffSetting path="/api/me/asks" title="Questions about your looks" note="Choose if people can ask you from your posts and profile." label="Let people ask me about my looks" />;

/** Settings › Recommendations (M-220). */
export const RecommendSetting = () => <OnOffSetting path="/api/me/recommendations" title="Recommendations of your services" note="Choose if people can show your services in their posts, with your name on them." label="Let others recommend my services"
  hint="We tell you each time, and you can take a service off any post. If you switch this off, your services also leave the posts where others recommend them." />;

/** One choice, on or off. Read only when opened. */
function OnOffSetting(words: Words) {
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [receipt, setReceipt] = useState("");
  return <li className="al-setting"><div><strong>{words.title}</strong><small>{words.note}</small></div>
    {!open && <button ref={trigger} type="button" className="ct-text-button" aria-expanded={false} aria-label={"Change " + words.title.charAt(0).toLowerCase() + words.title.slice(1)} onClick={() => { setReceipt(""); setOpen(true); }}>Change</button>}
    {open && <div className="al-settings"><OnOffForm words={words} onClose={close} onSaved={on => { setReceipt(on ? "Saved. This is on." : "Saved. This is off."); close(); }} /></div>}
    <small role="status">{receipt}</small>
  </li>;
}

function OnOffForm({ words, onClose, onSaved }: { words: Words; onClose(): void; onSaved(on: boolean): void }) {
  const { session } = useSession();
  const stored = useResource<Settings>(words.path, session!.account.id);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (stored.error) return <Problem message={stored.error} retry={stored.reload} />;
  if (!stored.data) return <Loading text="Opening…" />;
  const value = draft ?? stored.data;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setIssue("");
    try {
      await api<Settings>(words.path, { method: "PUT", csrfToken: session!.csrfToken, body: { open: value.open } });
      stored.reload(); onSaved(value.open);
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <label className="ct-check"><input type="checkbox" checked={value.open} disabled={busy} onChange={event => setDraft({ open: event.target.checked })} /><span>{words.label}{words.hint && <small className="ct-field-note">{words.hint}</small>}</span></label>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
  </form>;
}

"use client";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useFocusReturn } from "./focus-return";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import "./ask-look.css";

type Settings = { open: boolean; whatsapp: string | null };

/** Settings › Questions about your looks (M-173): on or off, and a WhatsApp number if they want one. Read only when opened. */
export function AskSetting() {
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [receipt, setReceipt] = useState("");
  return <li className="al-setting"><div><strong>Questions about your looks</strong><small>People can ask you from your posts and profile. Add a WhatsApp number to give them that choice too.</small></div>
    {!open && <button ref={trigger} type="button" className="ct-text-button" aria-expanded={false} onClick={() => { setReceipt(""); setOpen(true); }}>Change</button>}
    {open && <div className="al-settings"><AskSettingForm onClose={close} onSaved={() => { setReceipt("Saved."); close(); }} /></div>}
    <small role="status">{receipt}</small>
  </li>;
}

function AskSettingForm({ onClose, onSaved }: { onClose(): void; onSaved(): void }) {
  const { session } = useSession();
  const stored = useResource<Settings>("/api/me/asks", session!.account.id);
  const [draft, setDraft] = useState<{ open: boolean; whatsapp: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (stored.error) return <Problem message={stored.error} retry={stored.reload} />;
  if (!stored.data) return <Loading text="Opening…" />;
  const value = draft ?? { open: stored.data.open, whatsapp: stored.data.whatsapp ? "+" + stored.data.whatsapp : "" };
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setIssue("");
    try {
      await api<Settings>("/api/me/asks", { method: "PUT", csrfToken: session!.csrfToken, body: { open: value.open, whatsapp: value.whatsapp.trim() || null } });
      stored.reload(); onSaved();
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <label className="ct-check"><input type="checkbox" checked={value.open} disabled={busy} onChange={event => setDraft({ ...value, open: event.target.checked })} /><span>Let people ask me about my looks</span></label>
    <label className="ct-field">WhatsApp number <span className="ct-optional">Optional</span><input type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder="024 123 4567" value={value.whatsapp} disabled={busy || !value.open} onChange={event => setDraft({ ...value, whatsapp: event.target.value })} /></label>
    <p className="ct-field-note">Your number is never shown on your page. A signed-in person gets it only when they choose WhatsApp on your post or profile. Leave it empty to take messages on Matlao only.</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
  </form>;
}

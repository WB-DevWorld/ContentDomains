"use client";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useFocusReturn } from "./focus-return";
import { useResource } from "./resource";
import { useShopShown } from "./use-shop-shown";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import { phoneExample } from "./phone-numbers";
import "./ask-look.css";

export const WHATSAPP_PATH = "/api/me/whatsapp";
export type OwnWhatsapp = { number: string | null };

/** Settings › WhatsApp number (M-178). Read only when opened. */
export function WhatsappSetting() {
  const shop = useShopShown() === "on";
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [receipt, setReceipt] = useState("");
  return <li className="al-setting"><div><strong>WhatsApp number</strong><small>Private. It is never on your posts or profile. {shop && "It fills in your shop checkout. "}Clients who paid to book you can write to you there on the plans that include it.</small></div>
    {!open && <button ref={trigger} type="button" className="ct-text-button" aria-expanded={false} aria-label="Change WhatsApp number" onClick={() => { setReceipt(""); setOpen(true); }}>Change</button>}
    {open && <div className="al-settings"><WhatsappNumberForm onClose={close} onSaved={() => { setReceipt("Saved."); close(); }} /></div>}
    <small role="status">{receipt}</small>
  </li>;
}

export function WhatsappNumberForm({ onSaved, onClose }: { onSaved?(): void; onClose?(): void }) {
  const { session } = useSession();
  const stored = useResource<OwnWhatsapp>(WHATSAPP_PATH, session!.account.id);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [saved, setSaved] = useState(false);
  if (stored.error) return <Problem message={stored.error} retry={stored.reload} />;
  if (!stored.data) return <Loading text="Opening…" />;
  const value = draft ?? (stored.data.number ? "+" + stored.data.number : "");
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setIssue(""); setSaved(false);
    try {
      await api<OwnWhatsapp>(WHATSAPP_PATH, { method: "PUT", csrfToken: session!.csrfToken, body: { number: value.trim() || null } });
      setSaved(true); stored.reload(); onSaved?.();
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  return <form onSubmit={event => void save(event)}>
    <label className="ct-field">WhatsApp number<input type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder={phoneExample(session!.account.country ?? null) ?? "+44 7700 900123"} value={value} disabled={busy} onChange={event => { setSaved(false); setDraft(event.target.value); }} /></label>
    <p className="ct-field-note">Leave it empty to remove it.</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>{onClose && <button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onClose}>Cancel</button>}{saved && !onClose && <small role="status">Saved.</small>}</div>
  </form>;
}

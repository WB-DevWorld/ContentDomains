"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { useFocusReturn } from "./focus-return";
import { useResource } from "./resource";
import { useSession } from "./session";
import { Loading, Problem } from "./Shell";
import "./deletion-check.css";

type Frequency = "every_time" | "day" | "week" | "month" | "never";
type Stored = { frequency: Frequency; checkedUntil: string | null };
const PATH = "/api/auth/deletion-check";
const CHOICES: { value: Frequency; name: string; text: string; saved: string }[] = [
  { value: "every_time", name: "Every time (recommended)", text: "Each deletion asks again. This protects you best.", saved: "Matlao asks before every deletion." },
  { value: "day", name: "Once a day", text: "After you confirm, Matlao doesn’t ask again for 24 hours.", saved: "Matlao asks once a day." },
  { value: "week", name: "Once a week", text: "After you confirm, Matlao doesn’t ask again for 7 days.", saved: "Matlao asks once a week." },
  { value: "month", name: "Once a month", text: "After you confirm, Matlao doesn’t ask again for 30 days.", saved: "Matlao asks once a month." },
  { value: "never", name: "Never", text: "Matlao doesn’t ask. Anyone who picks up a phone or computer where you’re signed in can delete your things.", saved: "Matlao no longer asks before a deletion." },
];
const when = (value: string) => new Date(value).toLocaleString(undefined, { day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** Settings › Identity verification before deletion (M-219). Read only when opened, or when a link leads here. */
export function DeletionCheckSetting() {
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [receipt, setReceipt] = useState("");
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const look = () => {
      if (location.hash !== "#deletion-check") return;
      setOpen(true);
      row.current?.scrollIntoView({ block: "start" });
    };
    look();
    window.addEventListener("hashchange", look);
    return () => window.removeEventListener("hashchange", look);
  }, []);
  return <li className="dc-setting" id="deletion-check" ref={row}><div><strong id="deletion-check-name">Identity verification before deletion</strong><small>Choose how often you want Matlao to ask you to confirm your identity before allowing you to delete something.</small></div>
    {!open && <button ref={trigger} type="button" className="ct-text-button" aria-expanded={false} aria-label="Change identity verification before deletion" onClick={() => { setReceipt(""); setOpen(true); }}>Change</button>}
    {open && <Choices onClose={close} onSaved={text => { setReceipt("Saved. " + text); close(); }} />}
    <small role="status">{receipt}</small>
  </li>;
}

function Choices({ onClose, onSaved }: { onClose(): void; onSaved(text: string): void }) {
  const { session } = useSession();
  const stored = useResource<Stored>(PATH, session!.user.id);
  const [draft, setDraft] = useState<Frequency | null>(null);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  if (stored.error) return <Problem message={stored.error} retry={stored.reload} />;
  if (!stored.data) return <Loading text="Opening…" />;
  const chosen = draft ?? stored.data.frequency;
  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setIssue("");
    try {
      const saved = await api<Stored>(PATH, { method: "PUT", csrfToken: session!.csrfToken, body: { frequency: chosen } });
      onSaved(CHOICES.find(choice => choice.value === saved.frequency)!.saved);
    } catch (error) { setIssue(errorText(error)); setBusy(false); }
  }
  return <form className="dc-form" onSubmit={event => void save(event)}>
    <fieldset disabled={busy} aria-labelledby="deletion-check-name">
      {CHOICES.map(choice => <label key={choice.value}><input type="radio" name="deletion-check" value={choice.value} checked={chosen === choice.value} onChange={() => setDraft(choice.value)} /><span><strong>{choice.name}</strong><small>{choice.text}</small></span></label>)}
    </fieldset>
    {stored.data.checkedUntil && chosen === stored.data.frequency && <p>You confirmed it’s you. Matlao asks again after {when(stored.data.checkedUntil)}.</p>}
    <p><strong>Note:</strong> Choosing a less frequent verification option reduces an additional layer of protection against unauthorized deletions.</p>
    <p>Your choice counts on all your devices. Deleting your whole account always asks. If you sign out another device in “Where you’re signed in”, Matlao goes back to every time.</p>
    {issue && <Problem message={issue} />}
    <div className="ct-actions"><button className="ct-button" type="submit" disabled={busy || chosen === stored.data.frequency}>{busy ? "Saving…" : "Save"}</button><button className="ct-button ct-button-soft" type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
  </form>;
}

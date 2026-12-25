"use client";
import Link from "next/link";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { canAsk, findMakerHref, firstMessage, whatsappLink } from "./ask-look";
import type { Post, Thread } from "./contracts";
import { useFocusReturn } from "./focus-return";
import { GuestActions } from "./guest-prompt";
import { postPath, profilePath } from "./mode";
import { PlanHint } from "./plan-hint";
import { useSession } from "./session";
import "./ask-look.css";

type Asked = { id: string; displayName: string; whatsapp?: boolean };

/** The next step on a look (M-173): ask whoever made it, or find someone who does it. */
export function AskForLook({ post, linkKey }: { post: Post; linkKey?: string }) {
  const { session } = useSession();
  if (post.status !== "published" || linkKey || session?.account.id === post.accountId || session?.account.managed) return null;
  if (!canAsk(post)) return <p className="al-ask"><Link className="ct-button al-open" href={findMakerHref(post)}>Find who does this look</Link></p>;
  return <AskForm key={post.id} person={post.author} body={{ postId: post.id }} about="look" label="Ask for this look" path={postPath(post.id)} />;
}

/** The same step on a profile. */
export function AskPerson({ person }: { person: Asked }) {
  return <AskForm key={person.id} person={person} body={{ accountId: person.id }} about="person" label="Ask a question" path={profilePath(person.id)} />;
}

/** One message in place: sent on Matlao, or continued on WhatsApp when the maker added a number. */
function AskForm({ person, body, about, label, path }: { person: Asked; body: { postId: string } | { accountId: string }; about: "look" | "person"; label: string; path: string }) {
  const { session, status } = useSession();
  const fieldId = useId();
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const panel = useRef<HTMLElement>(null);
  const [message, setMessage] = useState(() => firstMessage(person, about));
  const [busy, setBusy] = useState<"" | "matlao" | "whatsapp">("");
  const [issue, setIssue] = useState("");
  const [sent, setSent] = useState("");
  const request = useRef<{ payload: string; id: string } | null>(null);
  // A link from the feed, or coming back from sign-in, opens the form.
  useEffect(() => {
    function read() {
      if (location.hash !== "#ask") return;
      setOpen(true);
      // Again once the photo and the parts below have their height; not when the person has moved on.
      show(); timer = setTimeout(() => { if (panel.current?.contains(document.activeElement) || document.activeElement === document.body) show(); }, 700);
    }
    const show = () => requestAnimationFrame(() => panel.current?.scrollIntoView({ block: "center" }));
    let timer: ReturnType<typeof setTimeout> | undefined;
    read();
    window.addEventListener("hashchange", read);
    return () => { clearTimeout(timer); window.removeEventListener("hashchange", read); };
  }, []);
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || !message.trim() || busy) return;
    const value = { ...body, message: message.trim() };
    const payload = JSON.stringify(value);
    if (request.current?.payload !== payload) request.current = { payload, id: crypto.randomUUID() };
    setBusy("matlao"); setIssue("");
    try {
      const result = await api<{ enquiry: Thread }>("/api/enquiries", { method: "POST", csrfToken: session.csrfToken, body: { ...value, clientRequestId: request.current.id } });
      setSent(result.enquiry.id); request.current = null;
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  async function whatsapp() {
    if (!session || busy) return;
    setBusy("whatsapp"); setIssue("");
    try {
      const { url } = await api<{ url: string }>("/api/asks/whatsapp", { method: "POST", csrfToken: session.csrfToken, body });
      location.assign(whatsappLink(url, message, new URL(path, location.origin).href));
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  if (sent) return <p className="al-sent" role="status">Sent to {person.displayName}. Their reply arrives in Activity. <Link className="ct-text-link" href={"/activity/?thread=" + encodeURIComponent(sent)}>Open your message</Link></p>;
  if (!open) return <p className="al-ask"><button ref={trigger} type="button" className="ct-button al-open" aria-expanded={false} onClick={() => { setIssue(""); setOpen(true); }}>{label}</button></p>;
  return <section ref={panel} className="al-panel" aria-label={label} onKeyDown={event => { if (event.key === "Escape" && !busy) close(); }}>
    {status === "loading" ? <p role="status">Checking your sign-in…</p> : !session ? <>
      <p>Sign in to ask {person.displayName}. You come straight back here.</p>
      <GuestActions to={path + "#ask"} />
      <button type="button" className="ct-text-button" onClick={close}>Not now</button>
    </> : !session.capabilities.enquiries ? <p>Messages are temporarily unavailable. Try again later.</p> : <form onSubmit={event => void send(event)}>
      <label htmlFor={fieldId}>Message to {person.displayName}</label>
      <textarea id={fieldId} autoFocus required rows={3} maxLength={1500} value={message} onChange={event => setMessage(event.target.value)} disabled={Boolean(busy)} />
      {issue && <p className="ct-error-text" role="alert">{issue}<PlanHint message={issue} /></p>}
      <div className="ct-actions">
        <button className="ct-button" type="submit" disabled={Boolean(busy) || !message.trim()}>{busy === "matlao" ? "Sending…" : "Send"}</button>
        {person.whatsapp && <button className="ct-button ct-button-soft" type="button" disabled={Boolean(busy) || !message.trim()} onClick={() => void whatsapp()}>{busy === "whatsapp" ? "Opening WhatsApp…" : "Send on WhatsApp"}</button>}
        <button className="ct-text-button" type="button" disabled={Boolean(busy)} onClick={close}>Cancel</button>
      </div>
      <small>{person.whatsapp ? "Send keeps the conversation on Matlao. WhatsApp opens a chat there, and " + person.displayName + " sees your number." : "Only " + person.displayName + " sees this. Their reply arrives in Activity."}</small>
    </form>}
  </section>;
}

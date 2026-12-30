"use client";
import { useRef, useState } from "react";
import { api, errorText } from "./api";
import { useFocusReturn } from "./focus-return";
import { useResource } from "./resource";
import { useSession } from "./session";
import { deviceLabel, endedNote, type SignIn } from "./sign-ins";
import { Loading, Problem } from "./Shell";
import "./sign-ins.css";

const when = (value: string) => new Date(value).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** This browser's own notification address, so ending the other sign-ins leaves its notifications on. */
async function ownPushEndpoint() {
  try { return (await (await navigator.serviceWorker?.getRegistration())?.pushManager?.getSubscription())?.endpoint; }
  catch { return undefined; }
}

/** Where the member is signed in to Matlao, and ending it elsewhere (M-146). Read only when opened. */
export function SignInsSetting({ securityUrl }: { securityUrl: string | null }) {
  const { session } = useSession();
  const [open, setOpen] = useState(false);
  const { trigger, close } = useFocusReturn(setOpen);
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState("");
  const [issue, setIssue] = useState("");
  const result = useRef<HTMLParagraphElement>(null);
  const list = useResource<{ items: SignIn[] }>(open ? "/api/auth/sign-ins" : null, session?.account.id ?? "guest");
  const others = list.data?.items.filter(item => !item.current) ?? [];
  async function end(target: SignIn | "others") {
    if (!session || busy) return;
    const all = target === "others";
    setBusy(all ? "others" : target.id); setIssue(""); setNote("");
    try {
      const body = all ? { keepEndpoint: await ownPushEndpoint() } : undefined;
      const { ended } = await api<{ ended: number }>("/api/auth/sign-ins/" + (all ? "others" : target.id), { method: "DELETE", csrfToken: session.csrfToken, body });
      setNote(endedNote(ended, all, all ? "" : deviceLabel(target)));
      list.reload();
      // The pressed button goes away with its row, so the result takes the focus.
      requestAnimationFrame(() => result.current?.focus());
    } catch (error) { setIssue(errorText(error)); }
    finally { setBusy(""); }
  }
  return <li className="si-setting"><div><strong>Where you’re signed in</strong><small>See the devices signed in to your Matlao account, and sign out the ones you don’t use or know.</small>
    {open && <div className="si-panel">
      <p ref={result} tabIndex={-1} role="status" className="si-note">{note}</p>
      {issue && <Problem message={issue} />}
      {list.error ? <Problem message={list.error} retry={list.reload} /> : !list.data ? <Loading text="Opening your sign-ins…" /> : <>
        <ul className="si-list">{list.data.items.map(item => <li key={item.id}>
          <div><strong>{deviceLabel(item)}</strong><small>{item.current ? "This device" : `Last used ${when(item.lastUsedAt)}`} · Signed in {when(item.signedInAt)}</small></div>
          {!item.current && <button type="button" className="ct-text-button" disabled={Boolean(busy)} onClick={() => void end(item)}>{busy === item.id ? "Signing out…" : "Sign out"}<span className="sf-sr"> {deviceLabel(item)}, last used {when(item.lastUsedAt)}</span></button>}
        </li>)}</ul>
        {others.length === 0 && <small>No other device is signed in now.</small>}
        <button type="button" className="ct-button ct-button-soft" disabled={Boolean(busy)} onClick={() => void end("others")}>{busy === "others" ? "Signing out…" : "Sign out everywhere else"}</button>
        <small>This also turns off Matlao notifications on your other devices, and asks you to confirm it’s you wherever you sign in next. Matlao then also asks before every deletion again.</small>
        <small>Lost a device, or don’t know one of these? {securityUrl ? <><a className="ct-text-link" href={securityUrl} target="_blank" rel="noopener noreferrer">Change your password in AccessLobby<span className="sf-sr"> (opens AccessLobby)</span></a> too, because it may still be signed in there.</> : "Change your AccessLobby password too, because it may still be signed in there."}</small>
      </>}
    </div>}</div>
    <button ref={trigger} type="button" className="ct-text-button" aria-expanded={open} onClick={() => { setNote(""); setIssue(""); if (open) close(); else setOpen(true); }}>{open ? "Close" : "Show"}<span className="sf-sr"> where you’re signed in</span></button>
  </li>;
}

"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ApiError, errorText } from "./api";
import { answerWith, removalConfirmed, type Attempt, type Purpose } from "./identity-gate";
import { sessionOwnerKey } from "./session-recovery";
import { signInPart, useSession } from "./session";
import "./deletion-check.css";

/** Settings, opened at the choice of how often Matlao asks. */
export const DELETION_CHECK_SETTING = "/account/#deletion-check";

const WORDS: Record<Purpose, { ask: string; ready: string; press: string; pressing: string; leave: string; left: string }> = {
  item: { ask: "Confirm it’s you to delete this", ready: "Delete it now?", press: "Delete now", pressing: "Deleting…", leave: "Keep it", left: "Nothing was deleted." },
  account: { ask: "Confirm it’s you to delete your account", ready: "Schedule the deletion now?", press: "Delete my account in 30 days", pressing: "Scheduling…", leave: "Keep my account", left: "Your account was not changed." },
  page: { ask: "Confirm it’s you to close this page", ready: "Close the page now?", press: "Close it in 30 days", pressing: "Closing…", leave: "Keep the page", left: "The page was not changed." },
  setting: { ask: "Confirm it’s you to change this setting", ready: "Save your choice now?", press: "Save my choice", pressing: "Saving…", leave: "Leave it as it is", left: "Your setting was not changed." },
  move: { ask: "Confirm it’s you to hand over your profile", ready: "Hand over your profile now?", press: "Hand it over", pressing: "Handing over…", leave: "Keep my profile", left: "Your profile was not changed." },
};

type Request = { purpose: Purpose; attempt: Attempt; /** The sign-in that was refused, and whose it was. */ signIn: string | null; owner: string; from: Element | null; /** Why Matlao refused it after all. */ failed?: unknown; resolve(value: unknown): void; reject(error: unknown): void };

/**
 * The one question before a deletion (M-219). The person confirms at AccessLobby in another window, then
 * presses once more here: a sign-in alone never deletes anything (M-186).
 */
export function IdentityCheck() {
  const current = useSession();
  const { session, status, reauthenticate, reauthenticating, reauthenticationError, reauthenticationUrl } = current;
  const [request, setRequest] = useState<Request | null>(null);
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const latest = useRef(session);
  latest.current = session;
  const open = useRef<Request | null>(null);

  function finish(done: (request: Request) => void) {
    const asked = open.current;
    open.current = null;
    setRequest(null); setBusy(false); setAgain(false);
    if (asked) done(asked);
  }
  const leave = () => finish(asked => {
    asked.reject(asked.failed ?? new ApiError(WORDS[asked.purpose].left, 0, "identity_not_confirmed"));
    // Once the button can be used again, unless the page has moved the focus itself.
    setTimeout(() => { if (document.activeElement === document.body && asked.from instanceof HTMLElement && asked.from.isConnected) asked.from.focus(); }, 60);
  });

  useEffect(() => {
    const away = answerWith((asked, attempt, from) => new Promise((resolve, reject) => {
      const now = latest.current;
      // The same request closes a person's account or the page of the organisation they act for (M-244).
      const purpose = asked === "account" && now?.account.kind === "organization" ? "page" : asked;
      if (open.current || !now) { reject(new ApiError(WORDS[purpose].left, 0, "identity_not_confirmed")); return; }
      open.current = { purpose, attempt, signIn: signInPart(now.csrfToken), owner: sessionOwnerKey(now), from, resolve, reject };
      setRequest(open.current);
    }));
    return () => { away(); leave(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signedIn = Boolean(request && status === "authenticated" && session && signInPart(session.csrfToken) !== request.signIn);
  const other = Boolean(signedIn && session && request && sessionOwnerKey(session) !== request.owner);
  useEffect(() => {
    const element = dialog.current;
    if (request && element && !element.open) element.showModal();
  }, [request]);
  useLayoutEffect(() => { if (request) heading.current?.focus(); }, [request, signedIn]);

  if (!request) return null;
  const words = WORDS[request.purpose];
  async function press() {
    const asked = open.current;
    if (!asked || !session || busy) return;
    setBusy(true);
    try {
      const value = await asked.attempt(session.csrfToken);
      if (open.current === asked) finish(() => { asked.resolve(value); if (asked.purpose === "item") removalConfirmed(); });
    } catch (error) {
      if (open.current !== asked) return;
      if (error instanceof ApiError && error.code === "deletion_check_required") {
        // The new sign-in was made for something else, or too long ago.
        open.current = { ...asked, signIn: signInPart(session.csrfToken) };
        setRequest(open.current); setBusy(false); setAgain(true);
      } else {
        // Said here too: the page may have been read again after the sign-in, and its own message is then lost.
        open.current = { ...asked, failed: error };
        setRequest(open.current); setBusy(false);
      }
    }
  }
  const left = <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => leave()}>{words.leave}</button>;
  return <dialog ref={dialog} className="ct-dialog dc-dialog" aria-labelledby="dc-title" onCancel={event => { event.preventDefault(); if (!busy) leave(); }} onClose={() => { if (open.current) leave(); }}>
    <h2 id="dc-title" ref={heading} tabIndex={-1}>{request.failed ? "That didn’t work" : other ? "This is another account" : signedIn ? words.ready : words.ask}</h2>
    {request.failed ? <>
      <p role="alert">{errorText(request.failed)}</p>
      <div className="ct-actions"><button type="button" className="ct-button" onClick={() => leave()}>Close</button></div>
    </> : other ? <>
      <p>You signed in with a different account than the one you started with. {words.left}</p>
      <div className="ct-actions"><button type="button" className="ct-button" onClick={() => leave()}>Close</button></div>
    </> : signedIn ? <>
      <p>You’re signed in again. Nothing happens until you press the button.</p>
      <div className="ct-actions"><button type="button" className="ct-button" disabled={busy} onClick={() => void press()}>{busy ? words.pressing : words.press}</button>{left}</div>
    </> : <>
      {again && <p role="alert">That sign-in was not made to confirm this. Please confirm it’s you once more.</p>}
      <p>Use your AccessLobby password or passkey in the window that opens, then come back here.</p>
      <div className="ct-actions"><button type="button" className="ct-button" onClick={() => reauthenticate({ deletion: true })}>{reauthenticating ? "Open the sign-in window" : "Confirm it’s you"}</button>{left}</div>
      {reauthenticating && <p role="status">Finish in the other window, then return here. <a className="ct-text-link" href={reauthenticationUrl} target="_blank" rel="noopener noreferrer">Open it in a new tab instead</a></p>}
      {reauthenticationError && <p className="ct-error-text" role="alert">{reauthenticationError}</p>}
    </>}
    {request.purpose === "item" && !request.failed && !other && !session?.account.managed && <p className="dc-tip"><strong>Did you know?</strong> You can customize how often Matlao asks you to confirm your identity before deleting items. Visit your <a className="ct-text-link" href={DELETION_CHECK_SETTING} target="_blank" rel="noopener">Security Settings<span className="sf-sr"> (opens in a new tab)</span></a> to choose your preferred frequency.</p>}
  </dialog>;
}

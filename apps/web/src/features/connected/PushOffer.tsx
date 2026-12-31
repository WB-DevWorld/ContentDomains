"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { openInstallGuide } from "./InstallOffer";
import { deviceKey, devicePush, turnOnPush } from "./push-device";
import { devicePushNow, offersPush, pushOfferKey, pushOfferText } from "./push-offer";
import { useSession } from "./session";
import "./push-offer.css";

type Step = "hidden" | "offer" | "install" | "busy" | "on" | "blocked" | "later";

/**
 * Offers notifications at the moment they become useful: after somebody's first enquiry or order. It is
 * shown once, never on arrival, and the browser's own question follows only a press (issue 42).
 */
export function PushOffer({ about }: { about: "enquiry" | "order" }) {
  const { session } = useSession();
  const [step, setStep] = useState<Step>("hidden");
  const [issue, setIssue] = useState("");
  const answer = useRef<HTMLParagraphElement>(null);
  const user = session?.account.managed ? undefined : session?.user.id;
  const organization = session?.account.kind === "organization";
  useEffect(() => {
    if (!user) return;
    let here = true;
    void (async () => {
      const key = pushOfferKey(user);
      if (localStorage.getItem(key) !== null) return;
      const { state: device, endpoint } = await devicePush();
      // A device sends for one account. Somebody acting for an organisation is not led to take it from their own.
      if (device === "blocked" || device === "unsupported" || (endpoint && organization)) return;
      const settings = await api<Parameters<typeof offersPush>[2] & { deviceKeys?: string[] }>("/api/notification-settings");
      const state = devicePushNow(device, endpoint ? await deviceKey(endpoint) : null, settings.deviceKeys);
      if (!here || !offersPush(state, localStorage.getItem(key), settings, about)) return;
      localStorage.setItem(key, String(Date.now()));
      setStep(state === "off" ? "offer" : "install");
    })().catch(() => { /* Without storage or an answer there is no offer; Activity still has the choices. */ });
    return () => { here = false; };
  }, [user, organization, about]);
  const answered = step === "on" || step === "blocked" || step === "later";
  // The button that was pressed is gone, so the keyboard goes to what came of it.
  useEffect(() => { if (answered) answer.current?.focus(); }, [answered]);
  if (!session) return null;

  async function turnOn() {
    if (!session || step === "busy") return;
    setIssue("");
    try {
      const result = await turnOnPush(session.csrfToken, () => setStep("busy"));
      setStep(result === "on" ? "on" : result === "blocked" ? "blocked" : "later");
    } catch (error) { setIssue(errorText(error)); setStep("offer"); }
  }
  if (answered) return <p ref={answer} tabIndex={-1} className="po-answer">
    {step === "on" ? "Notifications are on for this device. " : step === "blocked" ? "This browser blocks notifications for Matlao. You can allow them in its settings. " : "No problem. You can turn them on any time. "}
    <Link className="ct-text-link" href="/activity/#notification-settings">Notification choices</Link>
  </p>;
  const hidden = step === "hidden";
  // The empty line is there first, so a screen reader hears the offer when it is filled in.
  return <section className={hidden ? "sf-sr" : "po-offer"} aria-label={hidden ? undefined : "Notifications"}>
    <p role="status">{!hidden && pushOfferText(about)}{step === "install" && " On iPhone and iPad this works once Matlao is on your Home Screen."}</p>
    {!hidden && <div>
      {step === "install" ? <button type="button" className="ct-button ct-button-soft" onClick={() => openInstallGuide()}>Show me how</button>
        : <button type="button" className="ct-button ct-button-soft" aria-disabled={step === "busy"} onClick={() => void turnOn()}>{step === "busy" ? "Turning on…" : "Turn on notifications"}</button>}
      <button type="button" className="ct-text-button" aria-disabled={step === "busy"} onClick={() => { if (step !== "busy") setStep("later"); }}>Not now</button>
    </div>}
    {issue && <p role="alert">{issue}</p>}
  </section>;
}

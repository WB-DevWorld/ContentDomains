"use client";
import { useEffect, useRef, useState } from "react";
import { api, errorText } from "./api";
import { openInstallGuide } from "./InstallOffer";
import { hourLabel } from "./hour-label";
import { deviceKey, devicePush, turnOnPush, type DevicePush } from "./push-device";
import { devicePushNow } from "./push-offer";
import { useSession } from "./session";

// Notifications on this device (M-061). Permission is asked only when the member presses
// the button, never on arrival. The server keeps quiet hours and a daily limit.
// The owner's rule (M-062): members choose follows, likes, comments and enquiries; safety,
// moderation and billing notices always show. Choices apply to this list and to every device.
type Groups = { comments: boolean; likes: boolean; follows: boolean; enquiries: boolean; shares: boolean; updates: boolean };
type Rules = { on: boolean; quietStart: number; quietEnd: number; digestHour: number; dailyLimit: number };
const GROUPS: [keyof Groups, string][] = [
  ["comments", "Comments on your posts, replies to you and @mentions"],
  ["likes", "Likes on your posts"],
  ["follows", "New followers"],
  ["enquiries", "Enquiries about your products and services, and replies"],
  ["shares", "Posts, collections and files shared with you"],
  ["updates", "Your posts going live, articles ready and being featured"],
];

type State = "checking" | "busy" | DevicePush;

export default function PushSettings({ onChange, ready = true }: { onChange?: () => void; /** The updates above have loaded or failed, so this section stays where it is. */ ready?: boolean }) {
  const { session } = useSession();
  const [state, setState] = useState<State>("checking");
  const [groups, setGroups] = useState<Groups | null>(null);
  const [rules, setRules] = useState<Rules | null>(null);
  const [issue, setIssue] = useState("");
  // This browser's fingerprint and the ones the server still sends to: "Sign out everywhere else" can turn this device off (M-146).
  const [ownKey, setOwnKey] = useState<string | null>(null);
  const [keys, setKeys] = useState<string[] | null>(null);
  // The choices stay folded under the updates people came to read, unless Settings linked here.
  const [open, setOpen] = useState(false);
  useEffect(() => {
    (navigator as Navigator & { clearAppBadge?: () => Promise<void> }).clearAppBadge?.().catch(() => {});
    void devicePush().then(async ({ state: found, endpoint }) => {
      if (endpoint) setOwnKey(await deviceKey(endpoint));
      setState(found);
    }).catch(() => setState("off"));
  }, []);
  useEffect(() => {
    if (!session) return;
    void api<{ settings: Groups; rules?: Rules; deviceKeys?: string[] }>("/api/notification-settings").then(result => { setGroups(result.settings); setKeys(result.deviceKeys ?? null); setRules(result.rules ?? null); }).catch(() => {});
  }, [session]);
  useEffect(() => { if (state === "on" && devicePushNow(state, ownKey, keys) === "off") setState("off"); }, [state, ownKey, keys]);
  useEffect(() => {
    // Account > Settings links here as /activity/#notification-settings.
    if (state !== "checking" && window.location.hash === "#notification-settings") setOpen(true);
  }, [state]);
  const arrived = useRef(false);
  useEffect(() => {
    // Wait for the updates above and for the choices themselves: both move this section while they load.
    if (arrived.current || !ready || !open || window.location.hash !== "#notification-settings") return;
    const section = document.getElementById("notification-settings");
    if (!section) return;
    section.scrollIntoView({ block: "start" });
    if (groups) { arrived.current = true; section.focus({ preventScroll: true }); }
  }, [ready, open, groups]);
  if (!session || state === "checking") return null;

  async function turnOn() {
    if (!session) return;
    setIssue("");
    try {
      const result = await turnOnPush(session.csrfToken, () => setState("busy"));
      if (result === "on") setOwnKey(null);
      setState(result);
    } catch (error) { setIssue(errorText(error)); setState("off"); }
  }
  async function turnOff() {
    if (!session) return;
    setIssue(""); setState("busy");
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api("/api/push/subscriptions", { method: "DELETE", csrfToken: session.csrfToken, body: { endpoint: subscription.endpoint } }).catch(() => {});
        await subscription.unsubscribe();
      }
      setState("off");
    } catch (error) { setIssue(errorText(error)); setState("on"); }
  }
  async function setGroup(key: keyof Groups, value: boolean) {
    if (!session || !groups) return;
    const next = { ...groups, [key]: value };
    setGroups(next); setIssue("");
    try { setGroups((await api<{ settings: Groups }>("/api/notification-settings", { method: "PUT", csrfToken: session.csrfToken, body: next })).settings); onChange?.(); }
    catch (error) { setGroups(groups); setIssue(errorText(error)); }
  }

  return <section className="ct-push" id="notification-settings" tabIndex={-1} aria-labelledby="ct-push-title">
    <h3 id="ct-push-title">Notifications</h3>
    {state === "unsupported" && <p>This browser can’t show Matlao notifications. Your updates still appear here.</p>}
    {state === "install-first" && <><p>On iPhone and iPad, notifications work once Matlao is on your Home Screen.</p><button type="button" className="ct-button ct-button-soft" onClick={() => openInstallGuide()}>Show me how</button></>}
    {state === "blocked" && <p>Notifications are blocked for Matlao in this browser’s settings. Allow them there, then come back.</p>}
    {(state === "off" || state === "busy") && <><p>Get replies, comments and news about your posts, even when Matlao is closed.</p><button type="button" className="ct-button" disabled={state === "busy"} onClick={() => void turnOn()}>{state === "busy" ? "Turning on…" : "Turn on notifications"}</button></>}
    {state === "on" && <><p>On for this device. <button type="button" className="ct-text-button" onClick={() => void turnOff()}>Turn off on this device</button></p></>}
    <details className="ct-more-detail" open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>Choose what reaches you</summary>
    {groups && <fieldset className="ct-push-groups"><legend>Tell me about</legend>
      {GROUPS.map(([key, label]) => <label key={key}><input type="checkbox" checked={groups[key]} onChange={event => void setGroup(key, event.target.checked)} /> {label}</label>)}
    </fieldset>}
    <p className="ct-field-note">Safety, moderation and billing notices always show. These choices apply to this list and all your devices.{rules && rules.on ? ` On devices: ${rules.quietStart === rules.quietEnd ? "no quiet hours" : `quiet from ${hourLabel(rules.quietStart)} to ${hourLabel(rules.quietEnd)}`}, at most ${rules.dailyLimit} a day, and followers and likes arrive as one summary at ${hourLabel(rules.digestHour)}, in your time zone (Settings, Country and currency).` : ""}{rules && !rules.on ? " Matlao isn’t sending to devices at the moment; everything still shows here." : ""}</p>
    </details>
    {issue && <p role="alert">{issue}</p>}
  </section>;
}

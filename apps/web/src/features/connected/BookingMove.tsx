"use client";
import { useState, type FormEvent } from "react";
import { api, errorText } from "./api";
import { instantText, localClock, localDay, moveText, type BookingMoveInfo } from "./booking-words";
import { useResource } from "./resource";
import { useSession } from "./session";
import { viewerScope } from "./social-scope";

// Moving a paid booking (M-200): one side suggests a time, the other accepts it or keeps the
// booked one. Nothing moves before that.
type Movable = { id: string; role: "client" | "seller"; startsAt: string; move?: BookingMoveInfo | null };
type Slot = { open: boolean; reason: string | null; outsideHours: boolean; timeZone: string; endsAt: string; nextOpenAt: string | null };

const otherClock = (timeZone: string) => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone !== timeZone; } catch { return false; } };
const path = (id: string) => `/api/bookings/${encodeURIComponent(id)}/move`;

/** The suggestion waiting for an answer, with the answer beside it. */
export function WaitingMove({ booking: b, other, when, onChanged }: { booking: Movable; other: string; when(iso: string): string; onChanged(): void }) {
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const move = b.move;
  if (!move) return null;
  async function answer(how: "accept" | "decline" | "withdraw") {
    if (!session || busy) return;
    setBusy(true); setIssue("");
    try { await api(`${path(b.id)}/${encodeURIComponent(move!.id)}`, { method: "POST", csrfToken: session.csrfToken, body: { answer: how } }); onChanged(); }
    catch (error) { setIssue(errorText(error)); }
    finally { setBusy(false); }
  }
  const words = moveText(move, other, when(b.startsAt), when, b.role);
  return <div className="bk-move" role="group" aria-label="New time suggested">
    <strong>{words.title}</strong><p>{words.body}</p>
    <div className="mb-actions">{move.mine
      ? <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void answer("withdraw")}>Take it back</button>
      : <><button type="button" className="ct-button" disabled={busy} onClick={() => void answer("accept")}>Accept new time</button>
        <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={() => void answer("decline")}>{move.confirmBy && b.role === "seller" ? "Confirm the booked time" : "Keep the booked time"}</button></>}</div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </div>;
}

/** Choosing another time. It says at once whether the time is free, and offers the next one that is. */
export function SuggestTime({ booking: b, other, when, onSent, onClose }: { booking: Movable; other: string; when(iso: string): string; onSent(): void; onClose(): void }) {
  const { session } = useSession();
  const [date, setDate] = useState(() => localDay(new Date(b.startsAt)));
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const startsAt = instantText(date, time);
  const check = useResource<Slot>(session && startsAt ? `${path(b.id)}?startsAt=${encodeURIComponent(startsAt)}` : null, viewerScope(session));
  const slot = startsAt ? check.data : null;
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !startsAt) return;
    setBusy(true); setIssue("");
    try { await api(path(b.id), { method: "POST", csrfToken: session.csrfToken, body: { startsAt } }); onSent(); }
    catch (error) { setIssue(errorText(error)); check.reload(); }
    finally { setBusy(false); }
  }
  return <form className="bk-move bk-form" aria-label="Suggest another time" onSubmit={event => void send(event)}>
    <p>Booked for {when(b.startsAt)}. It moves only if {other} accepts, and the booking fee stays the same.</p>
    <div className="ap-grid">
      <label className="ct-field">New date<input autoFocus type="date" required min={localDay(new Date())} value={date} onChange={e => setDate(e.target.value)} /></label>
      <label className="ct-field">New time<input type="time" required value={time} onChange={e => setTime(e.target.value)} /></label>
    </div>
    <div className="bk-slot" role="status">
      {startsAt && check.loading && !slot && <p className="ct-muted">Checking that time…</p>}
      {startsAt && check.error && <p className="ct-error-text">{check.error}</p>}
      {slot?.open && <p className="bk-note">That time is free. It ends about {localClock(new Date(slot.endsAt))}.{slot.outsideHours ? " It is outside your opening hours or on a day off, but you can still suggest it." : ""}</p>}
      {slot && otherClock(slot.timeZone) && <p className="ct-field-note">The time you choose is on your own clock. {b.role === "client" ? `${other}’s` : "Your"} hours are in {slot.timeZone.replace(/_/g, " ")} time.</p>}
      {slot && !slot.open && <div className="mb-test"><p>{slot.reason}</p>{slot.nextOpenAt
        ? <button type="button" className="ct-button ct-button-soft" onClick={() => { const next = new Date(slot.nextOpenAt!); setDate(localDay(next)); setTime(localClock(next)); }}>Use the next free time: {when(slot.nextOpenAt)}</button>
        : <p>Nothing is free in the month after it. Try another date.</p>}</div>}
    </div>
    <div className="mb-actions"><button type="submit" className="ct-button" disabled={busy || !slot?.open}>{busy ? "Sending…" : "Send suggestion"}</button>
      <button type="button" className="ct-button ct-button-soft" disabled={busy} onClick={onClose}>Close</button></div>
    {issue && <p className="ct-error-text" role="alert">{issue}</p>}
  </form>;
}

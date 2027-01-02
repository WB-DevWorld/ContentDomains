"use client";
import { useState } from "react";
import Icon from "@/components/Icon";
import { BillingNameField, type useBillingName } from "./BillingName";
import { money } from "./shop-catalog";
import { Problem } from "./Shell";
import { CHECKOUT_STEPS, inWords, placeLine, type CheckoutOptions, type CheckoutStep, type DeliveryChoice, type DeliveryDetails, type MissingPart } from "./shop-delivery";

/** Where the member is in checkout. Finished steps can be opened again; the ones ahead cannot be skipped to. */
export function CheckoutSteps({ at, go }: { at: CheckoutStep; go: (step: CheckoutStep) => void }) {
  const now = CHECKOUT_STEPS.findIndex(item => item.step === at);
  return <nav aria-label="Checkout steps"><ol className="shp-steps shp-checkout-steps">
    {CHECKOUT_STEPS.map((item, index) => <li key={item.step} data-state={index < now ? "done" : index === now ? "now" : "next"} aria-current={index === now ? "step" : undefined}>
      {index < now ? <button type="button" onClick={() => go(item.step)}>{item.label}</button> : <span>{item.label}</span>}
    </li>)}
  </ol></nav>;
}

/** What was settled on the delivery step, with the way back to it. */
export function DeliveryChosen({ choice, name, details, byMomo, change }: { choice: DeliveryChoice; /** The saved address it goes to (M-243). */ name?: string; details: DeliveryDetails; /** Staff check this payment, and the day counts from then. */ byMomo: boolean; change: () => void }) {
  const station = choice.kind === "station", pickup = choice.kind === "pickup";
  const place = pickup ? details.phone.trim() ? `WhatsApp ${details.phone}` : ""
    : placeLine({ method: "delivery", area: station ? details.town : details.area, address: station ? details.station : details.address, phone: details.phone, deliveryOption: station ? { code: "delivery-station", name: choice.title } : null });
  const whatsapp = pickup ? "" : details.whatsapp?.trim();
  return <section className="shp-chosen" aria-label="Delivery">
    <div><strong>{choice.title}</strong>{name && <span>Delivering to: <strong>{name}</strong></span>}{place && <span>{place}</span>}{whatsapp && <span>WhatsApp {whatsapp}</span>}{choice.arrives && <span>{choice.arrives}{byMomo && " The shop has to check a MoMo payment first, so it may arrive later."}</span>}{choice.notice && <small className="shp-closed">{choice.notice}</small>}{choice.description && <small>{choice.description}</small>}</div>
    <button type="button" className="ms-linkish" onClick={change} aria-label="Change delivery">Change</button>
  </section>;
}

/** M-151: how the order reaches the member. Names, words and prices are the shop's own (Medusa); the longer words show for the one chosen. */
export function DeliveryChoices({ currency, options, value, onChange, busy, error, retry }: { currency: string; options: CheckoutOptions | null; value: string; onChange: (code: string) => void; busy: boolean; error: string; retry: () => void }) {
  if (error && !options) return <Problem message={error} retry={retry} />;
  return <fieldset className="shp-choices" aria-label="How do you want to get it?" aria-busy={busy}>
    {!options ? <p role="status" className="ms-fine">Reading delivery prices…</p>
      : !options.options.length ? <p role="status">Delivery and pickup aren’t offered for these items right now. Your bag is kept.</p>
      : options.options.map(option => <label key={option.code}>
        <input type="radio" name="delivery-choice" value={option.code} checked={value === option.code} onChange={() => onChange(option.code)} />
        <span><span className="shp-choice-head"><strong>{value === option.code && <Icon name="check" size={18} />}{option.title}</strong><b>{option.price ? money(option.price, currency) : "Free"}</b></span>{option.arrives && <small className="shp-arrives">{option.arrives}</small>}{option.notice && <small className="shp-closed">{option.notice}</small>}{value === option.code && option.description && <small>{option.description}</small>}</span>
      </label>)}
    {options?.options.some(option => option.method === "delivery") && <p className="ms-fine">Delivery time starts when payment is confirmed.</p>}
    {Boolean(options?.pickupOnly?.length) && <p className="ms-fine">{inWords(options!.pickupOnly!)} can only be collected, so this whole order is a pickup. For delivery of the rest, order it separately.</p>}
    {options && busy && <p role="status" className="ms-fine">Updating prices…</p>}
  </fieldset>;
}

/** Only what the chosen way needs. */
export function DeliveryFields({ choice, details, change, areas, missing, askToKeep = false, part }: { /** M-243: the address alone, or what a saved address leaves open. */ part?: "place" | "rest"; /** The account has no WhatsApp number yet (M-178). */ askToKeep?: boolean; choice: DeliveryChoice; details: DeliveryDetails; change: (next: Partial<DeliveryDetails>) => void; areas: string[]; /** Set once the member has tried to go on. */ missing: MissingPart | null }) {
  const pickup = choice.kind === "pickup"; const station = choice.kind === "station";
  const wrong = (field: MissingPart["field"]) => missing?.field === field;
  /** The help under a field, or what to put right in its place. */
  const hint = (field: MissingPart["field"], text = "") => wrong(field) ? <small id={"shp-" + field} className="shp-field-issue">{missing!.text}</small> : text ? <small id={"shp-" + field} className="ms-fine">{text}</small> : null;
  const marks = (field: MissingPart["field"], hinted = false) => ({ name: field, "aria-invalid": wrong(field) || undefined, "aria-describedby": wrong(field) || hinted ? "shp-" + field : undefined });
  return <div className="ms-fields">
    {station && part !== "rest" && <>
      <label>Town it’s going to
        <input required {...marks("town")} value={details.town} maxLength={120} placeholder="Tamale" onChange={event => change({ town: event.target.value })} />
        {hint("town")}
      </label>
      <label>Accra bus station
        <input required {...marks("station", true)} value={details.station} maxLength={150} placeholder="VIP, Circle" onChange={event => change({ station: event.target.value })} />
        {hint("station", "One that sends goods to your town.")}
      </label>
    </>}
    {!station && !pickup && part !== "rest" && <>
      <label>Area
        <select required {...marks("area", !part)} value={areas.includes(details.area) ? details.area : ""} onChange={event => change({ area: event.target.value })}>
          <option value="" disabled>Choose your area</option>
          {areas.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        {hint("area", part ? "" : "Not listed? Choose pickup or a bus station above.")}
      </label>
      <label>Street and house number, or a landmark
        <input required {...marks("address")} value={details.address} maxLength={200} autoComplete="street-address" placeholder="12 Palm Street, behind the pharmacy" onChange={event => change({ address: event.target.value })} />
        {hint("address")}
      </label>
    </>}
    {part !== "rest" && <label>{pickup ? "WhatsApp number (optional)" : station ? "Phone number for the station" : "Phone number for the courier"}
      <input required={!pickup} type="tel" inputMode="tel" {...marks("phone", true)} autoComplete="tel" value={details.phone} maxLength={20} placeholder="024 123 4567" onChange={event => change({ phone: event.target.value, ...(pickup && !event.target.value.trim() ? { keepWhatsapp: false } : {}) })} />
      {hint("phone", pickup ? "The shop confirms your pickup there. We tell you here too." : station ? "The station calls you when the goods are with them." : part ? "Only the shop and its courier use it." : "Only the shop and its courier use it, for this order.")}
    </label>}
    {!pickup && part !== "place" && <label>WhatsApp number (optional)
      <input type="tel" inputMode="tel" {...marks("whatsapp", true)} autoComplete="tel" value={details.whatsapp ?? ""} maxLength={40} placeholder="024 123 4567" onChange={event => change({ whatsapp: event.target.value, ...(event.target.value.trim() ? {} : { keepWhatsapp: false }) })} />
      {hint("whatsapp", "The shop can write to you there about this order.")}
    </label>}
    {askToKeep && (pickup ? details.phone : details.whatsapp ?? "").trim() !== "" && <label className="ct-check">
      <input type="checkbox" checked={details.keepWhatsapp ?? false} onChange={event => change({ keepWhatsapp: event.target.checked })} /><span>Keep this number in my account. It is never on my posts or profile. If I take bookings on a plan that includes it, clients who paid to book me can use it too.</span>
    </label>}
  </div>;
}

export type PayWith = "paystack" | "momo";
/** Shown only when the shop has set up its MoMo account; otherwise Paystack is the one way to pay. */
export function PaymentChoices({ value, onChange }: { value: PayWith; onChange: (value: PayWith) => void }) {
  return <fieldset className="shp-choices">
    <legend>How will you pay?</legend>
    <label><input type="radio" name="pay-with" checked={value === "paystack"} onChange={() => onChange("paystack")} />
      <span><span className="shp-choice-head"><strong>Pay now with card or MoMo</strong><em>Recommended</em></span><small>On Paystack’s secure page. It’s confirmed at once.</small></span></label>
    <label><input type="radio" name="pay-with" checked={value === "momo"} onChange={() => onChange("momo")} />
      <span><strong>Send MoMo yourself</strong><small>From your phone to the shop’s number. The shop checks it before it packs.</small>
        {value === "momo" && <small>You’ll need the transaction ID and a screenshot of the payment. We keep your items for 15 minutes.</small>}</span></label>
  </fieldset>;
}

/** The receipt's name is almost always right already, so it is one line until the member wants to change it. */
export function ReceiptName({ billing, disabled, tried }: { billing: ReturnType<typeof useBillingName>; disabled: boolean; tried: boolean }) {
  const [open, setOpen] = useState(false);
  if (open || billing.missing) return <div className="shp-receipt-field"><BillingNameField billing={billing} disabled={disabled} />{tried && !billing.valid && <p role="alert" className="shp-field-issue">Enter the name for the receipt.</p>}</div>;
  return <p className="shp-receipt-name"><span>Receipt for <strong>{billing.name || "…"}</strong></span><button type="button" className="ms-linkish" disabled={disabled} onClick={() => setOpen(true)} aria-label="Change the name on the receipt">Change</button></p>;
}

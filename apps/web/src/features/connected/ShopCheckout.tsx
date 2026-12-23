"use client";
import { isGhanaPhone } from "./shop-helpers";
import { money } from "./Shop";
import { Problem } from "./Shell";
import type { CheckoutOptions, DeliveryChoice, DeliveryDetails } from "./shop-delivery";

/** M-151: how the order reaches the member. Names, words and prices are the shop's own (Medusa). */
export function DeliveryChoices({ options, value, onChange, busy, error, retry }: { options: CheckoutOptions | null; value: string; onChange: (code: string) => void; busy: boolean; error: string; retry: () => void }) {
  if (error && !options) return <Problem message={error} retry={retry} />;
  return <fieldset className="shp-choices" aria-busy={busy}>
    <legend>How would you like to get it?</legend>
    {!options ? <p role="status" className="ms-fine">Reading delivery prices…</p>
      : !options.options.length ? <p role="status">Delivery and pickup aren’t offered for these items right now. Your bag is kept.</p>
      : options.options.map(option => <label key={option.code}>
        <input type="radio" name="delivery-choice" value={option.code} checked={value === option.code} onChange={() => onChange(option.code)} />
        <span><span className="shp-choice-head"><strong>{option.title}</strong><b>{option.price ? money(option.price) : "Free"}</b></span>{option.description && <small>{option.description}</small>}</span>
      </label>)}
    {options && busy && <p role="status" className="ms-fine">Updating prices…</p>}
  </fieldset>;
}

/** Only what the chosen way needs. */
export function DeliveryFields({ choice, details, change, areas }: { choice: DeliveryChoice; details: DeliveryDetails; change: (next: Partial<DeliveryDetails>) => void; areas: string[] }) {
  const pickup = choice.kind === "pickup"; const station = choice.kind === "station";
  const badPhone = details.phone.length > 0 && !isGhanaPhone(details.phone);
  return <div className="ms-fields">
    {station && <>
      <label>Town it’s going to
        <input required value={details.town} minLength={2} maxLength={120} placeholder="Tamale" onChange={event => change({ town: event.target.value })} />
      </label>
      <label>Accra bus station
        <input required value={details.station} minLength={3} maxLength={150} placeholder="VIP station, Circle" onChange={event => change({ station: event.target.value })} />
        <small className="ms-fine">One that sends goods to your town.</small>
      </label>
    </>}
    {!station && !pickup && <>
      <label>Area
        <select required value={areas.includes(details.area) ? details.area : ""} onChange={event => change({ area: event.target.value })}>
          <option value="" disabled>Choose your area</option>
          {areas.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        <small className="ms-fine">Not listed? Choose pickup, or a bus station outside Greater Accra.</small>
      </label>
      <label>Street and house number, or a landmark
        <input required value={details.address} minLength={5} maxLength={200} autoComplete="street-address" placeholder="12 Palm Street, behind the pharmacy" onChange={event => change({ address: event.target.value })} />
      </label>
    </>}
    <label>{pickup ? "WhatsApp number (optional)" : station ? "Phone number for the station" : "Phone number for the courier"}
      <input required={!pickup} type="tel" inputMode="tel" autoComplete="tel" value={details.phone} maxLength={20} placeholder="024 123 4567" aria-invalid={badPhone} aria-describedby="shp-phone-hint" onChange={event => change({ phone: event.target.value })} />
      <small id="shp-phone-hint" className="ms-fine">{badPhone ? "Enter a Ghana number, for example 024 123 4567." : pickup ? "The shop confirms your pickup there. We tell you here too." : station ? "The station calls you when the goods are with them." : "Only the shop and its courier use it, for this order."}</small>
    </label>
  </div>;
}

export type PayWith = "paystack" | "momo";
/** Shown only when the shop has set up its MoMo account; otherwise Paystack is the one way to pay. */
export function PaymentChoices({ value, onChange }: { value: PayWith; onChange: (value: PayWith) => void }) {
  return <fieldset className="shp-choices">
    <legend>How will you pay?</legend>
    <label><input type="radio" name="pay-with" checked={value === "paystack"} onChange={() => onChange("paystack")} />
      <span><strong>Card or Mobile Money</strong><small>On Paystack’s secure page. Confirmed at once.</small></span></label>
    <label><input type="radio" name="pay-with" checked={value === "momo"} onChange={() => onChange("momo")} />
      <span><strong>Pay with MoMo on your phone</strong><small>Send the money yourself, then add the transaction ID and a screenshot. We keep your items for 15 minutes, and the shop checks the payment before it packs.</small></span></label>
  </fieldset>;
}

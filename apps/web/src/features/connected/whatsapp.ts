// M-178: WhatsApp after a booking, and the member's own number. Pure functions, so the rules can be tested.

/** The server's rule (parseWhatsapp), so a wrong number is caught before paying. */
export function looksLikeWhatsapp(value: string) {
  const text = value.replace(/[\s().-]/g, "");
  if (/^(?:\+|00)/.test(text)) { const digits = text.replace(/^(?:\+|00)/, ""); return /^[1-9]\d{7,14}$/.test(digits) && (!digits.startsWith("233") || /^233[1-9]\d{8}$/.test(digits)); }
  return /^(?:0[1-9]\d{8}|[235]\d{8}|233[1-9]\d{8})$/.test(text);
}

/** What the client sends the seller. The booking on Matlao stays the record, so its page is in it. `when` is in the seller's time zone. */
export function bookingMessage(booking: { service: { name: string }; mode: "salon" | "home"; sellerName?: string; paid: string }, when: string, page: string) {
  const name = booking.sellerName?.trim().split(/\s+/u)[0];
  return `Hi${name ? " " + name : ""}, I booked ${booking.service.name} with you on Matlao for ${when} your time (${booking.mode === "home" ? "at my place" : "at your place"}). I paid the ${booking.paid} booking fee there. You can see it in your bookings: ${page}`;
}

/** The chat with the message in it. Only WhatsApp's own address is ever opened. */
export function whatsappLink(url: string, message: string) {
  const target = new URL(url);
  if (target.origin !== "https://wa.me") throw new Error("WhatsApp could not be opened.");
  // Spaces as %20: a "+" can show up as a plus sign in some versions of WhatsApp.
  return `${target.origin}${target.pathname}?text=${encodeURIComponent(message)}`;
}

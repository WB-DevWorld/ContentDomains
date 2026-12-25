// M-178: WhatsApp after a booking, and the member's own number. Pure functions, so the rules can be tested.

/** The server checks fully; this only catches what is plainly not a number. */
export function looksLikeWhatsapp(value: string) {
  return /^(?:(?:\+|00)\d{8,15}|0\d{9}|[235]\d{8}|233\d{9})$/.test(value.replace(/[\s().-]/g, ""));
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

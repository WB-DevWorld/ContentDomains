// Contact Matlao (M-137). The same topics as CONTACT_TOPICS in apps/api/src/contact/contact.ts,
// kept here so the form shows without waiting for a request; a test keeps the two lists equal.
export const CONTACT_TOPICS = [
  { key: "not_working", label: "Something is not working" },
  { key: "account", label: "My account or signing in" },
  { key: "payments", label: "Plans, payments or refunds" },
  { key: "orders", label: "A shop order or booking" },
  { key: "safety", label: "Safety, or someone breaking the rules" },
  { key: "privacy", label: "Privacy or my data" },
  { key: "business", label: "Business, ads or partnerships" },
  { key: "other", label: "Something else" },
] as const;
export const MESSAGE_MIN = 10;
/** What a message still needs before it can be sent, said beside the button; empty when nothing. */
export function contactNeeds(value: { topic: string; message: string; email: string; signedIn: boolean }): { field: "topic" | "message" | "email"; text: string } | null {
  if (!value.topic) return { field: "topic", text: "Choose what your message is about." };
  const missing = MESSAGE_MIN - value.message.trim().length;
  if (missing > 0) return { field: "message", text: `Write at least ${MESSAGE_MIN} characters. ${missing} more to go.` };
  if (!value.signedIn && !value.email.trim()) return { field: "email", text: "Add your email, so that we can answer you." };
  return null;
}
export const MESSAGE_MAX = 4000;
export const CONTACT_STATUS: Record<string, string> = { open: "Waiting for us", answered: "Answered", closed: "Closed" };
/** What the topic is called for somebody who has no Shop (M-218). The key stays, so staff sort it the same way. */
export const topicForMember = (key: string, shop: boolean) => key === "orders" && !shop ? "A booking" : topicLabel(key);
export const topicLabel = (key: string) => CONTACT_TOPICS.find(t => t.key === key)?.label ?? key;

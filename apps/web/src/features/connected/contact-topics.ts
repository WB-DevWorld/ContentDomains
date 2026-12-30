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
export const MESSAGE_MAX = 4000;
export const CONTACT_STATUS: Record<string, string> = { open: "Waiting for us", answered: "Answered", closed: "Closed" };
/** What the topic is called for somebody who has no Shop (M-218). The key stays, so staff sort it the same way. */
export const topicForMember = (key: string, shop: boolean) => key === "orders" && !shop ? "A booking" : topicLabel(key);
export const topicLabel = (key: string) => CONTACT_TOPICS.find(t => t.key === key)?.label ?? key;

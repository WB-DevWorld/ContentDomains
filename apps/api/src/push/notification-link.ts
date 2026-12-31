// Where a notification leads (M-146). event_key names what each notice is about, so the page
// can be worked out for older notices too, with nothing extra stored. The key itself is never
// sent to the browser. A notice without a page of its own has no link.

export type NotificationLink = { href: string; label: string };
type Source = { kind: string; eventKey: string; postId: string | null };

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const to = (href: string, label: string): NotificationLink => ({ href, label });
const withId = (path: string, id: string) => `${path}?id=${encodeURIComponent(id)}`;

const DECISIONS = new Set(['content_hidden', 'content_returned', 'content_removed', 'post_removed', 'content_review']);

const ENQUIRY_KEY = new RegExp(`^enquiry(?:-message:${UUID})?:(${UUID})$`);

/** The first match wins, so the specific keys stand above the general ones. */
const RULES: [RegExp, (match: RegExpExecArray) => NotificationLink][] = [
  [/^shop:save:(?:stock|price):([a-zA-Z0-9_-]+):/, (m) => to(withId('/shop/product/', m[1]!), 'Open product')],
  [/^shop:request:/, () => to('/shop/request/', 'Open your requests')],
  [/^shop-store:/, () => to('/wallet/', 'Open your wallet')],
  [new RegExp(`^shop:[a-z-]+:(${UUID})(?::|$)`), (m) => to(`/shop/orders/?order=${m[1]!}`, 'Open your order')],
  [/^shop:/, () => to('/shop/orders/', 'Open your orders')],
  [/^booking:refund_owed:/, () => to('/bookings/?tab=setup', 'See what you owe')],
  [new RegExp(`^booking:(?:review|lasted):(${UUID})$`), (m) => to(withId('/bookings/review/', m[1]!), 'Review your visit')],
  [/^booking:(?:new|owed_paid|cancelled_by_client|disputed|decided-seller|move-seller|reminder-seller-(?:first|last)):/, () => to('/bookings/?tab=seller', 'Open bookings from clients')],
  [/^booking:/, () => to('/bookings/', 'Open your bookings')],
  [/^(?:wallet|account-deactivated-wallet):/, () => to('/wallet/', 'Open your wallet')],
  [/^promotion:/, () => to('/promote/results/', 'Open your promotions')],
  [/^ads:/, () => to('/promote/sponsor/', 'Open pages you sponsor')],
  [new RegExp(`^intel:paid:(${UUID})$`), (m) => to(withId('/intelligence/invoice/', m[1]!), 'Open your invoice')],
  [new RegExp(`^intel:report:(${UUID}):`), (m) => to(withId('/intelligence/report/', m[1]!), 'Read the report')],
  [/^intel:/, () => to('/intelligence/', 'Open Data & Intelligence')],
  [/^seats:left:/, () => to('/account/', 'Open your account')],
  [/^seats:/, () => to('/account/', 'Open team seats')],
  [/^(?:billing|pilot):/, () => to('/plans/', 'Open Membership')],
  [new RegExp(`^follow:(${UUID}):`), (m) => to(withId('/profile/', m[1]!), 'Open their profile')],
  [/^follow-limited:/, () => to('/people/', 'Find people to follow')],
  [new RegExp(`^share:collection:(${UUID}):`), (m) => to(withId('/collection/', m[1]!), 'Open collection')],
  [/^(?:review|offering):/, () => to('/offerings/', 'Open your products & services')],
  [/^profile:/, () => to('/me/', 'Open your profile')],
  [/^(?:account-deletion|account-restored|staff-rename|staff-clear-handle):/, () => to('/account/', 'Open your account')],
];

export function linkFor({ kind, eventKey, postId }: Source): NotificationLink | null {
  if (kind === 'contact') return to('/help/contact/#mine', 'Open your messages');
  // A post staff took down no longer opens, so these lead to the decision, where the owner can ask again.
  if (DECISIONS.has(kind)) return to('/activity/?tab=reports#decisions', 'See the decision');
  // An enquiry that began on a post is still about the conversation, not the post.
  // A reply's notice from before EA-307 does not name its enquiry, so it opens the list.
  if (kind.startsWith('enquiry')) {
    const enquiry = ENQUIRY_KEY.exec(eventKey);
    return enquiry ? to(`/activity/?thread=${enquiry[1]}`, 'Open the conversation') : to('/activity/?tab=enquiries', 'Open enquiries');
  }
  if (postId) return to(withId('/post/', postId), 'Open post');
  for (const [pattern, link] of RULES) {
    const match = pattern.exec(eventKey);
    if (match) return link(match);
  }
  return null;
}

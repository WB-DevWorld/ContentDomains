import Link from "next/link";

// What the shop promises, said where people decide (M-152). The rules themselves live in
// docs/legal/matlao; a test keeps these sentences and those pages the same.

/** The returns rule in one breath. The sealed-hair part is never left to the linked page alone. */
export function ReturnsPromise() {
  return <><strong>14 days to change your mind.</strong> Hair and beauty items must still be sealed. Wrong, damaged or faulty? You’re covered even after opening. <Link href="/shop/returns/">Returns and refunds</Link></>;
}

/** Above the Pay button: what paying means. */
export function PayingMeans() {
  return <p className="ms-fine shp-paying">Your payment confirms your order. You have 14 days after it arrives to change your mind; hair and beauty items must still be sealed. By paying, you agree to the <Link href="/shop/terms/">Shop terms</Link> and <Link href="/shop/returns/">returns policy</Link>.</p>;
}

/** On a paid order: where to go when something is wrong or no longer wanted. */
export function OrderHelp() {
  return <p className="ms-fine shp-paying">Something wrong, late or not wanted? See <Link href="/shop/returns/">how returns work</Link>, then <Link href="/help/contact/?topic=orders">contact Matlao</Link> with the order number above.</p>;
}

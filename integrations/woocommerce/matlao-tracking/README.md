# Matlao sales tracking for WooCommerce

For a WooCommerce store connected to Matlao in `redirect` mode that pays commission on tracked sales (M-117 addendum, see `docs/API-CONTRACT.md`, "What connected stores pay").

1. In Matlao, Admin › Shop › Connected stores: set the store's terms to "Commission on tracked sales" or "Both", then **Make tracking token**. The token is shown once.
2. Zip this folder and upload it in WordPress › Plugins › Add New › Upload, then activate.
3. WooCommerce › Settings › Advanced › Matlao: the Matlao address, the store key and the token.

What it sends: for an order placed by a buyer who arrived through a Matlao link (within 30 days), the order number, the click id, `paid` or `refunded`, the currency and the goods total after discounts without delivery or tax. Nothing else about the buyer or the order. Failed reports are retried by Action Scheduler (up to six tries).

Tested on a local WordPress + WooCommerce in Docker: `./test-local.sh` repeats it (needs Docker and a built `apps/api`). Seen working on 14 Dec 2026: monthly fee and two clicks taken from the owner wallet, the checkout reported paid (5% of GHS 1,250 = GHS 62.50), the refund credited it back, and an order from a buyer who did not come from Matlao was not reported.

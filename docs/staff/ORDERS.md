# Orders, MoMo and delivery

Open **Admin › Shop**. Orders that wait for you come first, oldest at the top. Open one: its page says what to do now, and under the button what pressing it does.

**Pack only when Matlao says "To send" or "To pack for pickup".** Anything else is not confirmed as paid.

| Matlao says | Do |
| --- | --- |
| Needs a decision | Read the note on the order. See [below](#needs-a-decision) |
| MoMo payment to check | [Check it in Medusa](#check-a-momo-payment) |
| To refund | Refund it in Medusa ([how](RETURNS.md#send-the-money)) |
| To send | Pack it, give it to the rider or take it to the bus station, then press **It has left the shop** |
| To pack for pickup | Put it aside with the order number on it, then press **It is ready to collect** |
| Waiting to be collected | Ask for the order number, hand it over, then press **It was handed over** |
| Waiting for payment | Nothing. It closes by itself if nobody pays |

"Needs a delivery price" belongs to the older WooCommerce shop and does not appear for orders from Medusa.

**Record it once.** If the shop records packing and sending in ERPNext or Medusa, Matlao follows within about ten minutes. If you press the button in Matlao, record it there too: Matlao does not tell Medusa.

## Before a parcel leaves

1. Compare the goods with the order: item, colour, length, number.
2. For hair, check that the pack is sealed.
3. **Take photos** of the goods, the seal and the closed parcel, with the order number in the picture. In a dispute, a point we have no clear record of goes to the buyer.
4. Check the name, phone number, area and address.

## Check a MoMo payment

Members who send proof by 4:00 pm are promised an answer within an hour. Later proof is answered by 9:30 am on the next checking day.

1. On the order, press **Open MoMo payments in Medusa**.
2. Open the screenshot, then the **MoMo account's own statement**. A screenshot can be edited, so it is never enough.
3. Four things must match: the transaction ID, the exact amount, that the money arrived in our account after the order was made, and that it was not used for another order.
4. All match: **Confirm**. Something does not: **Reject**, and write a reason the member can read, such as "We received GHS 200, not GHS 250".

Rejecting cancels the order. If you are not sure, contact the member first. If too little money came, reject it and [send it back](RETURNS.md#send-the-money). A rejected payment has no refund to record in Medusa, so keep the new transaction ID with the order number. On a public holiday nobody is told by itself that checks are closed: tell the members who wait.

The shop team's [full MoMo guide](https://github.com/WB-DevWorld/CETECH_Medusa/blob/main/docs/handover/STAFF-GUIDE-MOMO-AND-DELIVERY.md) has the rarer cases.

## Delivery

The list and the order's page show the promised day of a same-day or next-day delivery: **Due today**, **Due tomorrow** or a date. **Late** means that the day has passed and the parcel is still here: send it first, and [tell the member](#it-will-be-late). The member reads the same day under Orders. The list stays in the order in which people bought, so look through it for what is due today.

If the payment was confirmed a few minutes before the hour in the table, Matlao can show one day too late, because it reads the payment a little later. Then the Delivery Date on the order in ERPNext counts.

No day is shown for a bus station, for an order that was continued after **Needs a decision**, for older orders, or when the shop did not send its closed days. Then read the Delivery Date in ERPNext, or count from the time the payment was confirmed:

| Choice | When it goes |
| --- | --- |
| Same day, Greater Accra | Paid before 3:00 pm: today. If delivery was free: only when paid before 1:00 pm. Otherwise the next working day |
| Next day, Greater Accra | Paid by 5:00 pm: the next working day. Later: one day more |
| Bus station | Take it to the station on the order. The station calls the member with its own fare |
| Pickup | Tell the member with **It is ready to collect**. The desk is closed on Sundays |

- **The member never owes the rider anything.**
- **Bus fare not agreed:** bring the goods back and refund everything, delivery too.
- **Outside Greater Accra, but a Greater Accra choice was made:** call before sending. Offer the bus and refund the difference, or cancel and refund.
- **Nobody home:** call and message, then try once more free. After two tries keep it for 7 days. The member can pay a new delivery, collect it free, or cancel. If they cancel then, refund everything less the courier’s cost of bringing it back.
- **Refused at the door, on time and undamaged:** the same refund. If it is damaged, wrong or late, everything goes back.
- **Our rider was late or did not come:** try again free.

### It will be late

Tell the member as soon as you know, with the new day and the reason. Use the phone number or WhatsApp on the order.

| Then | The member gets |
| --- | --- |
| Cancels before it arrives | Everything back, delivery too |
| Keeps it, 1 or 2 days late | An apology |
| Keeps it, 3 days late or more | The delivery fee back |
| No longer wants it, tells us within 14 days | Free collection and everything back |

## Pickup

Ask for the order number and hand the parcel only to the member or somebody they sent. Let them open it at the desk. If it is wrong or damaged, take it back there and start the refund.

The order's page may show **Kept until** with a date. Never give less than 14 days, and remind the member. After that, the member gets the full price back:

- **Paid by card:** cancel the order in Medusa. If the packing is recorded there, cancel that fulfilment first. Cancelling refunds the money by itself.
- **Paid by MoMo:** [send the money by hand and record it](RETURNS.md#send-the-money) **first**. Only then cancel the fulfilment and the order. Cancelling tells the member that the money was refunded, but moves none.

Matlao sends no reminder and does not cancel by itself: look at **Waiting to be collected** once a week.

## Needs a decision

| The page says | Do |
| --- | --- |
| **Look for a payment in Paystack** | Something sold out while the member paid. Payment there: refund it in Paystack, within 7 days. No payment: nothing is owed |
| **Decide: send it or refund it** | Check in Medusa, and in Paystack, that the money is there and was not refunded, and that the goods are here. Then press **It is paid, continue the order**, or refund it in Medusa ([how](RETURNS.md#send-the-money); for MoMo the money goes first) |

If a press fails and Matlao says it is not certain, load the page again before you press again.

## Members ask for something

**Admin › Shop › What members ask for** adds up requests. One answer goes to everybody who waits. Say "It can be bought now" only when it is in the shop. When goods came more than a day ago and people still wait, the page says so. If they are only not in the shop yet, put them there. If they were sold to others, press **Ask again…**.

## A product must come off sale

**Admin › Shop › Hidden products**: choose it, give a reason, **Hide on Matlao**. It disappears from lists, bags and checkout. Tell the ERPNext team too, because this hides it on Matlao only.

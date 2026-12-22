import { BadRequestException } from '@nestjs/common';

// M-143: who the courier calls and where they go. Asked only for deliveries from a connected
// store, whose price and dispatch are settled at checkout; a pickup needs neither.

/** A Ghana phone number as +233XXXXXXXXX, from 0XXXXXXXXX, 233… or +233…; null when it is not one. */
export function ghanaPhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const digits = value.replace(/[\s().-]/g, '');
  const local = /^(?:\+?233|0)([235]\d{8})$/.exec(digits)?.[1];
  return local ? `+233${local}` : null;
}

export type DeliveryContact = { area: string; phone: string; address: string };

/** Checks the listed area (spelled as the admin listed it), the phone and the address. */
export function parseDeliveryContact(body: Record<string, unknown>, area: string, areas: string[]): DeliveryContact {
  const listed = areas.find((item) => item.toLowerCase() === area.toLowerCase());
  if (!listed) {
    throw new BadRequestException(areas.length
      ? `We don’t deliver to ${area || 'that area'} yet. We deliver to ${areas.join(', ')}. You can also choose pickup.`
      : 'Delivery is not offered right now. Choose pickup.');
  }
  const phone = ghanaPhone(body.phone);
  if (!phone) throw new BadRequestException('Enter a Ghana phone number the courier can call, for example 024 123 4567.');
  const address = typeof body.address === 'string' ? body.address.replace(/\s+/g, ' ').trim() : '';
  if (address.length < 5 || address.length > 200) throw new BadRequestException('Enter the street and house number, or a landmark the courier can find (5 to 200 characters).');
  return { area: listed, phone, address };
}

import { BadRequestException } from '@nestjs/common';

// M-143: who the courier calls and where they go. Asked for deliveries from a connected
// store, whose price and dispatch are settled at checkout; a pickup may leave a number (M-151).

/** A Ghana phone number as +233XXXXXXXXX, from 0XXXXXXXXX, 233… or +233…; null when it is not one. */
export function ghanaPhone(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 40) return null;
  const digits = value.replace(/[\s().-]/g, '');
  const local = /^(?:\+?233|0)([235]\d{8})$/.exec(digits)?.[1];
  return local ? `+233${local}` : null;
}

export type DeliveryContact = { area: string; phone: string; address: string };
const words = (value: unknown) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');

function courierPhone(value: unknown, who: string): string {
  const phone = ghanaPhone(value);
  if (!phone) throw new BadRequestException(`Enter a Ghana phone number ${who} can call, for example 024 123 4567.`);
  return phone;
}

/** Checks the listed area (spelled as the admin listed it), the phone and the address. */
export function parseDeliveryContact(body: Record<string, unknown>, area: string, areas: string[]): DeliveryContact {
  const listed = areas.find((item) => item.toLowerCase() === area.toLowerCase());
  if (!listed) {
    throw new BadRequestException(areas.length
      ? `We don’t deliver to ${area || 'that area'} yet. We deliver to ${areas.join(', ')}. You can also choose pickup.`
      : 'Delivery is not offered right now. Choose pickup.');
  }
  const phone = courierPhone(body.phone, 'the courier');
  const address = words(body.address);
  if (address.length < 5 || address.length > 200) throw new BadRequestException('Enter the street and house number, or a landmark the courier can find (5 to 200 characters).');
  return { area: listed, phone, address };
}

/**
 * M-151: goods sent outside Greater Accra by bus. Any town, the Accra station that sends goods
 * there, and the number the station calls about its own fare.
 */
export function parseStationContact(body: Record<string, unknown>, area: string): DeliveryContact {
  const town = words(area);
  if (town.length < 2 || town.length > 120) throw new BadRequestException('Enter the town the goods are going to.');
  const phone = courierPhone(body.phone, 'the station');
  const address = words(body.address);
  if (address.length < 3 || address.length > 150) throw new BadRequestException('Enter the Accra bus station that sends goods to your town (3 to 150 characters).');
  return { area: town, phone, address };
}

/** M-151: a pickup may give a number, so the shop can confirm on WhatsApp; leaving it empty is fine. */
export function parsePickupPhone(value: unknown): string | null {
  return value === undefined || value === null || (typeof value === 'string' && !value.trim()) ? null : courierPhone(value, 'the shop');
}

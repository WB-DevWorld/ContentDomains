import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { DatabaseService, SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { uuidInput } from '../content/content.policy.js';
import { onlyLooks } from '../content/whatsapp.js';
import { parseDeliveryContact, parseStationContact, type DeliveryContact } from './delivery-contact.js';
import { loadShopSettings } from './shop-settings.js';

// M-243: the delivery addresses a member chose to keep. They only fill in checkout: the order keeps its
// own copy, and the server refuses an order that names a saved address but carries other words.

export const MAX_PLACES = 20;
const NAME_MAX = 40;
type Db = Pick<SqlClient, 'query'>;
type Actor = Pick<ActingAccount, 'identityId' | 'accountId'>;
export type PlaceKind = 'address' | 'station';
export type SavedPlace = { id: string; kind: PlaceKind; name: string; area: string; address: string; phone: string; usual: boolean };

const COLUMNS = 'id,kind,name,area,address,phone,usual';
const words = (value: unknown) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim() : '');

/** The member's own saved addresses, in the order they were saved. Someone who may only look at an organisation's account gets none. */
export async function readPlaces(db: Db, account: Actor): Promise<SavedPlace[]> {
  const { rows } = await db.query<SavedPlace>(`SELECT ${COLUMNS} FROM shop_places WHERE account_id=$1 ORDER BY created_at,id LIMIT ${MAX_PLACES}`, [account.accountId]);
  return rows.length && await onlyLooks(db, account) ? [] : rows;
}

/**
 * Checkout named a saved address. What is being ordered must still be exactly that address, so that a page
 * that is out of date, or an address changed on another device, never sends goods to the wrong place.
 */
export async function assertSavedPlace(db: Db, account: Actor, id: unknown, kind: PlaceKind, contact: DeliveryContact) {
  const place = (await db.query<SavedPlace>(`SELECT ${COLUMNS} FROM shop_places WHERE id=$1 AND account_id=$2`, [uuidInput(id, 'Saved address'), account.accountId])).rows[0];
  if (!place) throw new ConflictException('That saved address was removed. Choose where your order goes.');
  if (place.kind !== kind || place.area !== contact.area || place.address !== contact.address || place.phone !== contact.phone) {
    throw new ConflictException(`Your saved address “${place.name}” was changed. Check where your order goes, then try again.`);
  }
}

export class ShopPlaces {
  constructor(private readonly db: DatabaseService) {}

  /** POST /api/shop/places {kind, name, area, address, phone, usual?}. */
  add(account: ActingAccount, value: unknown) { return this.write(account, null, value); }

  /** PUT /api/shop/places/:id with the same fields. A saved address keeps its kind. */
  change(account: ActingAccount, id: unknown, value: unknown) { return this.write(account, uuidInput(id, 'Saved address'), value); }

  /** DELETE /api/shop/places/:id. Removing one that is already gone is fine. */
  async remove(account: ActingAccount, id: unknown): Promise<{ places: SavedPlace[] }> {
    const wanted = uuidInput(id, 'Saved address');
    await this.mayChange(this.db, account);
    await this.db.query('DELETE FROM shop_places WHERE id=$1 AND account_id=$2', [wanted, account.accountId]);
    return { places: await readPlaces(this.db, account) };
  }

  private async mayChange(db: Db, account: ActingAccount) {
    if (await onlyLooks(db, account)) throw new ForbiddenException('Only an owner or editor can change this account’s saved addresses.');
  }

  private async write(account: ActingAccount, id: string | null, value: unknown): Promise<{ id: string; places: SavedPlace[] }> {
    const body = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
    const kind = body.kind === 'address' || body.kind === 'station' ? body.kind : null;
    if (!kind) throw new BadRequestException('Choose an address or a bus station.');
    const name = words(body.name);
    if (!name || Array.from(name).length > NAME_MAX) throw new BadRequestException(`Give this address a name of up to ${NAME_MAX} characters, such as Home.`);
    if (body.usual !== undefined && typeof body.usual !== 'boolean') throw new BadRequestException('The usual address is either on or off.');
    const { settings } = await loadShopSettings(this.db);
    // The same checks as checkout, so whatever is saved can be ordered to as it is.
    const area = words(body.area);
    const contact = kind === 'station' ? parseStationContact(body, area) : parseDeliveryContact(body, area, settings.deliveryAreas);
    return this.db.transaction(async (client) => {
      await this.mayChange(client, account);
      // The account's row is the lock: two presses at once are counted, and compared, one after the other.
      const owner = (await client.query<{ managed: boolean | null }>('SELECT managed FROM accounts WHERE id=$1 FOR NO KEY UPDATE', [account.accountId])).rows[0];
      if (!owner || owner.managed) throw new ForbiddenException('Curated accounts do not buy from the shop.');
      const all = (await client.query<SavedPlace>(`SELECT ${COLUMNS} FROM shop_places WHERE account_id=$1 ORDER BY created_at,id`, [account.accountId])).rows;
      const before = id ? all.find((place) => place.id === id) : undefined;
      if (id && !before) throw new NotFoundException('This saved address is no longer there.');
      if (before && before.kind !== kind) throw new BadRequestException('A street address can’t become a bus station. Save a new one instead.');
      const others = all.filter((place) => place.id !== id);
      if (!id && others.length >= MAX_PLACES) throw new ConflictException(`You can save up to ${MAX_PLACES} addresses. Remove one to save another.`);
      const sameName = others.find((place) => place.name.toLowerCase() === name.toLowerCase());
      if (sameName) throw new ConflictException(`You already have an address called “${sameName.name}”. Choose another name.`);
      const same = others.find((place) => place.kind === kind && place.area.toLowerCase() === contact.area.toLowerCase() && place.address.toLowerCase() === contact.address.toLowerCase() && place.phone === contact.phone);
      if (same) throw new ConflictException(`This address is already saved as “${same.name}”.`);
      const usual = typeof body.usual === 'boolean' ? body.usual : before?.usual ?? false;
      if (usual) await client.query('UPDATE shop_places SET usual=false,updated_at=now() WHERE account_id=$1 AND kind=$2 AND usual AND id IS DISTINCT FROM $3::uuid', [account.accountId, kind, id]);
      const saved = id ?? randomUUID();
      if (id) await client.query('UPDATE shop_places SET name=$3,area=$4,address=$5,phone=$6,usual=$7,updated_at=now() WHERE id=$1 AND account_id=$2', [id, account.accountId, name, contact.area, contact.address, contact.phone, usual]);
      else await client.query('INSERT INTO shop_places(id,account_id,kind,name,area,address,phone,usual) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [saved, account.accountId, kind, name, contact.area, contact.address, contact.phone, usual]);
      return { id: saved, places: await readPlaces(client, account) };
    });
  }
}

import { BadRequestException, Body, Controller, ForbiddenException, Get, Injectable, Module, Post, Put, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import { AuthModule } from '../auth/auth.module.js';
import { AuthService } from '../auth/auth.service.js';
import { loadSettings } from '../billing/plan-settings.js';
import { pricingFor } from '../billing/pricing.js';
import { loadSalesCountries, saveSalesCountries } from '../billing/sales-countries.js';
import {
  COUNTRY_CODES, countryName, currencyFor, isCountryCode, isTimeZone, loadCountrySettings, parseCountrySettings,
  networkCountry, signupRule, staleRates, type CountrySettings,
} from './country-settings.js';
import { RATE_SOURCE_NAME, runRateCheck, storedRateCheck, waitingRates } from './exchange-rates.js';

type Acting = { identityId: string; accountId: string };

/** Countries and member locale (M-129): Admin › Countries, and each member's country, currency and time zone. */
@Injectable()
export class CountriesService {
  constructor(private readonly db: DatabaseService) {}

  /** Public: every country with its English name, and the currencies Matlao prices in. */
  async list() {
    const settings = await loadCountrySettings(this.db);
    return {
      countries: COUNTRY_CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name, 'en')),
      currencies: settings.currencies,
    };
  }

  /** The member's own country, currency and time zone. An empty currency follows the country. */
  async mine(account: Acting) {
    const [settings, row] = await Promise.all([
      loadCountrySettings(this.db),
      this.db.query<{ country: string | null; country_source: string | null; currency: string | null; time_zone: string | null }>(
        'SELECT country,country_source,currency,time_zone FROM accounts WHERE id=$1', [account.accountId]),
    ]);
    return view(this.db, settings, row.rows[0] ?? { country: null, country_source: null, currency: null, time_zone: null });
  }

  async saveMine(account: Acting, value: unknown) {
    const body = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const country = body.country === null || body.country === '' ? null : body.country;
    if (country !== null && !isCountryCode(country)) throw new BadRequestException('Choose a country from the list.');
    const timeZone = body.timeZone === null || body.timeZone === '' || body.timeZone === undefined ? null : body.timeZone;
    if (timeZone !== null && !isTimeZone(timeZone)) throw new BadRequestException('Choose a time zone from the list.');
    return this.db.transaction(async (client) => {
      const settings = await loadCountrySettings(client);
      const currency = body.currency === null || body.currency === '' || body.currency === undefined ? null : String(body.currency).toUpperCase();
      if (currency !== null && !settings.currencies.includes(currency)) throw new BadRequestException('Choose one of Matlao’s currencies.');
      await requireOwner(client, account);
      const before = (await client.query<{ country: string | null; currency: string | null; time_zone: string | null }>(
        'SELECT country,currency,time_zone FROM accounts WHERE id=$1 FOR UPDATE', [account.accountId])).rows[0];
      // The form sends the country it shows: saving only a currency or time zone doesn't turn a guess into a choice (M-235).
      const saved = await client.query<{ country: string | null; country_source: string | null; currency: string | null; time_zone: string | null }>(
        `UPDATE accounts SET country=$2, country_source=CASE WHEN $2::text IS NULL THEN NULL WHEN country=$2 THEN country_source ELSE 'member' END, currency=$3, time_zone=$4
         WHERE id=$1 RETURNING country,country_source,currency,time_zone`,
        [account.accountId, country, currency, timeZone]);
      await audit(client, account, 'account.locale', account.accountId, { before: before ?? null, after: { country, currency, timeZone } });
      return view(client, settings, saved.rows[0]!);
    });
  }

  /** Admin › Countries: the rules, plus how many members each country has. */
  async admin(account: Acting, globalInviteOnly: boolean, seenIn: string | null = null) {
    await requireAdmin(this.db, account);
    const [settings, counts, unknown] = await Promise.all([
      loadCountrySettings(this.db),
      this.db.query<{ country: string; members: number }>(
        "SELECT country, count(*)::int AS members FROM accounts WHERE kind='personal' AND country IS NOT NULL GROUP BY country ORDER BY members DESC, country LIMIT 300"),
      this.db.query<{ members: number }>("SELECT count(*)::int AS members FROM accounts WHERE kind='personal' AND country IS NULL"),
      ]);
    const updated = (await this.db.query<{ updated_at: Date }>("SELECT updated_at FROM commercial_settings WHERE key='countries'")).rows[0];
    return {
      settings,
      globalInviteOnly,
      countries: COUNTRY_CODES.map((code) => ({ code, name: countryName(code), signup: signupRule(settings, globalInviteOnly, code), currency: currencyFor(settings, code) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
      members: counts.rows.map((row) => ({ code: row.country, name: countryName(row.country), members: row.members })),
      membersWithoutCountry: unknown.rows[0]?.members ?? 0,
      updatedAt: updated?.updated_at ?? null,
      staleRates: staleRates(settings),
      rateCheck: await storedRateCheck(this.db).then((check) => check && { ...check, held: waitingRates(settings, check) }),
      rateSource: RATE_SOURCE_NAME,
      /** What is sold in which country (M-235), saved on its own. */
      sales: await loadSalesCountries(this.db),
      /** The country this admin is seen in, or null: without it, only the members' own countries count. */
      seenIn: seenIn ? { code: seenIn, name: countryName(seenIn) } : null,
    };
  }

  async saveAdmin(account: Acting, value: unknown) {
    const next = parseCountrySettings(value);
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const before = (await client.query<{ value: unknown }>("SELECT value FROM commercial_settings WHERE key='countries' FOR UPDATE")).rows[0]?.value ?? null;
      // Rate dates are the server's (M-214). A rate the page sends as it loaded it was not touched
      // by staff: the server's current rate and date stay, so a page opened before a daily update
      // never puts back an older rate. A rate staff typed, or confirmed as still right, is dated now.
      const current = await loadCountrySettings(client);
      const body = value as Record<string, unknown>;
      const loaded = body.loadedRates && typeof body.loadedRates === 'object' ? body.loadedRates as Record<string, unknown> : null;
      const renew = new Set(Array.isArray(body.renewRates) ? body.renewRates.map(String) : []);
      const now = new Date().toISOString();
      const rates: Record<string, number> = {};
      const rateSetAt: Record<string, string> = {};
      for (const [code, rate] of Object.entries(next.rates)) {
        const untouched = !renew.has(code) && (loaded ? loaded[code] === rate : current.rates[code] === rate);
        if (untouched) {
          // Not touched by staff: the server's rate stands, and one removed meanwhile stays removed.
          if (current.rates[code]) { rates[code] = current.rates[code]!; rateSetAt[code] = current.rateSetAt[code] ?? now; }
        } else { rates[code] = rate; rateSetAt[code] = now; }
      }
      next.rates = rates;
      next.rateSetAt = rateSetAt;
      await client.query(
        `INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('countries',$1::jsonb,$2,now())
         ON CONFLICT (key) DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=now()`,
        [JSON.stringify(next), account.identityId]);
      await audit(client, account, 'admin.country_settings', null, { before, after: next });
      return next;
    });
  }

  /** Plans, promotions and ads for each country (M-235). */
  saveSales(account: Acting, value: unknown) { return saveSalesCountries(this.db, account, value); }

  async checkRates(account: Acting) {
    await requireAdmin(this.db, account);
    await runRateCheck(this.db, { force: true, actor: account.identityId }).catch(() => undefined);
    return storedRateCheck(this.db);
  }
}

async function view(client: Pick<SqlClient, 'query'>, settings: CountrySettings, row: { country: string | null; country_source: string | null; currency: string | null; time_zone: string | null }) {
  const own = row.currency && settings.currencies.includes(row.currency) ? row.currency : null;
  const wanted = own ?? currencyFor(settings, row.country);
  return {
    country: row.country,
    countryName: row.country ? countryName(row.country) : null,
    countrySource: row.country_source,
    /** The member's own choice, or null to follow the country. */
    currency: own,
    /** What plan prices are really shown in: a currency without prices and a rate still shows cedis. */
    shownCurrency: wanted === 'GHS' ? wanted : pricingFor((await loadSettings(client)).plans, settings, wanted).shown,
    timeZone: row.time_zone,
    currencies: settings.currencies,
  };
}

async function requireAdmin(client: Pick<SqlClient, 'query'>, account: Acting) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

async function requireOwner(client: Pick<SqlClient, 'query'>, account: Acting) {
  const role = await client.query("SELECT 1 FROM account_memberships WHERE identity_id=$1 AND account_id=$2 AND role='owner'", [account.identityId, account.accountId]);
  if (!role.rows.length) throw new ForbiddenException('Only the account’s owner can change its country and currency.');
}

async function audit(client: Pick<SqlClient, 'query'>, account: Acting, action: string, resourceId: string | null, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',
    [randomUUID(), account.identityId, account.accountId, action, resourceId, JSON.stringify(metadata)]);
}

@Controller()
export class CountriesController {
  constructor(private readonly countries: CountriesService, private readonly auth: AuthService) {}

  /** The same for everyone; browsers may keep it for an hour. */
  @Get('countries')
  async list(@Res({ passthrough: true }) res: Response) {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return this.countries.list();
  }

  @Get('account/locale')
  async mine(@Req() request: Request) { return this.countries.mine(await this.auth.requireAccount(request)); }

  @Put('account/locale')
  async saveMine(@Req() request: Request, @Body() body: unknown) { return this.countries.saveMine(await this.auth.assertMutation(request), body); }

  @Get('admin/countries')
  async admin(@Req() request: Request) {
    const account = await this.auth.requireFreshAccount(request);
    return this.countries.admin(account, (await this.auth.currentSignupSettings()).inviteOnly, networkCountry(request));
  }

  /** What is sold in each country (M-235). Money, so a recent password. */
  @Put('admin/countries/sales')
  async saveSales(@Req() request: Request, @Body() body: unknown) { return this.countries.saveSales(await this.auth.assertRecentPassword(request), body); }

  /** Changing who can sign up needs a recent password check, like Admin › Invites. */
  @Put('admin/countries')
  async saveAdmin(@Req() request: Request, @Body() body: unknown) { return this.countries.saveAdmin(await this.auth.assertRecentPassword(request), body); }

  /** Reads the day's rates now (M-214). Applies them only when daily updates are on, so it asks for a recent password like saving. */
  @Post('admin/countries/rates/check')
  async checkRates(@Req() request: Request) { return this.countries.checkRates(await this.auth.assertRecentPassword(request)); }
}

@Module({ imports: [AuthModule], controllers: [CountriesController], providers: [CountriesService] })
export class CountriesModule {}

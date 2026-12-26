import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { mergePlaceInto } from './place-merge.js';
import { activateRun, loadPlacesSettings, parsePlacesSettings, PLACE_SOURCES, rollbackRun } from './places-import.js';

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Admin › Places (M-092): import settings, runs, and activate, discard or roll back. Admins only. */
@Injectable()
export class PlacesAdminService {
  constructor(private readonly db: DatabaseService) {}

  async overview(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const settings = await loadPlacesSettings(client);
      const runs = await client.query<{ id: string; status: string; countries: string[]; sources: unknown; counts: unknown; error: string | null; created_at: Date; finished_at: Date | null; decided_at: Date | null }>(
        'SELECT id,status,countries,sources,counts,error,created_at,finished_at,decided_at FROM place_import_runs ORDER BY created_at DESC LIMIT 12');
      const ready = runs.rows.find((run) => run.status === 'ready');
      const sample = ready ? await client.query<{ action: string; data: Record<string, unknown>; before: Record<string, unknown> | null }>(
        `SELECT action,data,before FROM (SELECT action,data,before,row_number() OVER (PARTITION BY action ORDER BY position) AS n
         FROM place_import_changes WHERE run_id=$1) x WHERE n<=15 ORDER BY action`, [ready.id]) : { rows: [] };
      const totals = await client.query<{ country_code: string; total: string; located: string }>(
        `SELECT country_code,count(*)::text AS total,count(latitude)::text AS located FROM places
         WHERE status='approved' AND is_fine GROUP BY country_code ORDER BY count(*) DESC LIMIT 30`);
      const lastActive = runs.rows.find((run) => run.status === 'active');
      return {
        settings,
        catalogue: totals.rows.map((row) => ({ countryCode: row.country_code.trim(), places: Number(row.total), withCoordinates: Number(row.located) })),
        runs: runs.rows.map((run) => ({
          id: run.id, status: run.status, countries: run.countries, sources: run.sources, counts: run.counts, error: run.error,
          createdAt: new Date(run.created_at).toISOString(), finishedAt: run.finished_at ? new Date(run.finished_at).toISOString() : null,
          decidedAt: run.decided_at ? new Date(run.decided_at).toISOString() : null,
          canRollBack: run.id === lastActive?.id,
        })),
        sample: sample.rows.map((row) => ({ action: row.action, name: String(row.data.name ?? row.before?.name ?? ''), parentName: (row.data.parentName ?? row.before?.parentName ?? null) as string | null, country: (row.data.country ?? null) as string | null, fields: Object.keys(row.data).filter((key) => key !== 'mappings') })),
      };
    });
  }

  async saveSettings(account: ActingAccount, value: unknown) {
    const settings = parsePlacesSettings(value);
    if (!settings.countries.length) throw new BadRequestException('Choose at least one country to import.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      await client.query(`INSERT INTO commercial_settings(key,value,updated_by,updated_at) VALUES('places',$1::jsonb,$2,now())
        ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_by=excluded.updated_by,updated_at=now()`, [JSON.stringify(settings), account.identityId]);
      await audit(client, account, 'places.settings_update', null, settings);
      return { settings };
    });
  }

  /** Queues an import now. One run at a time. */
  async requestImport(account: ActingAccount) {
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const busy = await client.query("SELECT 1 FROM place_import_runs WHERE status IN ('running','ready') LIMIT 1");
      if (busy.rows.length) throw new ConflictException('An import is already running or waiting for a decision.');
      const id = await queueRun(client, account.identityId);
      await audit(client, account, 'places.import_requested', id, {});
      return { run: { id, status: 'running' } };
    });
  }

  async decide(account: ActingAccount, idValue: unknown, decision: 'activate' | 'discard' | 'rollback') {
    const id = String(idValue ?? '');
    if (!RUN_ID.test(id)) throw new BadRequestException('Import not found.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const found = await client.query<{ status: string }>('SELECT status FROM place_import_runs WHERE id=$1 FOR UPDATE', [id]);
      const run = found.rows[0];
      if (!run) throw new NotFoundException('Import not found.');
      if (decision === 'activate' || decision === 'discard') {
        if (run.status !== 'ready') throw new ConflictException('Only an import waiting for a decision can be activated or discarded.');
        if (decision === 'activate') await activateRun(client, id, account.identityId);
        else {
          await client.query("UPDATE place_import_runs SET status='discarded',decided_by=$2,decided_at=now() WHERE id=$1", [id, account.identityId]);
          await client.query('DELETE FROM place_import_changes WHERE run_id=$1', [id]);
        }
      } else {
        const last = await client.query<{ id: string }>("SELECT id FROM place_import_runs WHERE status='active' ORDER BY decided_at DESC NULLS LAST LIMIT 1");
        if (run.status !== 'active' || last.rows[0]?.id !== id) throw new ConflictException('Only the most recently activated import can be rolled back.');
        await rollbackRun(client, id, account.identityId);
      }
      await audit(client, account, `places.import_${decision}`, id, {});
      const after = await client.query<{ status: string }>('SELECT status FROM place_import_runs WHERE id=$1', [id]);
      return { run: { id, status: after.rows[0]!.status } };
    });
  }

  /** Possible duplicates in one country (M-102). */
  async duplicates(account: ActingAccount, countryValue: unknown) {
    const countryCode = typeof countryValue === 'string' && /^[A-Za-z]{2}$/.test(countryValue) ? countryValue.toUpperCase() : 'GH';
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      return { countryCode, pairs: await findDuplicatePlaces(client, countryCode) };
    });
  }

  /** Merges one place into another: posts, drafts, offerings, promotions and import mappings move to the kept place (M-102). */
  async merge(account: ActingAccount, fromValue: unknown, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const from = placeIdInput(fromValue);
    const into = placeIdInput(body.intoPlaceId);
    if (from === into) throw new BadRequestException('Choose two different places.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const rows = await client.query<{ id: string; name: string; country_code: string; status: string; is_fine: boolean }>(
        'SELECT id,name,country_code,status,is_fine FROM places WHERE id = ANY($1::uuid[]) FOR UPDATE', [[from, into]]);
      const source = rows.rows.find((row) => row.id === from);
      const target = rows.rows.find((row) => row.id === into);
      if (!source || !target) throw new NotFoundException('Place not found.');
      if (target.status !== 'approved') throw new ConflictException('Keep an approved place.');
      if (!['approved', 'pending'].includes(source.status)) throw new ConflictException('That place was already merged or retired.');
      if (source.country_code !== target.country_code) throw new BadRequestException('Both places must be in the same country.');
      if (source.is_fine && !target.is_fine) throw new BadRequestException('A town or neighbourhood cannot be merged into a whole city or region.');
      const moved = await client.query<{ count: number }>('SELECT count(*)::int AS count FROM posts WHERE place_id=$1', [from]);
      await mergePlaceInto(client, from, into);
      await audit(client, account, 'places.merge', from, { into, fromName: source.name, intoName: target.name, posts: moved.rows[0]?.count ?? 0 });
      return { merged: from, into, posts: moved.rows[0]?.count ?? 0 };
    });
  }

  /**
   * One click for the copies an import made of places on our own list (M-102 follow-up): each
   * imported copy listed as a possible duplicate of a place Matlao reviewed is
   * merged into that place. Pairs of two imported places, or two of our own, are left for staff.
   */
  async mergeImportedCopies(account: ActingAccount, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const countryCode = typeof body.countryCode === 'string' && /^[A-Za-z]{2}$/.test(body.countryCode) ? body.countryCode.toUpperCase() : null;
    if (!countryCode) throw new BadRequestException('Choose a country.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      const pairs = await findDuplicatePlaces(client, countryCode, 5000, true);
      const done = new Set<string>();
      let merged = 0; let posts = 0;
      for (const { places: [a, b] } of pairs) {
        const [copy, kept] = IMPORTED_SOURCES.includes(a.source ?? '') ? [a, b] : [b, a];
        if (done.has(copy.id) || done.has(kept.id)) continue;
        await mergePlaceInto(client, copy.id, kept.id);
        done.add(copy.id); merged++; posts += copy.posts;
      }
      await audit(client, account, 'places.merge_imported_copies', null, { countryCode, merged, posts });
      return { countryCode, merged, posts };
    });
  }

  /** Staff say two places are different, so they stop being listed as duplicates (M-102). */
  async dismissDuplicate(account: ActingAccount, value: unknown) {
    const body = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const [a, b] = [placeIdInput(body.placeId), placeIdInput(body.otherPlaceId)].sort();
    if (a === b) throw new BadRequestException('Choose two different places.');
    return this.db.transaction(async (client) => {
      await requireAdmin(client, account);
      await client.query('INSERT INTO place_duplicate_dismissals(place_a,place_b,dismissed_by) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [a, b, account.identityId]);
      await audit(client, account, 'places.not_duplicate', a, { otherPlaceId: b });
      return { dismissed: [a, b] };
    });
  }
}

/** Creates a run and its worker job. Used by staff and by the weekly check. */
type DuplicateRow = {
  a_id: string; a_name: string; a_parent: string | null; a_region: string | null; a_source: string | null; a_lat: number | null; a_lon: number | null; a_posts: number;
  b_id: string; b_name: string; b_parent: string | null; b_region: string | null; b_source: string | null; b_lat: number | null; b_lon: number | null; b_posts: number;
};
const IMPORTED_SOURCES: string[] = Object.values(PLACE_SOURCES);

/**
 * Possible duplicate places (M-102): approved fine places in one country with the same main name
 * that are either within about 10 km of each other, or, when one has no map position, share the
 * first part of their parent name ("Accra" and "Accra, Greater Accra"). Pairs that involve a place
 * people added or use come first. Pairs staff marked as different places are left out.
 */
export async function findDuplicatePlaces(client: SqlClient, countryCode: string, limit = 40, importedCopiesOnly = false) {
  const rows = await client.query<DuplicateRow>(
    `WITH candidates AS (
       SELECT id,name,parent_name,region_name,source,latitude,longitude,split_part(name_keys,'|',2) AS key,
              lower(btrim(split_part(coalesce(parent_name,''),',',1))) AS parent_key
       FROM places WHERE country_code=$1 AND status='approved' AND is_fine)
     SELECT a.id AS a_id,a.name AS a_name,a.parent_name AS a_parent,a.region_name AS a_region,a.source AS a_source,a.latitude AS a_lat,a.longitude AS a_lon,
            (SELECT count(*)::int FROM posts p WHERE p.place_id=a.id) AS a_posts,
            b.id AS b_id,b.name AS b_name,b.parent_name AS b_parent,b.region_name AS b_region,b.source AS b_source,b.latitude AS b_lat,b.longitude AS b_lon,
            (SELECT count(*)::int FROM posts p WHERE p.place_id=b.id) AS b_posts
     FROM candidates a JOIN candidates b ON b.key=a.key AND a.id<b.id
     WHERE a.key<>''
       AND (CASE WHEN a.latitude IS NULL OR b.latitude IS NULL THEN a.parent_key=b.parent_key
            ELSE abs(a.latitude-b.latitude)<0.09 AND abs(a.longitude-b.longitude)<0.09/greatest(cos(radians(a.latitude)),0.2) END)
       AND NOT EXISTS (SELECT 1 FROM place_duplicate_dismissals d WHERE d.place_a=a.id AND d.place_b=b.id)
       AND (NOT $4::boolean OR (coalesce(a.source,'') = ANY($2::text[])) <> (coalesce(b.source,'') = ANY($2::text[])))
     ORDER BY (coalesce(a.source,'') = ANY($2::text[]) AND coalesce(b.source,'') = ANY($2::text[])),a.name,a.id,b.id
     LIMIT $3`, [countryCode, IMPORTED_SOURCES, limit, importedCopiesOnly]);
  const side = (row: DuplicateRow, p: 'a' | 'b') => ({
    id: row[`${p}_id`], name: row[`${p}_name`], parentName: row[`${p}_parent`], regionName: row[`${p}_region`], source: row[`${p}_source`],
    latitude: row[`${p}_lat`], longitude: row[`${p}_lon`], posts: Number(row[`${p}_posts`] ?? 0),
  });
  return rows.rows.map((row) => ({ places: [side(row, 'a'), side(row, 'b')] as const }));
}

export async function queueRun(client: SqlClient, requestedBy: string | null) {
  const id = randomUUID();
  const settings = await loadPlacesSettings(client);
  await client.query("INSERT INTO place_import_runs(id,status,countries,requested_by) VALUES($1,'running',$2,$3)", [id, settings.countries, requestedBy]);
  await client.query("INSERT INTO jobs(kind,payload) VALUES('places-import',$1::jsonb)", [JSON.stringify({ runId: id })]);
  return id;
}

/** Weekly: a new run when the last one is a week old and nothing is waiting (M-092). */
export async function queueWeeklyPlacesImport(client: SqlClient) {
  const settings = await loadPlacesSettings(client);
  if (!settings.weekly || !settings.countries.length) return null;
  const recent = await client.query(
    `SELECT 1 FROM place_import_runs WHERE status IN ('running','ready')
       OR (status<>'failed' AND created_at>now()-interval '7 days')
       OR (status='failed' AND created_at>now()-interval '1 day') LIMIT 1`);
  if (recent.rows.length) return null;
  return queueRun(client, null);
}

async function requireAdmin(client: SqlClient, account: ActingAccount) {
  const role = await client.query("SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role='admin'", [account.identityId]);
  if (!role.rows.length) throw new ForbiddenException('An operator-assigned Matlao admin role is required.');
}

async function audit(client: SqlClient, account: ActingAccount, action: string, resourceId: string | null, metadata: unknown) {
  await client.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)', [randomUUID(), account.identityId, account.accountId, action, resourceId, JSON.stringify(metadata)]);
}

function placeIdInput(value: unknown) {
  if (typeof value !== 'string' || !RUN_ID.test(value)) throw new BadRequestException('Choose a place.');
  return value.toLowerCase();
}

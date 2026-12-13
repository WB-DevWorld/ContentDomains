import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.js';
import type { SqlClient } from '../database.js';
import type { ActingAccount } from '../content/content.service.js';
import { activateRun, loadPlacesSettings, parsePlacesSettings, rollbackRun } from './places-import.js';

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
}

/** Creates a run and its worker job. Used by staff and by the weekly check. */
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

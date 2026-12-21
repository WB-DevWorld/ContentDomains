import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { Pool } = require('pg');
const connectionString = process.env.DATABASE_URL;
let configuredUser;
try { configuredUser = decodeURIComponent(new URL(connectionString).username); } catch { /* Report no URL contents. */ }
if (configuredUser !== 'matlao_migrator') throw new Error('The migration job requires the distinct matlao_migrator database login.');
const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
const client = await pool.connect();
try {
  const roles = (await client.query(`SELECT rolname,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,rolcanlogin
    FROM pg_roles WHERE rolname IN('matlao_migrator','matlao_runtime')`)).rows;
  const identity = (await client.query("SELECT current_user AS name,session_user AS login,pg_get_userbyid(nspowner) AS owner FROM pg_namespace WHERE nspname='public'")).rows[0];
  const inherited = (await client.query(`SELECT 1 FROM pg_auth_members WHERE member IN
    (SELECT oid FROM pg_roles WHERE rolname IN('matlao_migrator','matlao_runtime')) LIMIT 1`)).rows;
  if (identity?.name !== 'matlao_migrator' || identity.login !== 'matlao_migrator' || identity.owner !== 'matlao_migrator' || roles.length !== 2 || inherited.length ||
      roles.some(role => !role.rolcanlogin || role.rolsuper || role.rolcreatedb || role.rolcreaterole || role.rolreplication || role.rolbypassrls)) {
    throw new Error('Database role isolation is missing. Existing installations require an operator-reviewed role migration.');
  }
  const migration = spawnSync(process.execPath, [fileURLToPath(new URL('../apps/api/dist/migrate.js', import.meta.url))], {
    stdio: 'inherit', env: process.env,
  });
  if (migration.error || migration.status !== 0) throw new Error('Schema migration failed; runtime grants were not applied.');
  await client.query('SELECT pg_advisory_lock(1835627631)');
  try {
    await client.query('BEGIN');
    await client.query(`REVOKE ALL ON SCHEMA public FROM PUBLIC;
      REVOKE ALL ON SCHEMA public FROM matlao_runtime;
      GRANT USAGE ON SCHEMA public TO matlao_runtime;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
      REVOKE ALL ON ALL TABLES IN SCHEMA public FROM matlao_runtime;
      GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public TO matlao_runtime;
      REVOKE INSERT,UPDATE,DELETE ON public.staff_roles,public.schema_migrations FROM matlao_runtime;
      REVOKE UPDATE,DELETE ON public.audit_events FROM matlao_runtime;
      REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
      REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM matlao_runtime;
      GRANT USAGE,SELECT ON ALL SEQUENCES IN SCHEMA public TO matlao_runtime;
      REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;
      REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM matlao_runtime;
      ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
      -- Named read-only helpers the API calls in its queries (M-131). Everything else stays revoked.
      GRANT EXECUTE ON FUNCTION public.matlao_free_service_slots(), public.matlao_service_shown(text,uuid,uuid) TO matlao_runtime;`);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { await client.query('SELECT pg_advisory_unlock(1835627631)'); }
  console.log('Migrations applied; runtime DML granted, staff grants and migration history remain read-only.');
} finally { client.release(); await pool.end(); }

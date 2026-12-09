import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
const client = await pool.connect();
let transaction = false;
try {
  const role = (await client.query(`SELECT current_user AS name,session_user AS login,rolsuper,rolcreatedb,rolcreaterole,rolreplication,rolbypassrls,
    has_schema_privilege(current_user,'public','CREATE') AS schema_create,
    has_database_privilege(current_user,current_database(),'CREATE') AS database_create,
    has_database_privilege(current_user,current_database(),'TEMP') AS temporary_objects,
    pg_has_role(current_user,'matlao_migrator','MEMBER') AS migration_member,
    EXISTS(SELECT 1 FROM pg_auth_members m WHERE m.member=pg_roles.oid) AS role_membership
    FROM pg_roles WHERE rolname=current_user`)).rows[0];
  assert.equal(role.name, 'matlao_runtime');
  assert.equal(role.login, 'matlao_runtime');
  for (const name of ['rolsuper','rolcreatedb','rolcreaterole','rolreplication','rolbypassrls','schema_create','database_create','temporary_objects','migration_member','role_membership']) assert.equal(role[name], false, name + ' must be disabled');
  await client.query('SELECT name,sha256 FROM public.schema_migrations');
  await client.query('SELECT identity_id,role FROM public.staff_roles LIMIT 1');
  const protectedAccess = (await client.query(`SELECT bool_or(has_table_privilege(current_user,table_name,privilege_name)) AS forbidden
    FROM (VALUES ('public.staff_roles'),('public.schema_migrations')) AS protected_tables(table_name)
    CROSS JOIN (VALUES ('INSERT'),('UPDATE'),('DELETE'),('TRUNCATE')) AS permissions(privilege_name)`)).rows[0];
  assert.equal(protectedAccess.forbidden, false, 'Runtime must not write staff grants or migration history');
  const auditAccess = (await client.query(`SELECT bool_or(has_table_privilege(current_user,'public.audit_events',privilege_name)) AS forbidden
    FROM (VALUES ('UPDATE'),('DELETE'),('TRUNCATE')) AS permissions(privilege_name)`)).rows[0];
  assert.equal(auditAccess.forbidden, false, 'Runtime audit access must remain append-only');
  if (process.argv.includes('--startup')) {
    console.log('Database runtime role boundary verified using read-only checks.');
  } else {
  await client.query('BEGIN');
  transaction = true;
  const denied = [
    'CREATE TABLE public.runtime_must_not_create_schema_objects(id integer)',
    "INSERT INTO public.staff_roles(identity_id,role) SELECT NULL::uuid,'admin' WHERE false",
    'UPDATE public.staff_roles SET role=role WHERE false',
    'DELETE FROM public.staff_roles WHERE false',
    "INSERT INTO public.schema_migrations(name,sha256) SELECT 'forged','forged' WHERE false",
    'UPDATE public.schema_migrations SET sha256=sha256 WHERE false',
    'DELETE FROM public.schema_migrations WHERE false',
    'DELETE FROM public.audit_events WHERE false',
    'SET ROLE matlao_migrator',
  ];
  for (const statement of denied) {
    await client.query('SAVEPOINT permission_probe');
    let refused = false;
    try { await client.query(statement); } catch (error) { refused = error.code === '42501'; }
    await client.query('ROLLBACK TO SAVEPOINT permission_probe');
    assert.equal(refused, true, 'The runtime role accepted a protected operation');
  }
  await client.query('ROLLBACK');
  transaction = false;
  console.log('Real PostgreSQL runtime login: ordinary app access allowed; schema creation, staff/migration writes and role escalation denied.');
  }
} finally { if (transaction) await client.query('ROLLBACK').catch(() => {}); client.release(); await pool.end(); }

// New migrations may not hold members up without a stated reason (TD-15).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lockProblems, statements } from '../check-migrations.mjs';

const tables = sql => lockProblems(sql).map(({ table, line }) => `${table}:${line}`);

test('this repository\'s new migrations pass', () => {
  const run = spawnSync(process.execPath, [fileURLToPath(new URL('../check-migrations.mjs', import.meta.url))], { encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
});

test('statements that hold a table with rows are found, each with its line', () => {
  for (const sql of [
    'CREATE INDEX IF NOT EXISTS posts_a ON posts(a)',
    'CREATE UNIQUE INDEX posts_a ON public.posts USING btree (a)',
    'ALTER TABLE posts ADD COLUMN a uuid NOT NULL DEFAULT gen_random_uuid()',
    'ALTER TABLE posts ADD COLUMN b text, ADD COLUMN a bigserial',
    'ALTER TABLE posts ADD COLUMN a text UNIQUE',
    'ALTER TABLE ONLY "posts" ALTER COLUMN a TYPE bigint',
    'ALTER TABLE posts ALTER a SET NOT NULL',
    'ALTER TABLE posts ADD CONSTRAINT c CHECK (a > 0)',
    'ALTER TABLE posts ADD CONSTRAINT c FOREIGN KEY (a) REFERENCES accounts(id)',
    'ALTER TABLE posts ADD CONSTRAINT c UNIQUE (a)',
    'UPDATE posts SET a = 1',
    'DELETE FROM posts',
    'LOCK TABLE posts',
    'TRUNCATE posts',
    'UPDATE posts SET a = (SELECT b FROM accounts WHERE id = 1)',
    'ALTER TABLE posts ADD COLUMN a int NOT NULL DEFAULT 0 CHECK (a >= 0)',
  ]) assert.deepEqual(tables(`-- a note; with a semicolon\nSELECT 'it''s; fine';\n${sql};`), ['posts:3'], sql);
});

test('quick changes, empty new tables and a stated reason pass', () => {
  for (const sql of [
    'ALTER TABLE posts ADD COLUMN IF NOT EXISTS a text',
    'ALTER TABLE posts ADD COLUMN a timestamptz NOT NULL DEFAULT now()',
    'ALTER TABLE posts ADD COLUMN a uuid REFERENCES accounts(id) ON DELETE SET NULL',
    'ALTER TABLE posts ADD CONSTRAINT c CHECK (a > 0) NOT VALID',
    'ALTER TABLE posts DROP CONSTRAINT IF EXISTS c',
    'CREATE TABLE IF NOT EXISTS t (a int); CREATE INDEX t_a ON t(a); ALTER TABLE t ALTER a SET NOT NULL; UPDATE t SET a = 1',
    'UPDATE posts SET a = 1 WHERE b IS NULL',
    'UPDATE posts SET a = (SELECT max(b) FROM accounts) WHERE a IS NULL',
    'CREATE INDEX posts_a ON posts(a) -- lock-ok: a few hundred rows at most\n',
    'CREATE INDEX posts_a ON posts(a); -- lock-ok: a few hundred rows at most\n',
    '-- lock-ok: a few hundred rows at most\nCREATE INDEX posts_a ON posts(a)',
  ]) assert.deepEqual(tables(sql + ';'), [], sql);
  assert.deepEqual(tables('CREATE INDEX a ON posts(a); -- lock-ok:\n'), ['posts:1'], 'a reason is needed');
});

test('a block that runs now is read, a function that runs later is not', () => {
  assert.deepEqual(tables("DO $$\nBEGIN\n  IF true THEN\n    ALTER TABLE posts ALTER a SET NOT NULL;\n  END IF;\nEND $$;"), ['posts:2']);
  assert.deepEqual(tables("CREATE FUNCTION f() RETURNS void LANGUAGE sql AS $body$ UPDATE posts SET a = 1; $body$;"), []);
  assert.equal(statements('SELECT 1; SELECT 2').length, 2);
});

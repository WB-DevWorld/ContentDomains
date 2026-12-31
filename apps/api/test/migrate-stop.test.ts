import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

// migrate.ts runs as soon as it is loaded and needs a real database, so its last step is read here.
test('M-172: a stored value that stops a migration names the migration and its code, never the value', async () => {
  const source = await readFile(new URL('../src/migrate.ts', import.meta.url), 'utf8');
  const stop = source.slice(source.lastIndexOf('} catch(e) {'));
  assert.match(source, /running = name;\s+await whenFree\(name/, 'the name is set before the migration starts');
  assert.match(stop, /startsWith\('22'\)\) throw new Error\('A stored value does not fit the migration '\+running\+' \('\+e\.code\+'\)'\)/);
  assert.match(stop, /delete e\.detail; delete e\.where;/);
});

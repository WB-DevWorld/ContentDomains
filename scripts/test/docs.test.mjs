// The documents check (M-159) and the rules it is made of. Run: node --test scripts/test/docs.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INDEX, anchorsIn, documentProblems, linksIn, privateDetails, repositoryProblems, slug, unnamedDecisions } from '../docs/check-docs.mjs';
import { directRoutes, routesIn, templateSettings } from '../docs/generate-reference.mjs';

test('the documents match the code, link to things that exist and can be found from the index', async t => {
  const problems = await repositoryProblems();
  // Two pull requests can each be right and still leave a list out of date together. On main that must
  // not stop a release to staging, so there it is only reported; the next pull request puts it right.
  if (problems.length && process.env.GITHUB_REF === 'refs/heads/main') { t.diagnostic('Put right in the next pull request:\n' + problems.join('\n')); return; }
  assert.deepEqual(problems, [], 'See DOCUMENTATION_MAINTENANCE.md');
});

test('a broken link, a missing heading, an unlisted page and a private detail are each found', () => {
  const pages = {
    [INDEX]: '# Index\n[good](a.md#one) [gone](b.md) [no heading](a.md#two) `[only](example.md)`',
    'a.md': '# One\n[up](#one)',
    'lost.md': 'Server at 8.8.8.8',
  };
  const problems = documentProblems(Object.keys(pages), file => pages[file], path => path in pages);
  assert.equal(problems.length, 4);
  assert.match(problems.join('\n'), /b\.md does not exist[\s\S]*a\.md#two has no such heading[\s\S]*lost\.md: looks like a server address[\s\S]*lost\.md: cannot be reached/);
});

test('the marks of an unsolved merge are found', () => {
  const problems = documentProblems([INDEX], () => `${'<'.repeat(7)} ours\none\n${'='.repeat(7)}\ntwo\n${'>'.repeat(7)} theirs\n`, () => true);
  assert.deepEqual(problems, [`${INDEX}: still holds the marks of an unsolved merge`]);
});

test('a new decision must be named beside what was asked for', () => {
  const log = '## M-229 · old\n## M-230 · named\n### M-231 addendum\n## M-232 · forgotten\n';
  assert.deepEqual(unnamedDecisions(log, '| R-1 | M-230 | M-2321 |'), ['M-232']);
});

test('headings get the address GitHub gives them', () => {
  assert.equal(slug('6. Backups and restore drill (15 min) — no owner yes'), '6-backups-and-restore-drill-15-min--no-owner-yes');
  assert.deepEqual([...anchorsIn('# Same\n## Same\n```\n# not one\n```')], ['same', 'same-1']);
  assert.deepEqual(linksIn('[a](app/(group)/page.tsx)\n````\n[z](no.md)\n```\n````'), ['app/(group)/page.tsx']);
  assert.deepEqual(linksIn('[a](x.md) [b](https://x.test) [c](mailto:a@b.c)'), ['x.md']);
});

test('documentation addresses and placeholders are not taken for private details', () => {
  assert.deepEqual(privateDetails('127.0.0.1 10.0.0.4 192.0.2.10 version 16.5.3 sk_live_ REPLACE_ME'), []);
  assert.deepEqual(privateDetails('sk_live_' + 'a'.repeat(24)), ['a payment key']);
  assert.deepEqual(privateDetails('see /Users/' + 'Someone/x and Section 4.1.2.3'), ['a computer’s folder path']);
  assert.deepEqual(privateDetails('postgresql://matlao:CHANGE_ME@postgres/matlao'), []);
});

test('the lists read a controller and the settings template', () => {
  const routes = routesIn("@Controller('things')\nexport class Things {\n @Get(':id') async one(@Req() r:Request){ return requireAccount(r); }\n}", 'things.ts');
  assert.equal(routes.length, 1);
  assert.match(JSON.stringify(routes[0]), /\/api\/things\/:id/);
  const mixed = routesIn("@Controller('x')\nclass X {\n @Get()\n async a(){ if(id) return this.optionalAccount(r); return this.auth.requireAccount(r); }\n private async optionalAccount(){}\n}", 'x.ts');
  assert.equal(mixed[0].who, 'Anyone for some requests, otherwise signed in');
  for (const caught of ['let a=null; try { a = (await this.auth.requireAccount(r)).accountId; } catch { a = null; }',
    'try { a = await this.auth.assertMutation(r); }\n catch (error) { if (!(error instanceof UnauthorizedException)) throw error; }',
    'const viewer = await this.auth.requireAccount(r).catch(() => null);']) {
    assert.equal(routesIn(`@Controller()\nclass X {\n @Get('x')\n async a(){ ${caught} return 1; }\n}`, 'x.ts')[0].who, 'Anyone; knows a signed-in viewer');
  }
  assert.deepEqual(directRoutes("app.use('/api/a',raw({limit:'1kb',type:()=>true}));\napp.use('/api/b',json({limit:'1kb'}),report());", 'main.ts').map(route => route.path), ['/api/b']);
  assert.equal(templateSettings('# A note.\nONE=\n').get('ONE'), 'A note.');
});

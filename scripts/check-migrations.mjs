#!/usr/bin/env node
// Refuses a new migration that could hold up members while it runs (TD-15).
//
// A migration runs in one transaction, so every lock it takes is kept until the file is finished.
// On a table that already holds rows, building an index stops writes, and rewriting or checking the
// whole table stops reads too. Tables made in the same file are empty and are not looked at.
//
// When a statement is safe anyway (a small table, a few rows), say why in a comment at that statement:
//   -- lock-ok: staff only, a few hundred rows
//
// It reads the SQL as text, so it finds the usual mistakes and cannot prove a migration is quick.
// Run: node scripts/check-migrations.mjs
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

/** Migrations up to here had been applied before this check existed and can no longer change. */
const LAST_BEFORE_CHECK = 141;
const NAME = String.raw`(?:only\s+)?((?:"?\w+"?\.)?"?\w+"?)`;
const bare = name => name.toLowerCase().replaceAll('"', '').replace(/^public\./, '');

/** One entry a statement: its text without comments and quoted words, its comments and its line. */
export function statements(sql, firstLine = 1) {
  const found = [];
  const token = /--[^\n]*|\/\*[\s\S]*?\*\/|\$(\w*)\$[\s\S]*?\$\1\$|'(?:[^']|'')*'|;|\n|[^-/$';\n]+|[\s\S]/g;
  let text = '', notes = '', bodies = [], line = firstLine, start = 0, ended = 0;
  const finish = () => {
    if (text.trim()) found.push({ text: text.replace(/\s+/g, ' ').trim(), notes, line: start });
    // A DO block runs now, so what is inside it counts. A function's body runs later.
    if (/^\s*do\b/i.test(text)) for (const body of bodies) {
      for (const inner of statements(body.sql, body.line)) found.push({ ...inner, notes: notes + inner.notes });
    }
    text = ''; notes = ''; bodies = []; start = 0;
  };
  for (const [part, tag] of sql.matchAll(token)) {
    if (part === ';') { finish(); ended = line; }
    // A comment on the line where a statement ended is about that statement.
    else if (part.startsWith('--') && !text.trim() && ended === line && found.length) found.at(-1).notes += part;
    else if (part.startsWith('--') || part.startsWith('/*')) { notes += part + '\n'; text += ' '; }
    else {
      if (!start && part.trim()) start = line;
      if (tag !== undefined) { bodies.push({ sql: part.slice(tag.length + 2, -tag.length - 2), line }); text += ' $$ '; }
      else text += part.length > 1 && part.startsWith("'") ? "''" : part;
    }
    line += part.split('\n').length - 1;
  }
  finish();
  return found;
}

/** Splits "ADD COLUMN a …, ADD COLUMN b …" at the commas outside brackets. */
function clauses(text) {
  const parts = ['']; let depth = 0;
  for (const letter of text) {
    if (letter === '(') depth++;
    if (letter === ')') depth--;
    if (letter === ',' && depth === 0) parts.push(''); else parts[parts.length - 1] += letter;
  }
  return parts.map(part => part.trim());
}

/** The text without anything in brackets: a WHERE inside a subquery is not the statement's own. */
const outside = text => { let depth = 0; return [...text].filter(letter => { if (letter === '(') depth++; const keep = depth === 0; if (letter === ')') depth--; return keep; }).join(''); };

function alterProblem(clause) {
  if (/^add constraint\b|^add (check|foreign key|unique|primary key|exclude)\b/i.test(clause)) {
    if (/\busing index\b/i.test(clause)) return null;
    if (/\b(unique|primary key|exclude)\b/i.test(clause)) return 'builds an index while nobody can use the table';
    return /\bnot valid\b/i.test(clause) ? null : 'checks every row while the table is held; add it NOT VALID and validate it in a later migration';
  }
  if (/^add\b/i.test(clause)) {
    if (/\b(small|big)?serial\b|\bgenerated\b/i.test(clause)) return 'writes the whole table again';
    if (/\bdefault\b[^,]*\b(gen_random_uuid|uuid_generate_v4|random|clock_timestamp|timeofday|nextval)\s*\(/i.test(clause)) return 'writes the whole table again for a default that differs for each row';
    if (/\b(unique|primary key)\b/i.test(clause)) return 'builds an index while nobody can use the table';
    if (/\bcheck\s*\(/i.test(clause)) return 'checks every row while the table is held; add the rule apart, NOT VALID';
    return null;
  }
  if (/^alter\b.*\btype\b/i.test(clause)) return 'can write the whole table again';
  if (/^alter\b.*\bset not null\b/i.test(clause)) return 'reads the whole table while nobody can use it';
  if (/^set (logged|unlogged|tablespace|access method)\b/i.test(clause)) return 'writes the whole table again';
  return null;
}

/** What could hold members up in one migration: [{ line, table, problem }]. */
export function lockProblems(sql) {
  const problems = [], fresh = new Set();
  for (const { text, notes, line } of statements(sql)) {
    // Inside a DO block a statement can follow BEGIN, THEN, ELSE or LOOP.
    const body = text.replace(/^(?:.*\b(?:begin|then|else|loop)\s+)(?=(?:alter|create|update|delete|lock|truncate|cluster|reindex)\b)/i, '');
    const created = body.match(new RegExp(String.raw`^create\s+(?:temp(?:orary)?\s+|unlogged\s+)*table\s+(?:if\s+not\s+exists\s+)?${NAME}`, 'i'));
    if (created) { fresh.add(bare(created[1])); continue; }
    const report = (table, problem) => {
      if (fresh.has(bare(table)) || /lock-ok:\s*\S.{9}/.test(notes)) return;
      problems.push({ line, table: bare(table), problem });
    };
    let match;
    if ((match = body.match(new RegExp(String.raw`^create\s+(?:unique\s+)?index\b.*?\son\s+${NAME}`, 'i')))) {
      report(match[1], 'stops every write to the table while the index is built');
    } else if ((match = body.match(new RegExp(String.raw`^alter\s+table\s+(?:if\s+exists\s+)?${NAME}\s+(.*)$`, 'i')))) {
      for (const clause of clauses(match[2])) { const problem = alterProblem(clause); if (problem) report(match[1], problem); }
    } else if ((match = body.match(new RegExp(String.raw`^(?:update|delete\s+from)\s+${NAME}`, 'i')))) {
      if (!/\bwhere\b(?!\s+true\s*$)/i.test(outside(body))) report(match[1], 'changes every row and holds each one until the migration ends');
    } else if ((match = body.match(new RegExp(String.raw`^(?:lock(?:\s+table)?|truncate(?:\s+table)?|cluster|reindex(?:\s+\w+)?|refresh\s+materialized\s+view)\s+${NAME}`, 'i')))) {
      report(match[1], 'holds the whole table');
    }
  }
  return problems;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const folder = fileURLToPath(new URL('../apps/api/migrations/', import.meta.url));
  const files = readdirSync(folder).filter(name => /^\d+.*\.sql$/.test(name) && parseInt(name, 10) > LAST_BEFORE_CHECK).sort();
  let count = 0;
  for (const name of files) for (const { line, table, problem } of lockProblems(readFileSync(path.join(folder, name), 'utf8'))) {
    count++;
    console.error(`${name}:${line} ${table}: ${problem}.`);
  }
  if (count) {
    console.error('\nMembers could wait while this runs. Change it, or say in a comment at the statement why it is safe: -- lock-ok: <reason>. See docs/DATABASE.md.');
    process.exit(1);
  }
  console.log(`Migration locks: ${files.length} new migration(s) checked, nothing found.`);
}

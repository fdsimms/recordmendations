/**
 * Brings the old Recordmendations history (a CSV exported from its Airtable table) into a group of
 * two, once. It only ever mattered to Frankie and Brittany, so it's a script rather than a feature:
 * README.md, "Bringing over the old app", says how to run it on the server. Importing the same file
 * again adds nothing; artwork fills in afterwards on the server's minute job.
 *
 *   node server/scripts/import-airtable.ts export.csv --db /data/recordmendations.db --group "Us" \
 *     --person "Frankie=frankie@example.com" --person "Brittany=brittany@example.com" [--dry-run]
 *
 * --person maps each name in the file's Recommendee column to the email of someone in the group.
 */
import { existsSync, readFileSync } from 'node:fs';
import { openDb } from '../src/db.ts';
import { importAirtable, readAirtableCsv } from '../src/importer.ts';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const file = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const flag = (name: string) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1]] : []));
const groupArg = flag('group')[0];
if (!file || !groupArg) fail('Usage: node server/scripts/import-airtable.ts export.csv --db /data/recordmendations.db --group "Us" --person "Frankie=you@example.com" --person "Brittany=her@example.com" [--dry-run]');

const csv = readFileSync(file, 'utf8');
const { rows, people: names, skipped } = readAirtableCsv(csv);
console.log(`${rows.length} albums in the file${skipped ? ` (${skipped} rows with no title or date left out)` : ''}, for: ${names.join(', ')}`);

// Never a default: a wrong path would quietly make a new, empty database and import into nothing.
const dbPath = flag('db')[0] ?? process.env.DATABASE_PATH;
if (!dbPath || !existsSync(dbPath)) fail(`Say which database to import into: --db /data/recordmendations.db${dbPath ? ` (there's no database at ${dbPath})` : ''}.`);
const db = openDb(dbPath);
const groups = db.prepare('SELECT id, name FROM groups WHERE id = ? OR name = ? COLLATE NOCASE').all(groupArg, groupArg) as { id: string; name: string }[];
if (groups.length === 0) fail(`No group is called or has the id "${groupArg}".`);
if (groups.length > 1) fail(`More than one group is called "${groupArg}". Use its id instead: ${groups.map((g) => g.id).join(', ')}`);
const group = groups[0];

const people: Record<string, string> = {};
for (const pair of flag('person')) {
  const [name, email] = pair.split('=').map((s) => s.trim());
  const user = db.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').get(email ?? '') as { id: string } | undefined;
  if (!name || !user) fail(`No one has signed up with "${email ?? pair}". They need to sign in to the app once first.`);
  people[name] = user.id;
}

const missing = names.filter((n) => !people[n]);
if (missing.length) fail(missing.map((n) => `Add --person "${n}=<their email>" for "${n}" in the file.`).join('\n'));

if (args.includes('--dry-run')) {
  console.log(`Would import into "${group.name}". Run again without --dry-run to do it.`);
  process.exit(0);
}
try {
  const r = importAirtable(db, group.id, csv, people, new Date());
  console.log(`Done: ${r.added} added to "${group.name}", ${r.alreadyThere} already there.`);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}

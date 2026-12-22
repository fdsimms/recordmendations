/**
 * Saves a copy of the database to download (README.md, "Backups"). Copying the file itself could miss
 * the latest changes, which SQLite keeps in the -wal file beside it, so SQLite writes the copy. The
 * app can stay up while it runs.
 *
 *   node server/scripts/backup.ts
 *
 * The database is DATABASE_PATH (set on the Fly machine). The copy goes beside it, as backup.db.
 */
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const from = process.env.DATABASE_PATH;
if (!from || !existsSync(from)) fail(`There's no database at ${from || 'DATABASE_PATH, which is not set'}.`);
const to = join(dirname(from), 'backup.db');
if (existsSync(to)) fail(`${to} is already there. Download it if you need it, delete it, then run this again.`);

const db = new DatabaseSync(from, { readOnly: true });
db.prepare('VACUUM INTO ?').run(to);
db.close();

const copy = new DatabaseSync(to, { readOnly: true });
const { integrity_check: result } = copy.prepare('PRAGMA integrity_check').get() as { integrity_check: string };
const { n } = copy.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
copy.close();
if (result !== 'ok') fail(`The copy at ${to} is damaged: ${result}`);
console.log(`Saved ${to}, with ${n} ${n === 1 ? 'account' : 'accounts'}.`);

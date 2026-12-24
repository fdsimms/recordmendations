/**
 * Acting on reports, from the server (README.md, "Acting on a report"). Each report email starts with
 * the command for it. Nothing changes without --yes: without it, the command says what it would do.
 *
 *   node server/scripts/moderate.ts reports
 *   node server/scripts/moderate.ts remove <report id> [--yes]
 *   node server/scripts/moderate.ts remove-account <report id or email> [--yes]
 *
 * The database is --db, or DATABASE_PATH (set on the Fly machine).
 */
import { existsSync } from 'node:fs';
import { openDb } from '../src/db.ts';
import { displayName } from '../src/views.ts';
import { accountFor, describeRemoval, openReports, removeAccount, removeReported } from '../src/takedown.ts';

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const flagValue = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const dbFlag = flagValue('db');
const words = args.filter((a, i) => !a.startsWith('--') && a !== dbFlag && args[i - 1] !== '--db');
const [command, target] = words;
const yes = args.includes('--yes');
const USAGE = 'Usage: node server/scripts/moderate.ts reports | remove <report id> [--yes] | remove-account <report id or email> [--yes]';

// Never a default: a wrong path would quietly open a new, empty database.
const dbPath = dbFlag ?? process.env.DATABASE_PATH;
if (!dbPath || !existsSync(dbPath)) fail(`Say which database: --db /data/recordmendations.db${dbPath ? ` (there's no database at ${dbPath})` : ''}.`);
const db = openDb(dbPath);
/** What someone typed, on one line: it can't start a line of its own that reads as one of ours. */
const typed = (s: string) => s.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ');

try {
  if (command === 'reports') {
    const open = openReports(db);
    if (!open.length) console.log('No open reports.');
    for (const r of open) {
      console.log(
        [`${r.id}  ${r.createdAt}  ${r.kind}, ${r.reason}${r.group ? ` in ${typed(r.group)}` : ''}`, r.about ? `  About: ${typed(r.about)}` : '  About: an account that no longer exists', r.excerpt ? `  Wrote: ${typed(r.excerpt)}` : '', r.details ? `  Details: ${typed(r.details)}` : '']
          .filter(Boolean)
          .join('\n'),
      );
    }
  } else if (command === 'remove' && target) {
    const what = describeRemoval(db, target);
    if (!yes) console.log(`${what}\nRun again with --yes to do it.`);
    else {
      removeReported(db, target, new Date());
      console.log(`Done. ${what}`);
    }
  } else if (command === 'remove-account' && target) {
    const user = accountFor(db, target);
    const what = `Remove ${displayName(user)} <${user.email}>: their account, and everything they wrote and sent, for everyone. Each club they were in gets a new invite link, and the old one stops working.`;
    if (!yes) console.log(`${what}\nRun again with --yes to do it. It can't be undone.`);
    else {
      removeAccount(db, user, new Date());
      console.log(`Done. Removed ${user.email}.`);
    }
  } else fail(USAGE);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}

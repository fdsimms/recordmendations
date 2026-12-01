import type { DB } from './db.ts';
import type { Mailer } from './mail.ts';
import type { Music } from './music.ts';
import type { Pusher } from './push.ts';

/** Everything a route or job needs from the outside world, so tests can swap each part. */
export interface Ctx {
  db: DB;
  mailer: Mailer;
  pusher: Pusher;
  music: Music;
  /** The web app's address, ending in a slash: links in emails start from it. */
  webUrl: string;
  now: () => Date;
}

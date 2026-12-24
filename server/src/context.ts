import type { DB } from './db.ts';
import type { Mailer } from './mail.ts';
import type { Music } from './music.ts';
import type { Pusher } from './push.ts';
import type { ReviewAccount } from './review.ts';

export interface Signups {
  /** When on, a new email gets a code only with a valid group invite, or when it's in `allowed`. */
  inviteOnly: boolean;
  /** Emails that may sign up without an invite (lowercase): how the first person gets in. */
  allowed: string[];
}

/** Everything a route or job needs from the outside world, so tests can swap each part. */
export interface Ctx {
  db: DB;
  mailer: Mailer;
  pusher: Pusher;
  /** The public half of the VAPID key the web app subscribes with; null when browser notifications aren't set up. */
  vapidPublicKey: string | null;
  music: Music;
  /** The web app's address, ending in a slash: links in emails start from it. */
  webUrl: string;
  /** Who may make an account (auth.ts, `mayRequestCode`). */
  signups: Signups;
  /** The account App Review signs in with (review.ts); null turns it off. */
  review: ReviewAccount | null;
  /** Where a report is emailed (REPORTS_EMAIL); null keeps reports in the database only. */
  reportsTo: string | null;
  /** Running on Fly, whose proxy says who each caller is (clientAddress.ts). */
  onFly: boolean;
  now: () => Date;
}

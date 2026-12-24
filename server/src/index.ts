import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { onFly } from './clientAddress.ts';
import type { Ctx } from './context.ts';
import { openDb } from './db.ts';
import { announce, deliverAllDue } from './drops.ts';
import { colorAlbums } from './albumColoring.ts';
import { enrichAlbums } from './importer.ts';
import { sendNudges } from './nudges.ts';
import { LogMailer, ResendMailer } from './mail.ts';
import { CatalogMusic, SpotifyApi } from './music.ts';
import { ExpoPusher, LogPusher, RoutingPusher, WebPusher } from './push.ts';

const env = process.env;
const dev = env.NODE_ENV !== 'production';
const db = openDb(env.DATABASE_PATH ?? 'recordmendations.db');

if (!dev && !env.REPORTS_EMAIL) console.warn('REPORTS_EMAIL is not set: reports are saved in the database but nobody is emailed about them.');
if (!dev && !env.RESEND_API_KEY) console.warn('RESEND_API_KEY is not set: sign-in codes are only printed in these logs, nobody gets an email.');

// Browser notifications need a VAPID key pair (README.md, "Notifications in the browser"); without one
// the web app doesn't offer them.
const vapid =
  env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
    ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT ?? env.WEB_URL ?? 'https://recordmendations.com/' }
    : null;

// App Review's account (review.ts): both settings or neither.
const reviewEmail = env.REVIEW_EMAIL?.trim().toLowerCase();
const reviewCode = env.REVIEW_CODE?.trim();
if (!!reviewEmail !== !!reviewCode) console.warn('REVIEW_EMAIL and REVIEW_CODE go together: the review account is off until both are set.');
if (reviewCode && !/^\d{6}$/.test(reviewCode)) console.warn('REVIEW_CODE must be six digits: the review account is off.');
const reviewAccount = reviewEmail && reviewCode && /^\d{6}$/.test(reviewCode) ? { email: reviewEmail, code: reviewCode } : null;

const ctx: Ctx = {
  db,
  mailer: env.RESEND_API_KEY ? new ResendMailer(env.RESEND_API_KEY, env.MAIL_FROM ?? 'Recordmendations <hello@recordmendations.com>') : new LogMailer(),
  pusher: dev && !env.EXPO_PUSH ? new LogPusher() : new RoutingPusher(new ExpoPusher(env.EXPO_ACCESS_TOKEN), vapid && new WebPusher(vapid)),
  vapidPublicKey: vapid?.publicKey ?? null,
  music: new CatalogMusic({
    spotify: env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET ? new SpotifyApi(env.SPOTIFY_CLIENT_ID, env.SPOTIFY_CLIENT_SECRET) : null,
  }),
  signups: {
    inviteOnly: env.SIGNUPS === 'invite',
    allowed: (env.SIGNUP_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
  },
  review: reviewAccount,
  reportsTo: env.REPORTS_EMAIL?.trim() || null,
  onFly: onFly(env),
  webUrl: (env.WEB_URL ?? 'http://localhost:8081/').replace(/\/?$/, '/'),
  now: () => new Date(),
};

// The minute job: today's drops for everyone whose drop hour has come, the evening reminders that a
// pick is due (nudges.ts), then a few imported albums' artwork. Fly suspends the machine when nobody's using it, and a suspended machine runs no timers,
// so every request also runs the job if it's due, and a scheduled workflow wakes it each hour.
let lastTick = 0;
let ticking = false;
async function tick() {
  if (ticking || Date.now() - lastTick < 55_000) return;
  ticking = true;
  lastTick = Date.now();
  try {
    await announce(ctx, deliverAllDue(db, ctx.now()));
    await sendNudges(ctx, ctx.now());
    await enrichAlbums(ctx);
    await colorAlbums(ctx);
  } catch (e) {
    console.error('tick failed', e);
  } finally {
    ticking = false;
  }
}
setInterval(tick, 60_000);
void tick();

const api = createApp(ctx, { origins: (env.WEB_ORIGINS ?? 'https://recordmendations.com,https://www.recordmendations.com').split(',') });
const port = Number(env.PORT ?? 8787);
serve({
  port,
  fetch: (req, ...rest) => {
    void tick();
    return api.fetch(req, ...rest);
  },
});
console.log(`Recordmendations API on :${port}${dev ? ' (emails and notifications are printed, not sent)' : ''}`);

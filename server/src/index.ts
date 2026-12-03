import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import type { Ctx } from './context.ts';
import { openDb } from './db.ts';
import { announce, deliverAllDue } from './drops.ts';
import { enrichAlbums } from './importer.ts';
import { sendNudges } from './nudges.ts';
import { LogMailer, ResendMailer } from './mail.ts';
import { CatalogMusic, SpotifyApi } from './music.ts';
import { ExpoPusher, LogPusher } from './push.ts';

const env = process.env;
const dev = env.NODE_ENV !== 'production';
const db = openDb(env.DATABASE_PATH ?? 'recordmendations.db');

if (!dev && !env.RESEND_API_KEY) console.warn('RESEND_API_KEY is not set: sign-in codes are only printed in these logs, nobody gets an email.');

const ctx: Ctx = {
  db,
  mailer: env.RESEND_API_KEY ? new ResendMailer(env.RESEND_API_KEY, env.MAIL_FROM ?? 'Recordmendations <hello@recordmendations.com>') : new LogMailer(),
  pusher: dev && !env.EXPO_PUSH ? new LogPusher() : new ExpoPusher(env.EXPO_ACCESS_TOKEN),
  music: new CatalogMusic({
    spotify: env.SPOTIFY_CLIENT_ID && env.SPOTIFY_CLIENT_SECRET ? new SpotifyApi(env.SPOTIFY_CLIENT_ID, env.SPOTIFY_CLIENT_SECRET) : null,
  }),
  signups: {
    inviteOnly: env.SIGNUPS === 'invite',
    allowed: (env.SIGNUP_EMAILS ?? '').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
  },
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

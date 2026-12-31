import { Hono, type Context } from 'hono';
import { cors } from 'hono/cors';
import { callerNetwork } from './clientAddress.ts';
import type { Ctx } from './context.ts';
import { tx } from './db.ts';
import { HttpError } from './errors.ts';
import { CODE_MINUTES, endSession, issueCode, makeStatusKey, mayRequestCode, normalizeEmail, revokeStatusKey, userForSession, userForStatusKey, verifyCode, verifyToken, type UserRow } from './auth.ts';
import * as act from './actions.ts';
import { blockedPeople, blockUser, groupReports, reportContent, resolveReport, unblockUser, type ReportInput } from './moderation.ts';
import { friendsListening, personListening, saveListening } from './listening.ts';
import { groupProfile, personProfile } from './profiles.ts';
import * as views from './views.ts';
import { statusView } from './status.ts';
import { recTranscript } from './transcripts.ts';
import { followedEpisode, followedShows, followShow, openFollow, unfollowShow } from './follows.ts';
import { readBody } from './readBody.ts';
import { addAlbumLink, albumRow, cachedAlbum, getAlbum, saveAlbum } from './albums.ts';
import { colorAlbum } from './albumColoring.ts';
import { announce, deliverDue, deliverForRec } from './drops.ts';
import { queuedNote } from './queued.ts';
import { isReviewEmail, reviewSignIn } from './review.ts';
import { allowCode, RecentTimes } from './signInLimits.ts';
import { layout } from './mail.ts';
import { parseMusicLink, webItemKey } from '../../shared/links.ts';
import type { Album } from '../../shared/types.ts';

/** `incoming` is Node's own request, which @hono/node-server passes along; a request made in a test may have none. */
type Env = { Variables: { user: UserRow; session: string }; Bindings: { incoming?: { socket: { remoteAddress?: string } } } };

export function createApp(ctx: Ctx, opts: { origins?: string[] } = {}) {
  const { db } = ctx;
  const app = new Hono<Env>();

  // Episodes saved before the Pocket Casts lookup existed, or before Pocket Casts had them, get their link
  // as someone opens them. Each is tried at most once an hour, so a busy screen doesn't repeat the lookup.
  const pocketCastsTried = new Map<string, number>();
  async function fillPocketCasts(albums: Album[]) {
    const due = albums.filter((a) => a.kind === 'episode' && a.showId && !a.links.pocketCasts && ctx.now().getTime() - (pocketCastsTried.get(a.id) ?? 0) > 3_600_000);
    if (pocketCastsTried.size > 1000) pocketCastsTried.clear();
    await Promise.all(
      due.map(async (a) => {
        pocketCastsTried.set(a.id, ctx.now().getTime());
        const url = await ctx.music.pocketCastsLink(a);
        if (!url) return;
        addAlbumLink(db, a.id, 'pocketCasts', url);
        a.links = { ...a.links, pocketCasts: url };
      }),
    );
  }

  app.use(
    '*',
    cors({
      origin: (origin) => (!origin || (opts.origins ?? []).includes(origin) || /^http:\/\/localhost:\d+$/.test(origin) ? origin : null),
      allowHeaders: ['Authorization', 'Content-Type'],
      allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
      maxAge: 86400,
    }),
  );

  const UNREADABLE = "The request couldn't be read. Try again.";
  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400);
    if (err instanceof SyntaxError) return c.json({ error: UNREADABLE }, 400);
    console.error(err);
    return c.json({ error: 'Something went wrong on our side. Try again in a minute.' }, 500);
  });

  // Every route that takes a body reads it with this, which keeps to a size limit (readBody.ts).
  const body = async (c: Context) => {
    const text = await readBody(c.req.raw);
    const parsed: unknown = text ? JSON.parse(text) : {};
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new HttpError(400, UNREADABLE);
    return parsed as Record<string, unknown>;
  };

  app.get('/health', (c) => c.json({ ok: true }));

  // ==== Signing in ====

  const recent = new RecentTimes();
  const caller = (c: Context<Env>) => callerNetwork(c.req.header('Fly-Client-IP'), c.env?.incoming?.socket.remoteAddress, ctx.onFly);

  app.post('/auth/code', async (c) => {
    const b = await body(c);
    const email = normalizeEmail(b.email);
    // App Review's account has a fixed code and gets no email (review.ts).
    if (isReviewEmail(ctx.review, email)) return c.json({ ok: true });
    allowCode(recent, { email, caller: caller(c), ...mayRequestCode(db, ctx.signups, email, b.invite) }, ctx.now());
    const { code, token } = issueCode(db, email, ctx.now());
    // The email can open in another browser (a mail app's own), which never saw the invite they came from.
    const invite = act.liveInviteCode(db, b.invite);
    const link = `${ctx.webUrl}signin?token=${encodeURIComponent(token)}${invite ? `&invite=${invite}` : ''}`;
    await ctx.mailer.send({
      to: email,
      subject: `${code} is your Recordmendations code`,
      text: `Your code is ${code}. Type it into Recordmendations to sign in.\n\nOr open this link: ${link}\n\nIt works for ${CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
      html: layout({
        heading: `Your code is ${code}`,
        lines: ['Type it into Recordmendations to sign in, or tap the button.'],
        button: { label: 'Sign in', url: link },
        footer: `It works for ${CODE_MINUTES} minutes. If you didn't ask for it, you can ignore this email.`,
      }),
    });
    return c.json({ ok: true });
  });

  app.post('/auth/verify', async (c) => {
    const b = await body(c);
    const review = b.token ? null : await reviewSignIn(ctx, String(b.email ?? '').trim().toLowerCase(), b.code, b.timeZone, recent, caller(c));
    if (review) return c.json({ session: review.session, me: views.meView(review.user) });
    const { session, user } = b.token ? verifyToken(db, b.token, ctx.now(), b.timeZone) : verifyCode(db, b.email, b.code, ctx.now(), b.timeZone);
    return c.json({ session, me: views.meView(user) });
  });

  // ==== Status, for another app ====

  // Opened by a status key (Settings), which opens this route and nothing else, so the other app
  // never holds a session that could send albums or write reviews.
  app.get('/status', (c) => {
    const user = userForStatusKey(db, c.req.header('Authorization')?.replace(/^Bearer\s+/i, ''));
    if (!user) return c.json({ error: 'That key was refused. Make a new one in Recordmendations Settings.' }, 401);
    return c.json(statusView(db, user, ctx.now()));
  });

  // ==== An invite, before signing in ====

  app.get('/invites/:code/club', (c) => c.json(act.inviteClub(db, c.req.param('code'))));

  // Everything below needs a session.
  app.use('*', async (c, next) => {
    const session = c.req.header('Authorization')?.replace(/^Bearer\s+/i, '');
    const user = userForSession(db, session, ctx.now());
    if (!user) return c.json({ error: 'Sign in again to continue.' }, 401);
    c.set('user', user);
    c.set('session', session!);
    await next();
  });

  app.post('/auth/signout', async (c) => {
    const b = await body(c);
    if (typeof b.pushToken === 'string') act.removePushToken(db, c.get('user'), b.pushToken);
    endSession(db, c.get('session'));
    return c.json({ ok: true });
  });
  app.post('/auth/signout-others', async (c) => c.json(act.signOutOthers(db, c.get('user'), c.get('session'), (await body(c)).pushToken, ctx.now())));

  // ==== You ====

  app.get('/me', (c) => c.json(views.meView(c.get('user'))));
  app.patch('/me', async (c) => c.json(views.meView(act.updateMe(db, c.get('user'), await body(c), ctx.now()))));
  app.delete('/me', (c) => {
    act.deleteAccount(db, c.get('user'));
    return c.json({ ok: true });
  });
  app.post('/me/status-key', (c) => c.json({ key: makeStatusKey(db, c.get('user').id) }));
  app.delete('/me/status-key', (c) => {
    revokeStatusKey(db, c.get('user').id);
    return c.json({ ok: true });
  });
  app.get('/push/web-key', (c) => c.json({ key: ctx.vapidPublicKey }));
  app.put('/me/listening', async (c) => {
    saveListening(db, c.get('user'), (await body(c)).albums, ctx.now());
    return c.json({ ok: true });
  });
  app.get('/me/blocks', (c) => c.json(blockedPeople(db, c.get('user').id)));
  app.put('/blocks/:userId', (c) => {
    blockUser(db, c.get('user'), c.req.param('userId'), ctx.now());
    return c.json(blockedPeople(db, c.get('user').id));
  });
  app.delete('/blocks/:userId', (c) => {
    unblockUser(db, c.get('user'), c.req.param('userId'));
    return c.json(blockedPeople(db, c.get('user').id));
  });
  app.post('/reports', async (c) => {
    reportContent(ctx, c.get('user'), await body(c));
    return c.json({ ok: true });
  });
  app.post('/push-tokens', async (c) => {
    act.addPushToken(db, c.get('user'), (await body(c)).token, ctx.now());
    return c.json({ ok: true });
  });

  // ==== Groups ====

  app.get('/groups', (c) => c.json(views.groupsFor(db, c.get('user').id)));
  app.post('/groups', async (c) => {
    const id = act.createGroup(db, c.get('user'), (await body(c)).name, ctx.now());
    return c.json(views.groupsFor(db, c.get('user').id).find((g) => g.id === id));
  });
  app.patch('/groups/:id', async (c) => {
    const b = await body(c);
    // A body with a color changes the color; one without changes the name, as it always did.
    // Both or neither, so a refused name doesn't leave the new color behind.
    tx(db, () => {
      if ('color' in b) act.setGroupColor(db, c.get('user'), c.req.param('id'), b.color);
      if ('name' in b || !('color' in b)) act.renameGroup(db, c.get('user'), c.req.param('id'), b.name);
    });
    return c.json({ ok: true });
  });
  app.patch('/groups/:id/settings', async (c) => {
    const user = c.get('user');
    const changes = await body(c);
    // All of them or none: one refused leaves the others as they were.
    tx(db, () => act.updateGroupSettings(db, user, c.req.param('id'), changes));
    return c.json(views.groupsFor(db, user.id).find((g) => g.id === c.req.param('id')));
  });
  app.post('/groups/:id/invite', (c) => {
    act.resetInvite(db, c.get('user'), c.req.param('id'));
    return c.json(views.groupsFor(db, c.get('user').id).find((g) => g.id === c.req.param('id')));
  });
  app.get('/groups/:id/reports', (c) => c.json(groupReports(db, c.get('user'), c.req.param('id'))));
  app.post('/groups/:id/reports/:reportId/resolve', (c) => {
    resolveReport(db, c.get('user'), c.req.param('id'), c.req.param('reportId'), ctx.now());
    return c.json(groupReports(db, c.get('user'), c.req.param('id')));
  });
  app.delete('/groups/:id/members/:userId', (c) => {
    act.removeMember(db, c.get('user'), c.req.param('id'), c.req.param('userId'), ctx.now());
    return c.json({ ok: true });
  });
  app.put('/groups/:id/admins/:userId', async (c) => {
    const user = c.get('user');
    act.setAdmin(db, user, c.req.param('id'), c.req.param('userId'), (await body(c)).admin);
    return c.json(views.groupsFor(db, user.id).find((g) => g.id === c.req.param('id')));
  });
  app.put('/groups/:id/queue', async (c) => {
    act.reorderQueue(db, c.get('user'), c.req.param('id'), (await body(c)).order);
    return c.json({ ok: true });
  });
  app.get('/invites/:code', (c) => c.json(act.invitePreview(db, c.req.param('code'))));
  app.post('/invites/:code/join', async (c) => {
    const user = c.get('user');
    const { groupId, joined } = act.joinGroup(db, user, c.req.param('code'), ctx.now());
    // Someone may already have an album waiting for the group's newcomer.
    const fresh = deliverDue(db, groupId, user, ctx.now(), { justJoined: joined });
    if (fresh) await announce(ctx, [fresh], user.id);
    return c.json({ groupId });
  });
  // ==== Albums ====

  app.get('/albums/search', async (c) => c.json(await ctx.music.search(c.req.query('q') ?? '')));
  app.get('/podcasts/search', async (c) => c.json(await ctx.music.searchPodcasts(c.req.query('q') ?? '')));
  app.get('/podcasts/:showId/episodes', async (c) => c.json(await ctx.music.showEpisodes(c.req.param('showId'))));
  app.get('/follows', async (c) => c.json(await followedShows(ctx, c.get('user').id)));
  app.post('/follows', async (c) => c.json(await followShow(ctx, c.get('user').id, await body(c))));
  app.post('/follows/:id/open', async (c) => c.json(await openFollow(ctx, c.get('user').id, c.req.param('id'))));
  app.delete('/follows/:id', (c) => {
    unfollowShow(db, c.get('user').id, c.req.param('id'));
    return c.json({ ok: true });
  });
  app.get('/albums/:id', (c) => {
    if (!albumRow(db, c.req.param('id'))) throw new HttpError(404, "That album couldn't be found. Search for it again.");
    return c.json(getAlbum(db, c.req.param('id')));
  });
  app.post('/albums/resolve', async (c) => {
    const b = await body(c);
    if (b.followId) {
      const id = saveAlbum(db, await followedEpisode(ctx, c.get('user').id, String(b.followId), String(b.guid)), ctx.now());
      void colorAlbum(ctx, id);
      return c.json(getAlbum(db, id));
    }
    const appleId = b.appleId ? String(b.appleId) : undefined;
    const episodeId = b.episodeId ? String(b.episodeId) : undefined;
    const showId = b.showId ? String(b.showId) : undefined;
    const url = b.url ? String(b.url) : undefined;
    const parsed = url ? parseMusicLink(url) : null;
    const cached = cachedAlbum(db, {
      appleId: appleId ?? (parsed?.service === 'appleMusic' && parsed.kind === 'album' ? parsed.id : null),
      spotifyId: parsed?.service === 'spotify' && (parsed.kind === 'album' || parsed.kind === 'episode') ? parsed.id : null,
      appleEpisodeId: episodeId ?? (parsed?.service === 'applePodcasts' && parsed.kind === 'episode' ? parsed.id : null),
      externalKey: parsed ? webItemKey(parsed) : null,
    });
    if (cached) {
      // Pocket Casts can lag a new episode by a while, so an episode saved without its link tries again.
      if (cached.kind === 'episode' && !cached.links.pocketCasts) {
        const url = await ctx.music.pocketCastsLink(cached);
        if (url) {
          addAlbumLink(db, cached.id, 'pocketCasts', url);
          return c.json(getAlbum(db, cached.id));
        }
      }
      return c.json(cached);
    }
    const resolved = await ctx.music.resolve({ appleId, url, episodeId, showId });
    const id = saveAlbum(db, resolved, ctx.now());
    // Not waited for: the album is sent now, and its colors are there by the time anyone opens it.
    void colorAlbum(ctx, id);
    return c.json(getAlbum(db, id));
  });

  // ==== Today, the queue, history ====

  app.get('/today', async (c) => {
    const user = c.get('user');
    const fresh = views.groupsFor(db, user.id).map((g) => deliverDue(db, g.id, user, ctx.now())).filter((id): id is string => !!id);
    if (fresh.length) await announce(ctx, fresh, user.id);
    const view = views.todayView(db, user, ctx.now());
    await fillPocketCasts(view.groups.flatMap((g) => [...(g.today ? [g.today.album] : []), ...g.earlier.map((d) => d.album)]));
    return c.json(view);
  });
  app.post('/activity/seen', (c) => {
    act.markActivitySeen(db, c.get('user'), ctx.now());
    return c.json({ ok: true });
  });
  app.get('/people/:id/profile', (c) => c.json(personProfile(db, c.get('user').id, c.req.param('id'))));
  app.get('/people/:id/listening', (c) => c.json(personListening(db, c.get('user').id, c.req.param('id'), ctx.now())));
  app.get('/listening', (c) => c.json(friendsListening(db, c.get('user').id, c.req.query('groupId'), ctx.now())));
  app.get('/groups/:id/profile', (c) => c.json(groupProfile(db, c.get('user').id, c.req.param('id'))));
  app.get('/queue', (c) => c.json(views.queueView(db, c.get('user').id, ctx.now())));
  app.get('/history', (c) => c.json(views.historyView(db, c.get('user').id, { groupId: c.req.query('groupId'), personId: c.req.query('personId') })));

  app.post('/recs', async (c) => {
    const { id, replaced } = act.addRec(db, c.get('user'), await body(c), ctx.now());
    // Someone with nothing yet today gets their next album now (during their drop window). That may
    // be someone else's whose turn it is, so "delivered now" means this album went out.
    const fresh = deliverForRec(db, id, ctx.now());
    if (fresh.length) await announce(ctx, fresh);
    const deliveredNow = !!db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ?').get(id);
    return c.json({ id, deliveredNow, replaced, queuedNote: deliveredNow ? undefined : queuedNote(db, c.get('user'), id, ctx.now()) });
  });
  app.get('/recs/:id', async (c) => {
    const detail = views.recDetail(db, c.req.param('id'), c.get('user').id, ctx.now());
    await fillPocketCasts([detail.album]);
    return c.json(detail);
  });
  app.patch('/recs/:id', async (c) => {
    const id = c.req.param('id');
    const b = await body(c);
    act.editRec(db, c.get('user'), id, b);
    // Someone it's newly for may have nothing yet today, as when it's lined up.
    const fresh = 'toUserId' in b ? deliverForRec(db, id, ctx.now()) : [];
    if (fresh.length) await announce(ctx, fresh);
    return c.json({ ok: true, deliveredNow: fresh.length > 0 && !!db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ?').get(id) });
  });
  app.delete('/recs/:id', (c) => {
    act.removeRec(db, c.get('user'), c.req.param('id'), ctx.now());
    return c.json({ ok: true });
  });
  app.post('/recs/:id/played', async (c) => c.json({ marked: await act.playedRec(ctx, c.get('user'), c.req.param('id')) }));
  app.post('/recs/:id/read', (c) => {
    act.markRead(db, c.get('user'), c.req.param('id'), ctx.now());
    return c.json({ ok: true });
  });
  app.get('/recs/:id/transcript', async (c) => c.json(await recTranscript(ctx, c.get('user'), c.req.param('id'))));
  app.post('/recs/:id/comments', async (c) => {
    const b = await body(c);
    await act.addComment(ctx, c.get('user'), c.req.param('id'), b.body, b.moment);
    return c.json(views.recDetail(db, c.req.param('id'), c.get('user').id, ctx.now()));
  });
  app.delete('/comments/:id', (c) => {
    act.deleteComment(db, c.get('user'), c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/deliveries/:id/open', (c) => {
    act.openDelivery(db, c.get('user'), c.req.param('id'), ctx.now());
    return c.json({ ok: true });
  });
  app.patch('/deliveries/:id', async (c) => {
    const user = c.get('user');
    await act.reviewDelivery(ctx, user, c.req.param('id'), await body(c));
    return c.json(views.deliveryView(db, views.deliveryRow(db, c.req.param('id'))!));
  });

  return app;
}

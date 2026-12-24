import { describe, expect, it } from 'vitest';
import type { StatusView } from '../../shared/types.ts';
import { setup } from './helpers.ts';

async function keyFor(t: ReturnType<typeof setup>, session: string) {
  return (await t.call('POST', '/me/status-key', session)).body.key as string;
}

const status = async (t: ReturnType<typeof setup>, key: string) => (await t.call('GET', '/status', key)).body as StatusView;

describe('GET /status', () => {
  it('needs the status key, and a session does not open it', async () => {
    const t = setup();
    const a = await t.person('Ana');
    expect((await t.call('GET', '/status', undefined)).status).toBe(401);
    expect((await t.call('GET', '/status', a.session)).status).toBe(401);
    const key = await keyFor(t, a.session);
    expect((await t.call('GET', '/status', key)).status).toBe(200);
    // The key opens that one route and nothing else.
    expect((await t.call('GET', '/today', key)).status).toBe(401);
  });

  it('stops working once the key is revoked or replaced', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const first = await keyFor(t, a.session);
    const second = await keyFor(t, a.session);
    expect((await t.call('GET', '/status', first)).status).toBe(401);
    expect((await t.call('GET', '/status', second)).status).toBe(200);
    await t.call('DELETE', '/me/status-key', a.session);
    expect((await t.call('GET', '/status', second)).status).toBe(401);
  });

  it("shows today's album once it has arrived and whether it's answered, never one still lined up", async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben', { wrapPicks: false });
    const g = await t.group('Us', [a, b]);
    const key = await keyFor(t, b.session);
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    // Lined up, not arrived: nothing about it.
    let s = await status(t, key);
    expect(s.groups[0].today).toBeNull();
    t.clock.set('2026-12-01T13:00:00Z');
    await t.call('GET', '/today', b.session);
    s = await status(t, key);
    expect(s.groups[0].today).toMatchObject({ title: 'In Rainbows', from: 'Ana', done: false });
    // Opens in their own service: a search on Spotify here, since the fake catalog has no Spotify match.
    expect(s.groups[0].today?.url).toBe('https://open.spotify.com/search/Radiohead%20In%20Rainbows');
    await t.call('PATCH', '/me', b.session, { service: 'appleMusic' });
    s = await status(t, key);
    expect(s.groups[0].today?.url).toBe('https://music.apple.com/us/album/x/1000');
    const today = (await t.call('GET', '/today', b.session)).body as { groups: { today: { id: string } }[] };
    await t.call('PATCH', `/deliveries/${today.groups[0].today.id}`, b.session, { rating: 4, submit: true });
    s = await status(t, key);
    expect(s.groups[0].today?.done).toBe(true);
  });

  it("says a pick is theirs when nothing is lined up, and stops once something is", async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    const key = await keyFor(t, a.session);
    t.clock.set('2026-12-01T03:00:00Z'); // 10 PM the night before in New York: an album sent now waits for the morning
    let s = await status(t, key);
    expect(s.groups[0].pick).toMatchObject({ forName: 'Ben', club: false });
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    s = await status(t, key);
    expect(s.groups[0].pick).toBeNull();
  });
});

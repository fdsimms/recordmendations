import { describe, expect, it } from 'vitest';
import { LISTENING_FRESH_DAYS } from '../../shared/appleMusic.ts';
import { setup } from './helpers.ts';

const album = (n: number) => ({ appleId: String(900 + n), title: `Album ${n}`, artist: 'Someone', artworkUrl: `https://img.example/${n}.jpg` });

/** Ana, Ben and Cy share a group; Dee is in a group of her own. Everyone starts with sharing off. */
async function world() {
  const t = setup();
  const [a, b, c, d] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy'), await t.person('Dee')];
  const g = await t.group('Us', [a, b, c]);
  await t.group('Elsewhere', [d]);
  const share = async (p: { session: string }, albums = [album(1), album(2)]) => {
    await t.call('PATCH', '/me', p.session, { shareListening: true });
    return t.call('PUT', '/me/listening', p.session, { albums });
  };
  return { t, a, b, c, d, g, share };
}

describe('sharing what you play', () => {
  it('is off until the person turns it on, and refuses a report before then', async () => {
    const { t, a } = await world();
    expect((await t.call('GET', '/me', a.session)).body.shareListening).toBe(false);
    const r = await t.call('PUT', '/me/listening', a.session, { albums: [album(1)] });
    expect(r.status).toBe(400);
    expect(r.body.error).toContain('Share what I');
  });

  it('shows it to people in a shared group, on their profile and in the list', async () => {
    const { t, a, b, g, share } = await world();
    expect((await share(a)).status).toBe(200);
    const profile = await t.call('GET', `/people/${a.id}/listening`, b.session);
    expect(profile.body).toEqual({ userId: a.id, name: 'Ana', albums: [album(1), album(2)] });
    const group = await t.call('GET', `/listening?groupId=${g}`, b.session);
    expect(group.body.map((l: any) => l.name)).toEqual(['Ana']);
    expect((await t.call('GET', '/listening', b.session)).body.map((l: any) => l.name)).toEqual(['Ana']);
  });

  it('never shows it to the person it is about, to strangers, or to non-members', async () => {
    const { t, a, d, g, share } = await world();
    await share(a);
    expect((await t.call('GET', `/listening?groupId=${g}`, a.session)).body).toEqual([]);
    expect((await t.call('GET', `/people/${a.id}/listening`, a.session)).body).toBeNull();
    expect((await t.call('GET', `/people/${a.id}/listening`, d.session)).body).toBeNull();
    expect((await t.call('GET', `/listening?groupId=${g}`, d.session)).status).toBe(404);
    expect((await t.call('GET', '/listening', d.session)).body).toEqual([]);
  });

  it('hides it from anyone with a block either way', async () => {
    const { t, a, b, c, g, share } = await world();
    await share(a);
    await t.call('PUT', `/blocks/${a.id}`, b.session);
    expect((await t.call('GET', `/people/${a.id}/listening`, b.session)).body).toBeNull();
    await t.call('PUT', `/blocks/${c.id}`, a.session);
    expect((await t.call('GET', `/people/${a.id}/listening`, c.session)).body).toBeNull();
    expect((await t.call('GET', `/listening?groupId=${g}`, c.session)).body).toEqual([]);
  });

  it('stops showing it, and deletes it, when sharing is turned off', async () => {
    const { t, a, b, share } = await world();
    await share(a);
    await t.call('PATCH', '/me', a.session, { shareListening: false });
    expect((await t.call('GET', `/people/${a.id}/listening`, b.session)).body).toBeNull();
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM listening').get() as { n: number }).n).toBe(0);
    // Turning it back on shows nothing until the phone reports again.
    await t.call('PATCH', '/me', a.session, { shareListening: true });
    expect((await t.call('GET', `/people/${a.id}/listening`, b.session)).body).toBeNull();
  });

  it('stops showing a report that has gone stale', async () => {
    const { t, a, b, share } = await world();
    await share(a);
    t.clock.advanceHours(24 * (LISTENING_FRESH_DAYS - 1));
    expect((await t.call('GET', `/people/${a.id}/listening`, b.session)).body).not.toBeNull();
    t.clock.advanceHours(48);
    expect((await t.call('GET', `/people/${a.id}/listening`, b.session)).body).toBeNull();
  });

  it('stores only what looks like an album, and no more than a dozen', async () => {
    const { t, a, b, share } = await world();
    const many = Array.from({ length: 30 }, (_, i) => album(i));
    await share(a, [...many, { appleId: 'not-a-number', title: 'Bad', artist: 'x', artworkUrl: null }, { appleId: '5', title: '', artist: 'x', artworkUrl: null }, { appleId: '6', title: 'Plain art', artist: 'x', artworkUrl: 'http://insecure.example/a.jpg' }] as any);
    const shown = (await t.call('GET', `/people/${a.id}/listening`, b.session)).body.albums;
    expect(shown).toHaveLength(12);
    expect(shown.map((x: any) => x.appleId)).not.toContain('not-a-number');
    expect((await t.call('PUT', '/me/listening', a.session, { albums: 'nope' })).status).toBe(400);
  });

  it('goes with the account', async () => {
    const { t, a, share } = await world();
    await share(a);
    await t.call('DELETE', '/me', a.session);
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM listening').get() as { n: number }).n).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

async function sent(favoriteTracks: string[], favoriteLines?: unknown) {
  const t = setup();
  const [a, b] = [await t.person('Ana'), await t.person('Ben')];
  const g = await t.group('Us', [a, b]);
  const res = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id, favoriteTracks, favoriteLines });
  return { t, a, b, res, rec: res.body.id as string };
}

describe("a sender's favorite lines", () => {
  it('keeps a line with each favorite track and shows it on the pick', async () => {
    const { t, a, rec } = await sent(['1-1'], { '1-1': '  The line I keep humming  ' });
    const detail = (await t.call('GET', `/recs/${rec}`, a.session)).body;
    expect(detail.favoriteLines).toEqual({ '1-1': 'The line I keep humming' });
  });

  it('refuses a line for a track that is not a favorite, or one that is too long', async () => {
    const wrongTrack = await sent(['1-1'], { '1-2': 'Not a favorite' });
    expect(wrongTrack.res.status).toBe(400);
    expect(wrongTrack.res.body.error).toBe('Pick a track as a favorite before adding a line from it.');
    expect((await sent(['1-1'], { '1-1': 'x'.repeat(201) })).res.status).toBe(400);
    expect((await sent(['1-1'], ['not', 'an', 'object'])).res.status).toBe(400);
  });

  it('leaves out an empty line and works with no lines at all', async () => {
    const { t, a, rec } = await sent(['1-1'], { '1-1': '   ' });
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body.favoriteLines).toEqual({});
    const none = await sent(['1-1']);
    expect((await none.t.call('GET', `/recs/${none.rec}`, none.a.session)).body.favoriteLines).toEqual({});
  });

  it('changes with an edit, and a line goes when its track stops being a favorite', async () => {
    const { t, a, rec } = await sent(['1-1', '1-2'], { '1-1': 'First', '1-2': 'Second' });
    await t.call('PATCH', `/recs/${rec}`, a.session, { favoriteTracks: ['1-2'] });
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body.favoriteLines).toEqual({ '1-2': 'Second' });
    await t.call('PATCH', `/recs/${rec}`, a.session, { favoriteTracks: ['1-1', '1-2'], favoriteLines: { '1-1': 'New', '1-2': 'Second' } });
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body.favoriteLines).toEqual({ '1-1': 'New', '1-2': 'Second' });
    expect((await t.call('PATCH', `/recs/${rec}`, a.session, { favoriteLines: { '9-9': 'Nope' } })).status).toBe(400);
  });
});

import { describe, expect, it } from 'vitest';
import { CLUB_COLORS } from '../../shared/clubColor.ts';
import { setup } from './helpers.ts';

describe('requests the app would never send', () => {
  it('answers a body that is not an object with a clear 400', async () => {
    const t = setup();
    for (const body of ['null', '[]', '"hi"', '3', '{']) {
      const res = await t.app.request('/auth/code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      expect(res.status, body).toBe(400);
      expect(await res.json(), body).toEqual({ error: "The request couldn't be read. Try again." });
    }
  });

  it("changes none of a club's settings when one is refused", async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const g = await t.group('Duo', [ana]);
    const club = async () => (await t.call('GET', '/groups', ana.session)).body[0];
    const before = await club();
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club', cadence: 'hourly' })).status).toBe(400);
    expect((await t.call('PATCH', `/groups/${g}`, ana.session, { color: CLUB_COLORS.find((c) => c !== before.color), name: '' })).status).toBe(400);
    expect(await club()).toEqual(before);
  });
});

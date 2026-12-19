import { describe, expect, it } from 'vitest';
import { CLUB_COLORS, clubColor } from '../../shared/clubColor.ts';
import { setup } from './helpers.ts';

describe('club colors', () => {
  it('gives every club a color from the set before anyone chooses, the same one each time', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [ana, ben]);
    const first = (await t.call('GET', '/groups', ben.session)).body.find((x: { id: string }) => x.id === g).color;
    expect(CLUB_COLORS).toContain(first);
    expect((await t.call('GET', '/groups', ana.session)).body.find((x: { id: string }) => x.id === g).color).toBe(first);
    expect(clubColor(g, null)).toBe(first);
  });

  it('lets an admin choose one that everyone then sees, in Today too', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [ana, ben]);
    const pick = CLUB_COLORS.find((c) => c !== clubColor(g, null))!;
    expect((await t.call('PATCH', `/groups/${g}`, ana.session, { color: pick })).status).toBe(200);
    expect((await t.call('GET', '/groups', ben.session)).body.find((x: { id: string }) => x.id === g).color).toBe(pick);
    expect((await t.call('GET', '/today', ben.session)).body.groups[0].group.color).toBe(pick);
  });

  it('refuses anyone but an admin, and a color that is not in the set', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [ana, ben]);
    expect((await t.call('PATCH', `/groups/${g}`, ben.session, { color: CLUB_COLORS[0] })).status).toBe(403);
    expect((await t.call('PATCH', `/groups/${g}`, ana.session, { color: '#000000' })).status).toBe(400);
  });

  it('renaming alone leaves the color as it was', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [ana, ben]);
    await t.call('PATCH', `/groups/${g}`, ana.session, { color: CLUB_COLORS[3] });
    await t.call('PATCH', `/groups/${g}`, ana.session, { name: 'Them' });
    const got = (await t.call('GET', '/groups', ana.session)).body.find((x: { id: string }) => x.id === g);
    expect([got.name, got.color]).toEqual(['Them', CLUB_COLORS[3]]);
  });
});

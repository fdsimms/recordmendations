import { describe, expect, it } from 'vitest';
import { AVATAR_COLORS, AVATAR_EMOJI } from '../../shared/avatar.ts';
import { setup } from './helpers.ts';

describe('avatars', () => {
  it('starts with nothing chosen, so the app picks a color and shows the initial', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const me = (await t.call('GET', '/me', ana.session)).body;
    expect(me.avatar).toEqual({ color: null, emoji: null });
  });

  it('saves a color and an emoji, and group members and profiles see them', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Us', [ana, ben]);
    const look = { color: AVATAR_COLORS[2], emoji: AVATAR_EMOJI[0] };
    const res = await t.call('PATCH', '/me', ana.session, { avatar: look });
    expect(res.body.avatar).toEqual(look);
    const groups = (await t.call('GET', '/groups', ben.session)).body;
    expect(groups.find((x: { id: string }) => x.id === g).members.find((m: { id: string }) => m.id === ana.id).avatar).toEqual(look);
    expect((await t.call('GET', `/people/${ana.id}/profile`, ben.session)).body.person.avatar).toEqual(look);
    // Someone who shares no group with her still can't open her profile, so can't see it.
    expect((await t.call('GET', `/people/${ana.id}/profile`, cy.session)).status).toBe(404);
  });

  it('clears one or both, and leaves them alone when a request does not mention avatar', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    await t.call('PATCH', '/me', ana.session, { avatar: { color: AVATAR_COLORS[0], emoji: AVATAR_EMOJI[1] } });
    expect((await t.call('PATCH', '/me', ana.session, { name: 'Anna' })).body.avatar).toEqual({ color: AVATAR_COLORS[0], emoji: AVATAR_EMOJI[1] });
    expect((await t.call('PATCH', '/me', ana.session, { avatar: { color: AVATAR_COLORS[0], emoji: null } })).body.avatar).toEqual({ color: AVATAR_COLORS[0], emoji: null });
    expect((await t.call('PATCH', '/me', ana.session, { avatar: { color: null, emoji: null } })).body.avatar).toEqual({ color: null, emoji: null });
  });

  it('refuses a color or emoji that is not on the list', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const bad = await t.call('PATCH', '/me', ana.session, { avatar: { color: '#123456', emoji: null } });
    expect(bad.status).toBe(400);
    expect(bad.body.error ?? bad.body.message).toMatch(/avatar colors/);
    expect((await t.call('PATCH', '/me', ana.session, { avatar: { color: null, emoji: '<script>' } })).status).toBe(400);
    expect((await t.call('GET', '/me', ana.session)).body.avatar).toEqual({ color: null, emoji: null });
  });
});

import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

describe('an invite link before signing in', () => {
  it("shows the club's name and nothing else", async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const g = (await t.call('POST', '/groups', ana.session, { name: 'Record Club' })).body;
    const r = await t.call('GET', `/invites/${g.inviteCode}/club`);
    expect(r).toEqual({ status: 200, body: { name: 'Record Club' } });
    // Who's in it still takes signing in.
    expect((await t.call('GET', `/invites/${g.inviteCode}`)).status).toBe(401);
    expect((await t.call('POST', `/invites/${g.inviteCode}/join`)).status).toBe(401);
  });

  it('stops naming the club once an admin makes a new link', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const g = (await t.call('POST', '/groups', ana.session, { name: 'Record Club' })).body;
    await t.call('POST', `/groups/${g.id}/invite`, ana.session);
    const r = await t.call('GET', `/invites/${g.inviteCode}/club`);
    expect(r.status).toBe(404);
    expect(r.body.error).toBe("That invite isn't valid anymore. Ask for a new link.");
  });
});

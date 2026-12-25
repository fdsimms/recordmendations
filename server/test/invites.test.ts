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

describe('the sign-in email someone asked for from an invite', () => {
  const linkIn = (t: ReturnType<typeof setup>) => /https:\S+signin\?\S+/.exec(t.mailer.sent.at(-1)!.text)![0];

  it('carries the invite, for when it opens in another browser', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const g = (await t.call('POST', '/groups', ana.session, { name: 'Record Club' })).body;
    await t.call('POST', '/auth/code', undefined, { email: 'ben@example.com', invite: g.inviteCode.toLowerCase() });
    const link = new URL(linkIn(t));
    expect(link.searchParams.get('invite')).toBe(g.inviteCode);
    expect((await t.call('POST', '/auth/verify', undefined, { token: link.searchParams.get('token') })).status).toBe(200);
    expect(t.mailer.sent.at(-1)!.html).toContain(`&amp;invite=${g.inviteCode}`);
  });

  it('leaves out an invite that opens nothing, or none at all', async () => {
    const t = setup();
    for (const invite of ['NOPE2345', 'x'.repeat(5000), '&next=evil', null, undefined]) {
      await t.call('POST', '/auth/code', undefined, { email: `p${t.mailer.sent.length}@example.com`, invite });
      expect(linkIn(t)).not.toContain('invite');
    }
  });
});

describe("a club's invite link when someone is out of it", () => {
  async function club() {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [ana, ben, cy]);
    const code = async () => (await t.call('GET', '/groups', ana.session)).body[0].inviteCode as string;
    const remove = async (who: { id: string }, by: { session: string }) => (await t.call('DELETE', `/groups/${g}/members/${who.id}`, by.session)).status;
    const join = async (p: { session: string }, with_: string) => (await t.call('POST', `/invites/${with_}/join`, p.session)).status;
    return { t, g, ana, ben, cy, code, remove, join };
  }

  it('is a new one when an admin removes them, and the old one stops working', async () => {
    const { t, ana, cy, code, remove, join } = await club();
    const old = await code();
    expect(await remove(cy, ana)).toBe(200);
    expect(await code()).not.toBe(old);
    expect(await join(cy, old)).toBe(404);
    expect((await t.call('GET', `/invites/${old}/club`)).status).toBe(404);
    expect((await t.call('GET', '/groups', cy.session)).body).toEqual([]);
    // An admin can still ask them back.
    expect(await join(cy, await code())).toBe(200);
  });

  it('stays the same when they leave on their own', async () => {
    const { cy, code, remove, join } = await club();
    const old = await code();
    expect(await remove(cy, cy)).toBe(200);
    expect(await code()).toBe(old);
    expect(await join(cy, old)).toBe(200);
  });

  it('stays the same when the person was already out of it', async () => {
    const { ana, cy, code, remove } = await club();
    await remove(cy, ana);
    const now = await code();
    expect(await remove(cy, ana)).toBe(200);
    expect(await code()).toBe(now);
  });
});

import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

async function trio() {
  const t = setup();
  const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
  const g = await t.group('Work', [ana, ben, cy]);
  const group = async (who: { session: string }) => (await t.call('GET', '/groups', who.session)).body.find((x: { id: string }) => x.id === g);
  return { t, g, ana, ben, cy, group };
}

describe('group admins', () => {
  it('makes whoever starts a group its admin', async () => {
    const { ana, group } = await trio();
    expect((await group(ana)).admins).toEqual([ana.id]);
  });

  it('keeps renaming, new invite links, settings and removing people to admins', async () => {
    const { t, g, ana, ben, cy } = await trio();
    const rename = await t.call('PATCH', `/groups/${g}`, ben.session, { name: 'Ben rules' });
    expect(rename.status).toBe(403);
    expect(rename.body.error).toBe("Only the group's admins can rename it.");
    expect((await t.call('POST', `/groups/${g}/invite`, ben.session)).body.error).toBe("Only the group's admins can make a new invite link.");
    expect((await t.call('DELETE', `/groups/${g}/members/${cy.id}`, ben.session)).body.error).toBe("Only the group's admins can remove people from it.");
    expect((await t.call('PATCH', `/groups/${g}`, ana.session, { name: 'Team Tunes' })).status).toBe(200);
    // Anyone can still leave.
    expect((await t.call('DELETE', `/groups/${g}/members/${ben.id}`, ben.session)).status).toBe(200);
  });

  it('lets an admin make others admins, who can then do everything an admin can', async () => {
    const { t, g, ana, ben, group } = await trio();
    expect((await t.call('PUT', `/groups/${g}/admins/${ana.id}`, ben.session, { admin: true })).body.error).toBe("Only the group's admins can choose who else is one.");
    expect((await t.call('PUT', `/groups/${g}/admins/${ben.id}`, ana.session, { admin: true })).body.admins).toEqual([ana.id, ben.id]);
    expect((await t.call('PATCH', `/groups/${g}/settings`, ben.session, { cadence: 'weekdays' })).status).toBe(200);
    // Ana hands over: steps down now that Ben is an admin too.
    expect((await t.call('PUT', `/groups/${g}/admins/${ana.id}`, ana.session, { admin: false })).status).toBe(200);
    expect((await group(ana)).admins).toEqual([ben.id]);
  });

  it('never leaves a group without an admin', async () => {
    const { t, g, ana, ben, cy, group } = await trio();
    const last = await t.call('PUT', `/groups/${g}/admins/${ana.id}`, ana.session, { admin: false });
    expect(last.status).toBe(409);
    expect(last.body.error).toBe('A group needs at least one admin. Make someone else an admin first.');
    // The only admin leaving: whoever joined next becomes one.
    await t.call('DELETE', `/groups/${g}/members/${ana.id}`, ana.session);
    expect((await group(ben)).admins).toEqual([ben.id]);
    // And when the only admin deletes their account.
    await t.call('DELETE', '/me', ben.session);
    expect((await group(cy)).admins).toEqual([cy.id]);
  });
});

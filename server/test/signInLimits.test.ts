import { describe, expect, it } from 'vitest';
import { callerNetwork } from '../src/clientAddress.ts';
import { mailbox, RecentTimes } from '../src/signInLimits.ts';
import { setup } from './helpers.ts';

const HOME = '203.0.113.7';

/** The live server's setup: sign-ups by invite, on Fly. Ana has a club, and `ask` asks for a code from a given address. */
async function live() {
  const t = setup({ signups: { inviteOnly: true, allowed: ['ana@example.com'] }, onFly: true });
  const ana = await t.person('Ana');
  const club = (await t.call('POST', '/groups', ana.session, { name: 'Us' })).body as { id: string; inviteCode: string };
  t.clock.advanceHours(25); // Ana's own sign-in is long past
  const ask = (email: string, fly = HOME, invite: string | undefined = club.inviteCode) => t.call('POST', '/auth/code', undefined, { email, invite }, { fly });
  const newestCode = (email: string) => /code is (\d{6})/.exec(t.mailer.sent.filter((m) => m.to === email).at(-1)!.text)![1];
  return { t, ana, club, ask, newestCode };
}

describe('how many sign-in codes are sent', () => {
  it('never refuses a club of 15 signing up in one house in one evening', async () => {
    const { t, ask, newestCode, club } = await live();
    const people = Array.from({ length: 15 }, (_, i) => `person${i}@example.com`);
    // Everyone asks for as many codes as one address can have, all within the hour.
    for (let round = 0; round < 5; round++) for (const p of people) expect((await ask(p)).status, `${p}, code ${round + 1}`).toBe(200);
    for (const email of people) {
      const signedIn = await t.call('POST', '/auth/verify', undefined, { email, code: newestCode(email) }, { fly: HOME });
      expect(signedIn.status).toBe(200);
      expect((await t.call('GET', `/invites/${club.inviteCode}`, signedIn.body.session)).status).toBe(200);
    }
    // And again later that evening, on another device.
    t.clock.advanceHours(2);
    for (const email of people) expect((await ask(email)).status, email).toBe(200);
  });

  it('lets a parent sign the family up from one inbox', async () => {
    const { ask } = await live();
    for (let i = 0; i < 15; i++) expect((await ask(`mom+kid${i}@example.com`)).status, `kid ${i}`).toBe(200);
  });

  it('counts the +tag forms of an address as one inbox', async () => {
    const { t, ask } = await live();
    const before = t.mailer.sent.length;
    for (let i = 0; i < 60; i++) await ask(`ben+${i}@example.com`, `198.51.100.${i}`);
    expect(t.mailer.sent.length - before).toBe(20);
    expect((await ask('ben@example.com', '198.51.100.200')).body.error).toMatch(/already/);
    expect((await ask('cy@example.com', '198.51.100.200')).status).toBe(200);
    t.clock.advanceHours(1.1);
    expect((await ask('ben@example.com')).status).toBe(200);
    expect(mailbox('ana+kids+more@example.com')).toBe('ana@example.com');
  });

  it("leaves an address's owner codes of their own when someone else has asked for many", async () => {
    const { ask } = await live();
    for (let i = 0; i < 5; i++) expect((await ask('ana@example.com', '198.51.100.1')).status).toBe(200);
    expect((await ask('ana@example.com', '198.51.100.1')).status).toBe(429);
    expect((await ask('ana@example.com')).status).toBe(200);
  });

  it('stops at ten an hour and thirty a day to one address, from everyone together', async () => {
    const { t, ask } = await live();
    const before = t.mailer.sent.length;
    for (let i = 0; i < 12; i++) await ask('ana@example.com', `198.51.100.${i}`);
    expect(t.mailer.sent.length - before).toBe(10);
    for (let hour = 1; hour < 6; hour++) {
      t.clock.advanceHours(1.1);
      for (let i = 0; i < 12; i++) await ask('ana@example.com', `198.51.100.${hour * 20 + i}`);
    }
    expect(t.mailer.sent.length - before).toBe(30);
  });

  it('stops at a hundred an hour for one caller, and answers the next caller', async () => {
    const { t, ana, ask } = await live();
    const invites = [];
    for (let i = 0; i < 3; i++) invites.push((await t.call('POST', '/groups', ana.session, { name: `Club ${i}` })).body.inviteCode);
    const before = t.mailer.sent.length;
    for (let i = 0; i < 120; i++) await ask(`new${i}@example.com`, HOME, invites[i % 3]);
    expect(t.mailer.sent.length - before).toBe(100);
    expect((await ask('ana@example.com')).body.error).toBe('A lot of codes were sent to people on your network. Wait a while, then try again.');
    expect((await ask('ana@example.com', '198.51.100.1')).status).toBe(200);
  });

  it('stops at a hundred new people a day from one invite, and a new link starts again', async () => {
    const { t, ana, club, ask } = await live();
    for (let i = 0; i < 100; i++) expect((await ask(`new${i}@example.com`, `198.51.100.${i}`)).status).toBe(200);
    expect((await ask('dee@example.com')).body.error).toMatch(/this invite/);
    // Someone who has an account isn't held to it.
    expect((await ask('ana@example.com')).status).toBe(200);
    const fresh = (await t.call('POST', `/groups/${club.id}/invite`, ana.session)).body.inviteCode;
    expect((await ask('dee@example.com', HOME, fresh)).status).toBe(200);
  });

  it('stops at two hundred new people a day altogether, and still signs in everyone who has an account', async () => {
    const { t, ana, ask } = await live();
    const invites = [];
    for (let i = 0; i < 5; i++) invites.push((await t.call('POST', '/groups', ana.session, { name: `Club ${i}` })).body.inviteCode);
    const before = t.mailer.sent.length;
    for (let i = 0; i < 230; i++) await ask(`new${i}@example.com`, `198.51.100.${i}`, invites[i % 5]);
    expect(t.mailer.sent.length - before).toBe(200);
    expect((await ask('ana@example.com')).status).toBe(200);
    t.clock.advanceHours(25);
    expect((await ask('dee@example.com', HOME, invites[0])).status).toBe(200);
  });

  it('gives a new email with no invite the same answer as before, however often it asks', async () => {
    const { ask } = await live();
    for (let i = 0; i < 12; i++) expect((await ask('stranger@example.com', HOME, 'nope')).status).toBe(403);
  });

  it('forgets everything after a day', () => {
    const recent = new RecentTimes();
    const day = 86_400_000;
    recent.add('a', day);
    recent.add('b', 2 * day + 1);
    expect(recent.count('a', day, 2 * day + 1)).toBe(0);
    expect((recent as unknown as { times: Map<string, number[]> }).times.has('a')).toBe(false);
  });
});

describe('whose request it is', () => {
  it("is the address Fly's proxy names, and only on Fly", () => {
    expect(callerNetwork('203.0.113.7', '172.16.0.1', true)).toBe('203.0.113.7');
    expect(callerNetwork('203.0.113.7', '198.51.100.4', false)).toBe('198.51.100.4');
    expect(callerNetwork(undefined, '198.51.100.4', true)).toBe('198.51.100.4');
    expect(callerNetwork('not an address', '198.51.100.4', true)).toBe('198.51.100.4');
    expect(callerNetwork(undefined, undefined, true)).toBe('unknown');
  });

  it('is the whole network for an IPv6 address, however it is written', () => {
    const home = callerNetwork('2001:db8:aa:bb01::1', undefined, true);
    expect(callerNetwork('2001:0DB8:00aa:bbff:1:2:3:4', undefined, true)).toBe(home);
    expect(callerNetwork('2001:db8:aa:bc01::1', undefined, true)).not.toBe(home);
    expect(callerNetwork('2001:db8::1', undefined, true)).toBe('2001:db8:0:0::/56');
    expect(callerNetwork(undefined, '::ffff:198.51.100.4', false)).toBe('198.51.100.4');
    expect(callerNetwork(undefined, '::1', false)).toBe('0:0:0:0::/56');
  });

  it('ignores a named address off Fly, so a new one each time is still one caller', async () => {
    const t = setup();
    const ask = (i: number) => t.call('POST', '/auth/code', undefined, { email: 'ana@example.com' }, { fly: `198.51.100.${i}`, socket: '127.0.0.1' });
    for (let i = 0; i < 5; i++) expect((await ask(i)).status).toBe(200);
    expect((await ask(6)).status).toBe(429);
  });
});

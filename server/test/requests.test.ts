import { describe, expect, it } from 'vitest';
import { CLUB_COLORS } from '../../shared/clubColor.ts';
import { BODY_MAX_BYTES } from '../src/readBody.ts';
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

  it('stops reading a body once it is too big, whatever length it says it is', async () => {
    const t = setup();
    const piece = new TextEncoder().encode('a'.repeat(100_000));
    for (const length of [undefined, '20', String(BODY_MAX_BYTES + 1)]) {
      let read = 0;
      const body = new ReadableStream<Uint8Array>({
        pull(c) {
          read += piece.length;
          if (read > 50_000_000) c.close();
          else c.enqueue(piece);
        },
      });
      const headers = { 'Content-Type': 'application/json', ...(length ? { 'Content-Length': length } : {}) };
      const res = await t.app.request('/auth/code', { method: 'POST', headers, body, duplex: 'half' } as RequestInit);
      expect(res.status, `length ${length}`).toBe(413);
      expect(await res.json()).toEqual({ error: 'That is too big to send.' });
      expect(read, `length ${length}`).toBeLessThan(BODY_MAX_BYTES + 500_000);
    }
  });

  it('reads a body that arrives in pieces, with a letter split between two', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const bytes = new TextEncoder().encode(JSON.stringify({ name: 'Zoë' }));
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        for (const b of bytes) c.enqueue(new Uint8Array([b]));
        c.close();
      },
    });
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${ana.session}` };
    const res = await t.app.request('/me', { method: 'PATCH', headers, body, duplex: 'half' } as RequestInit);
    expect((await res.json()).name).toBe('Zoë');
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

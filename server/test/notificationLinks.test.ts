import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

describe('what a notification opens', () => {
  it("opens at the review, the comment, or the top of the album's page", async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Pair', [ana, ben]);
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id as string;
    const arrived = t.pusher.sent.find((p) => p.to.includes('Ben'));
    expect(arrived?.data).toEqual({ path: `/rec/${rec}` });

    const d = (await t.call('GET', `/recs/${rec}`, ben.session)).body.myDelivery.id;
    await t.call('PATCH', `/deliveries/${d}`, ben.session, { rating: 5, submit: true });
    expect(t.pusher.sent.at(-1)?.data).toEqual({ path: `/rec/${rec}?at=said` });

    await t.call('POST', `/recs/${rec}/comments`, ben.session, { body: 'Who is on bass?' });
    expect(t.pusher.sent.at(-1)?.data).toEqual({ path: `/rec/${rec}?at=talk` });
  });
});

import { describe, expect, it } from 'vitest';
import { hasBlockedWord } from '../src/wordFilter.ts';
import { setup } from './helpers.ts';

describe('hasBlockedWord', () => {
  it('finds a slur as a whole word, whatever its case, accents or number swaps', () => {
    expect(hasBlockedWord('what a faggot')).toBe(true);
    expect(hasBlockedWord('RETARDED take')).toBe(true);
    expect(hasBlockedWord('f4ggot')).toBe(true);
    expect(hasBlockedWord('n1gg3r')).toBe(true);
    expect(hasBlockedWord('fàggot')).toBe(true);
    expect(hasBlockedWord('kike.')).toBe(true);
  });

  it('finds telling someone to kill themselves, with punctuation in or around it', () => {
    expect(hasBlockedWord('just kill yourself')).toBe(true);
    expect(hasBlockedWord('Kill. Yourself!')).toBe(true);
    expect(hasBlockedWord('kys!')).toBe(true);
  });

  it('lets swearing, words that only contain a slur, and ordinary music talk through', () => {
    expect(hasBlockedWord('This album is fucking great, holy shit')).toBe(false);
    expect(hasBlockedWord('Scunthorpe, Spicy, Pakistan, the chink in the armor')).toBe(false);
    expect(hasBlockedWord('Track 4 is a 10/10, 5 stars!')).toBe(false);
    expect(hasBlockedWord('A fagotto is a bassoon')).toBe(false);
    expect(hasBlockedWord('Niger and Nigeria')).toBe(false);
    expect(hasBlockedWord('')).toBe(false);
  });
});

describe('what people type', () => {
  async function pair() {
    const t = setup();
    const [a, b] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [a, b]);
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id })).body.id as string;
    return { t, a, b, g, rec };
  }

  it('refuses a comment, a note, a name or a group name with a blocked word, and says which', async () => {
    const { t, a, b, g, rec } = await pair();
    const comment = await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'kys' });
    expect(comment.status).toBe(400);
    expect(comment.body.error).toBe("A comment has a word Recordmendations doesn't allow. Take it out, then try again.");
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body.comments).toEqual([]);

    expect((await t.call('PATCH', `/recs/${rec}`, a.session, { note: 'for a retard' })).status).toBe(400);
    expect((await t.call('PATCH', '/me', b.session, { name: 'faggot' })).body.error).toBe("Your name has a word Recordmendations doesn't allow. Take it out, then try again.");
    expect((await t.call('PATCH', `/groups/${g}`, a.session, { name: 'Retards' })).status).toBe(400);
  });

  it('keeps an ordinary comment, swearing included', async () => {
    const { t, b, rec } = await pair();
    expect((await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'Holy shit, track 3' })).status).toBe(200);
  });

  it('never filters a report, so someone can quote what they are reporting', async () => {
    const { t, a, b, rec } = await pair();
    const r = await t.call('POST', '/reports', a.session, { kind: 'person', id: b.id, reason: 'harassment', details: 'He told me to kill yourself on ' + rec });
    expect(r.status).toBe(200);
  });
});

describe('favorite lines', () => {
  it("aren't filtered, since they quote a song's own words", async () => {
    const t = setup();
    const [a, b] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [a, b]);
    const res = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id, favoriteTracks: ['1-1'], favoriteLines: { '1-1': 'a quoted lyric with niggas in it' } });
    expect(res.status).toBe(200);
  });
});

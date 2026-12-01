import { describe, expect, it } from 'vitest';
import { parseCsv, readAirtableCsv } from '../src/importer.ts';
import { setup } from './helpers.ts';

const CSV = `Title,Genre,Artist,Recommendee,Spotify link,Spotify ID,Release Date,Recommend Date,Listened?,Number of Tracks,Spotify Popularity,Review
In Rainbows,"art rock, alternative",Radiohead,Brittany,https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK?si=a,5vkqYmiPBYLaalcmjujWxK,10/10/2007,4/24/2020,checked,10,70,"Loved it, ""Reckoner"" especially"
Blue,folk,Joni Mitchell,Frankie,,,6/22/1971,4/24/2020,,10,60,
Discovery,,Daft Punk,Brittany,,,3/12/2001,4/25/2020,,14,70,
,,,,,,,,,,,
`;

describe('importing the old Airtable table', () => {
  it('parses quoted CSV fields', () => {
    expect(parseCsv('a,"b, c","say ""hi"""\r\n1,2,3')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', '2', '3'],
    ]);
  });

  it('reads the old app’s columns', () => {
    const { rows, people, skipped } = readAirtableCsv(CSV);
    expect(people).toEqual(['Brittany', 'Frankie']);
    expect(skipped).toBe(0);
    expect(rows[0]).toMatchObject({ dayKey: '2020-04-24', spotifyId: '5vkqYmiPBYLaalcmjujWxK', year: 2007, genre: 'art rock', listened: true, review: 'Loved it, "Reckoner" especially' });
  });

  it('imports into a pair once, alongside the one-a-day rule', async () => {
    const t = setup();
    const f = await t.person('Frankie');
    const b = await t.person('Brittany');
    const g = await t.group('Us', [f, b]);
    const people = { Frankie: f.id, Brittany: b.id };
    const first = await t.call('POST', `/groups/${g}/import`, f.session, { csv: CSV, people });
    expect(first.body).toEqual({ added: 3, skipped: 0, alreadyThere: 0 });
    const again = await t.call('POST', `/groups/${g}/import`, f.session, { csv: CSV, people });
    expect(again.body.added).toBe(0);
    const history = (await t.call('GET', '/history', b.session)).body;
    expect(history.filter((h: any) => h.direction === 'received').map((h: any) => [h.album.title, h.from.name, h.dayKey])).toEqual([
      ['Discovery', 'Frankie', '2020-04-25'],
      ['In Rainbows', 'Frankie', '2020-04-24'],
    ]);
    // Imported history doesn't count as today's album, nor clutter Today's backlog.
    const today = (await t.call('GET', '/today', b.session)).body;
    expect(today.backlog).toEqual([]);
    expect(t.pusher.sent.filter((p) => p.title.startsWith("Today's album"))).toEqual([]);
  });

  it('asks who each name is', async () => {
    const t = setup();
    const f = await t.person('Frankie');
    const g = await t.group('Us', [f]);
    const res = await t.call('POST', `/groups/${g}/import`, f.session, { csv: CSV, people: { Frankie: f.id } });
    expect(res.body.error).toBe('Say who "Brittany" is in this group.');
  });
});

describe('filling in imported albums', () => {
  it('adds artwork and tracks from the catalog, and joins an album that is already stored', async () => {
    const { enrichAlbums } = await import('../src/importer.ts');
    const t = setup();
    const f = await t.person('Frankie');
    const b = await t.person('Brittany');
    const g = await t.group('Us', [f, b]);
    // In Rainbows (FakeMusic's 1000) is already stored from a new-style send.
    await t.call('POST', '/recs', f.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    await t.call('POST', `/groups/${g}/import`, f.session, { csv: CSV, people: { Frankie: f.id, Brittany: b.id } });
    await enrichAlbums(t.ctx, 10);
    const rows = t.db.prepare('SELECT title, apple_id, artwork_url, links FROM albums ORDER BY title').all() as { title: string; apple_id: string | null; artwork_url: string | null; links: string }[];
    expect(rows.map((r) => r.title)).toEqual(['Blue', 'Discovery', 'In Rainbows']);
    expect(rows.every((r) => r.apple_id && r.artwork_url)).toBe(true);
    // The merged album kept the old app's exact Spotify link.
    expect(JSON.parse(rows[2].links).spotify).toBe('https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK');
  });

  it('tries again later when the catalog is refusing', async () => {
    const { enrichAlbums } = await import('../src/importer.ts');
    const { HttpError } = await import('../src/errors.ts');
    const t = setup();
    const f = await t.person('Frankie');
    const b = await t.person('Brittany');
    const g = await t.group('Us', [f, b]);
    await t.call('POST', `/groups/${g}/import`, f.session, { csv: CSV, people: { Frankie: f.id, Brittany: b.id } });
    const search = t.music.search.bind(t.music);
    t.music.search = async () => {
      throw new HttpError(503, 'busy');
    };
    await enrichAlbums(t.ctx, 10);
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM albums WHERE enriched_at IS NULL').get() as { n: number }).n).toBe(3);
    t.music.search = search;
    await enrichAlbums(t.ctx, 10);
    expect((t.db.prepare('SELECT COUNT(*) AS n FROM albums WHERE artwork_url IS NOT NULL').get() as { n: number }).n).toBe(3);
  });
});

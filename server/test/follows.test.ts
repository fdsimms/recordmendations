import { describe, expect, it } from 'vitest';
import { looksPrivate, parseFeed } from '../../shared/feed.ts';
import { setup } from './helpers.ts';

const item = (title: string, day: number, extra = '') =>
  `<item><title>${title}</title><guid isPermaLink="false">g-${day}</guid><pubDate>${new Date(Date.UTC(2026, 10, day, 12)).toUTCString()}</pubDate><enclosure url="http://audio.example/${day}.mp3" type="audio/mpeg"/>${extra}</item>`;
const rss = (items: string, head = '') => `<?xml version="1.0"?><rss version="2.0"><channel><title>Small Show</title><itunes:author>Ann &amp; Bo</itunes:author>${head}${items}</channel></rss>`;

const URL_ = 'https://small.example/feed.xml';
function feedAt(music: ReturnType<typeof setup>['music'], url: string, xml: string) {
  music.feeds.set(url, parseFeed(xml)!);
}

describe('reading a feed', () => {
  it('reads the show and its audio episodes, newest first, over https', () => {
    const feed = parseFeed(rss(item('Old', 1, '<itunes:duration>1:02:05</itunes:duration><description><![CDATA[<p>Notes</p>]]></description>') + item('New', 9) + '<item><title>No audio</title></item>', '<itunes:image href="https://img.example/s.jpg"/>'))!;
    expect(feed).toMatchObject({ title: 'Small Show', author: 'Ann & Bo', artworkUrl: 'https://img.example/s.jpg', blocked: false });
    expect(feed.episodes.map((e) => e.title)).toEqual(['New', 'Old']);
    expect(feed.episodes[1]).toMatchObject({ guid: 'g-1', durationMs: 3_725_000, notes: '<p>Notes</p>', audioUrl: 'https://audio.example/1.mp3' });
  });

  it('is null for a web page or a feed with no audio', () => {
    expect(parseFeed('<!doctype html><title>Hi</title>')).toBeNull();
    expect(parseFeed(rss('<item><title>Post</title></item>'))).toBeNull();
  });

  it('tells a private feed address by the key in it', () => {
    for (const url of ['https://www.patreon.com/rss/show?auth=abc', 'https://me:pw@host.example/feed', 'https://host.example/private/abc123/feed', 'https://host.example/feed?token=1']) expect(looksPrivate(url), url).toBe(true);
    for (const url of [URL_, 'https://anchor.fm/s/1a2b3c/podcast/rss', 'https://host.example/feed?format=rss']) expect(looksPrivate(url), url).toBe(false);
  });
});

describe('following a show', () => {
  it('counts the episodes that come out after you follow, until you open the show', async () => {
    const { call, person, music, clock } = setup();
    const ann = await person('Ann');
    feedAt(music, URL_, rss(item('One', 1)));
    const followed = await call('POST', '/follows', ann.session, { feedUrl: URL_ });
    expect(followed.body).toMatchObject({ title: 'Small Show', artist: 'Ann & Bo', newCount: 0, showId: null });

    feedAt(music, URL_, rss(item('One', 1) + item('Two', 8)));
    expect((await call('GET', '/follows', ann.session)).body[0].newCount).toBe(0); // read within the hour
    clock.advanceHours(2);
    expect((await call('GET', '/follows', ann.session)).body[0].newCount).toBe(1);
    const open = await call('POST', `/follows/${followed.body.id}/open`, ann.session);
    expect(open.body.map((e: any) => [e.title, e.isNew])).toEqual([['Two', true], ['One', false]]);
    expect((await call('GET', '/follows', ann.session)).body[0].newCount).toBe(0);
  });

  it('refuses a private feed, a blocked one, and an address with no feed', async () => {
    const { call, person, music } = setup();
    const ann = await person('Ann');
    feedAt(music, 'https://www.patreon.com/rss/x?auth=k', rss(item('One', 1)));
    feedAt(music, 'https://paid.example/feed', rss(item('One', 1), '<itunes:block>Yes</itunes:block>'));
    for (const feedUrl of ['https://www.patreon.com/rss/x?auth=k', 'https://paid.example/feed', 'https://nothing.example/feed']) {
      expect((await call('POST', '/follows', ann.session, { feedUrl })).status, feedUrl).toBe(422);
    }
    expect((await call('GET', '/follows', ann.session)).body).toEqual([]);
  });

  it('is private to the person following', async () => {
    const { call, person, music } = setup();
    const ann = await person('Ann');
    const bo = await person('Bo');
    feedAt(music, URL_, rss(item('One', 1)));
    const { id } = (await call('POST', '/follows', ann.session, { feedUrl: URL_ })).body;
    expect((await call('GET', '/follows', bo.session)).body).toEqual([]);
    expect((await call('POST', `/follows/${id}/open`, bo.session)).status).toBe(404);
    expect((await call('POST', '/albums/resolve', bo.session, { followId: id, guid: 'g-1' })).status).toBe(404);
    await call('DELETE', `/follows/${id}`, bo.session);
    expect((await call('GET', '/follows', ann.session)).body).toHaveLength(1);
  });

  it('makes a pick from a feed episode, once however often it is chosen', async () => {
    const { call, person, music } = setup();
    const ann = await person('Ann');
    feedAt(music, URL_, rss(item('One', 1)));
    const { id } = (await call('POST', '/follows', ann.session, { feedUrl: URL_ })).body;
    const first = await call('POST', '/albums/resolve', ann.session, { followId: id, guid: 'g-1' });
    expect(first.body).toMatchObject({ kind: 'episode', title: 'One', artist: 'Small Show', links: { audio: 'https://audio.example/1.mp3' } });
    expect((await call('POST', '/albums/resolve', ann.session, { followId: id, guid: 'g-1' })).body.id).toBe(first.body.id);
  });

  it("gives a catalog show's episode its Apple Podcasts link", async () => {
    const { call, person, music } = setup();
    const ann = await person('Ann');
    feedAt(music, 'https://feeds.example/radiolab', rss(item('Bliss', 1)));
    const followed = (await call('POST', '/follows', ann.session, { showId: '152249110' })).body;
    expect(followed).toMatchObject({ title: 'Radiolab', showId: '152249110' });
    const pick = await call('POST', '/albums/resolve', ann.session, { followId: followed.id, guid: 'g-1' });
    expect(pick.body.links.applePodcasts).toContain('podcasts.apple.com');
  });
});

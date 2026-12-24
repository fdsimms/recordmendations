import { describe, expect, it } from 'vitest';
import { feedTranscripts, joinCues, lineAt, momentText, parseTranscript } from '../../shared/transcript.ts';
import { ONE_PASS_MS, took } from '../../server/test/took.ts';

const VTT = `WEBVTT

1
00:00:01.000 --> 00:00:03.000
<v Host>So the thing nobody tells you

2
00:00:03.000 --> 00:00:06.500
about cassettes is that every copy is a little worse.

3
00:01:02.250 --> 00:01:05.000
Which is sort of the point. Tom &amp; Jerry agree.
`;

describe('parseTranscript', () => {
  it('reads WebVTT, joins fragments into sentences and strips voice tags and entities', () => {
    const lines = parseTranscript(VTT, 'text/vtt');
    expect(lines).toEqual([
      { at: 1, text: 'So the thing nobody tells you about cassettes is that every copy is a little worse.' },
      { at: 62.25, text: 'Which is sort of the point. Tom & Jerry agree.' },
    ]);
  });

  it('reads SubRip with comma times and hours', () => {
    const srt = '1\n01:00:00,500 --> 01:00:04,000\nIt was a very long recording, honestly, to be fair.\n\n2\n01:00:05,000 --> 01:00:07,000\nWe should stop now, I think.';
    expect(parseTranscript(srt, 'application/x-subrip').map((l) => l.at)).toEqual([3600.5, 3605]);
  });

  it('reads the Podcast 2.0 JSON transcript and ignores broken segments', () => {
    const json = JSON.stringify({ version: '1.0.0', segments: [{ startTime: 4.5, body: 'The order is the whole point of it.' }, { startTime: 'x', body: 'no' }, { startTime: 1, body: '' }] });
    expect(parseTranscript(json, 'application/json')).toEqual([{ at: 4.5, text: 'The order is the whole point of it.' }]);
  });

  it('gives nothing for a file with no times, or one that is not a transcript', () => {
    expect(parseTranscript('<html><p>Hello</p></html>', 'text/html')).toEqual([]);
    expect(parseTranscript('not json {', 'application/json')).toEqual([]);
    expect(parseTranscript('', 'text/vtt')).toEqual([]);
  });

  it('puts lines in time order', () => {
    const vtt = 'WEBVTT\n\n00:00:10.000 --> 00:00:12.000\nSecond thing said right here, as it happens.\n\n00:00:01.000 --> 00:00:02.000\nFirst thing said right here, as it happens.';
    expect(parseTranscript(vtt, 'text/vtt').map((l) => l.at)).toEqual([1, 10]);
  });
});

describe('joinCues', () => {
  it('breaks a run with no sentence end at a readable length', () => {
    const cue = (at: number) => ({ at, text: 'and then we kept going without ever stopping' });
    const lines = joinCues(Array.from({ length: 10 }, (_, i) => cue(i)));
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.every((l) => l.text.length < 300)).toBe(true);
  });
});

const FEED = `<rss xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel>
<item><title>Other one</title><enclosure url="https://cdn.example/other.mp3" type="audio/mpeg"/>
<podcast:transcript url="https://cdn.example/other.vtt" type="text/vtt"/></item>
<item><title><![CDATA[The Hiss Is a Fingerprint]]></title><enclosure url="https://cdn.example/hiss.mp3?aid=7" type="audio/mpeg"/>
<podcast:transcript url="https://cdn.example/hiss.html" type="text/html"/>
<podcast:transcript url="https://cdn.example/hiss.json?a=1&amp;b=2" type="application/json"/>
<podcast:transcript url="https://cdn.example/hiss.vtt" type="text/vtt" language="en"/></item>
</channel></rss>`;

describe('feedTranscripts', () => {
  it('finds an episode by its audio file, whatever tracking the address carries, and ranks formats', () => {
    expect(feedTranscripts(FEED, { audioUrl: 'https://CDN.example/hiss.mp3?x=9', title: 'Whatever' })).toEqual([
      { url: 'https://cdn.example/hiss.vtt', type: 'text/vtt' },
      { url: 'https://cdn.example/hiss.json?a=1&b=2', type: 'application/json' },
    ]);
  });

  it('falls back to the title, and finds nothing for an unknown episode', () => {
    expect(feedTranscripts(FEED, { audioUrl: null, title: 'the hiss is a fingerprint' })).toHaveLength(2);
    expect(feedTranscripts(FEED, { audioUrl: 'https://cdn.example/none.mp3', title: 'Nothing' })).toEqual([]);
    expect(feedTranscripts('not a feed', { audioUrl: null, title: 'x' })).toEqual([]);
  });
});

describe('a long or unfinished file', () => {
  const quick = (fn: () => unknown) => expect(took(fn)).toBeLessThan(ONE_PASS_MS);
  it('is read once through', () => {
    const ep = { audioUrl: 'https://cdn.example/hiss.mp3', title: 'The Hiss' };
    quick(() => feedTranscripts('<item>'.repeat(30_000), ep));
    quick(() => feedTranscripts(`<item>${'<title>'.repeat(20_000)}</item>`, ep));
    quick(() => parseTranscript(`WEBVTT\n\n00:01 --> 00:02\n${'<'.repeat(50_000)}`, 'text/vtt'));
  });

  it('gives the episodes that came before the part that never ends', () => {
    expect(feedTranscripts(`${FEED}<item><title>Cut off`, { audioUrl: 'https://cdn.example/hiss.mp3', title: '' })).toHaveLength(2);
  });
});

describe('lineAt and momentText', () => {
  const lines = [
    { at: 5, text: 'First.' },
    { at: 20, text: 'Second.' },
    { at: 40, text: 'Third.' },
  ];
  it('finds the line being spoken', () => {
    expect(lineAt(lines, 0)).toBe(-1);
    expect(lineAt(lines, 4.8)).toBe(0);
    expect(lineAt(lines, 25)).toBe(1);
    expect(lineAt(lines, 9999)).toBe(2);
    expect(lineAt([], 3)).toBe(-1);
  });
  it('gives the words at a moment, shortened when long', () => {
    expect(momentText(lines, 21)).toBe('Second.');
    expect(momentText(lines, 1)).toBeNull();
    expect(momentText([{ at: 0, text: 'x'.repeat(400) }], 1)!.length).toBe(300);
  });
});

/**
 * Fetching a podcast transcript from a show's feed (shared/transcript.ts says which formats are read).
 * Both the feed and the transcript address come from a third party, so every fetch here goes
 * through `safeGet` (safeFetch.ts).
 * Kept apart from transcripts.ts so music.ts can use it without importing the views.
 */
import { feedTranscripts, parseTranscript, type TranscriptLine } from '../../shared/transcript.ts';
import { type FetchDeps, safeGet } from './safeFetch.ts';

export const FEED_ACCEPT = 'application/rss+xml, application/xml, text/xml';
export const FEED_MAX_BYTES = 12_000_000;
const FILE_MAX_BYTES = 6_000_000;

/** The transcript a show's feed lists for an episode, as lines. Empty when it lists none that can be read. */
export async function fetchTranscript(feedUrl: string, ep: { audioUrl: string | null; title: string }, deps: FetchDeps): Promise<TranscriptLine[]> {
  const feed = await safeGet(feedUrl, deps, { max: FEED_MAX_BYTES, accept: FEED_ACCEPT });
  if (!feed) return [];
  // The first two listed are tried; a third copy of the same transcript adds nothing.
  for (const t of feedTranscripts(feed.body, ep).slice(0, 2)) {
    const file = await safeGet(t.url, deps, { max: FILE_MAX_BYTES, accept: `${t.type}, text/plain` });
    if (!file) continue;
    const lines = parseTranscript(file.body, t.type);
    if (lines.length > 0) return lines;
  }
  return [];
}

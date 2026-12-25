import { normalizeTitle } from '../../shared/links.ts';

type Fetch = typeof fetch;

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
// Short, because a send waits for this: Pocket Casts being slow costs the show link, not a long wait.
const TIMEOUT = 5_000;
const KEEP_MS = 60 * 60_000;

interface PcEpisode {
  uuid: string;
  title: string;
  published?: string;
  duration?: number;
}

/**
 * Finds an episode in Pocket Casts' own catalog, so "Open in Pocket Casts" can go to the episode and
 * not just the show. Pocket Casts has no search by Apple id, so this goes through its public pages:
 * `pca.st/itunes/<apple show id>` redirects to the show's page, which ends in the show's id, and
 * `podcast-api.pocketcasts.com/podcast/full/<id>` lists its episodes with theirs. None of this is a
 * documented API, so every step answers null on any surprise and the caller falls back to the show.
 */
export class PocketCasts {
  private shows = new Map<string, { at: number; uuid: string | null }>();
  private lists = new Map<string, { at: number; episodes: PcEpisode[] }>();

  private fetch: Fetch;
  constructor(fetchImpl: Fetch = fetch) {
    this.fetch = fetchImpl;
  }

  /** The Pocket Casts id of a show, from its Apple id. */
  private async showUuid(appleShowId: string): Promise<string | null> {
    const hit = this.shows.get(appleShowId);
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.uuid;
    const res = await this.fetch(`https://pca.st/itunes/${appleShowId}`, { redirect: 'manual', headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT) });
    const uuid = /\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/i.exec(res.headers.get('location') ?? '')?.[1]?.toLowerCase() ?? null;
    if (this.shows.size > 500) this.shows.clear();
    this.shows.set(appleShowId, { at: Date.now(), uuid });
    return uuid;
  }

  private async episodes(showUuid: string): Promise<PcEpisode[]> {
    const hit = this.lists.get(showUuid);
    if (hit && Date.now() - hit.at < KEEP_MS) return hit.episodes;
    const res = await this.fetch(`https://podcast-api.pocketcasts.com/podcast/full/${showUuid}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return [];
    const body = (await res.json()) as { podcast?: { episodes?: PcEpisode[] } };
    const episodes = body.podcast?.episodes ?? [];
    if (this.lists.size > 100) this.lists.clear();
    this.lists.set(showUuid, { at: Date.now(), episodes });
    return episodes;
  }

  /**
   * The link to an episode in Pocket Casts, or null when it can't be found (Pocket Casts reads a
   * show's feed on its own schedule, so a brand-new episode can be missing for a while). It matches on
   * the title, and where two share one, the one published that day and the right length.
   */
  async episodeLink(appleShowId: string, ep: { title: string; released: string | null; durationMs: number | null }): Promise<string | null> {
    try {
      const show = await this.showUuid(appleShowId);
      if (!show) return null;
      const want = normalizeTitle(ep.title);
      if (!want) return null;
      const named = (await this.episodes(show)).filter((e) => normalizeTitle(e.title) === want);
      if (!named.length) return null;
      const dayMs = 36 * 3_600_000;
      const score = (e: PcEpisode) => {
        let s = 0;
        if (ep.released && e.published && Math.abs(Date.parse(e.published) - Date.parse(`${ep.released}T12:00:00Z`)) < dayMs) s += 2;
        if (ep.durationMs && e.duration && Math.abs(e.duration * 1000 - ep.durationMs) < 5_000) s += 1;
        return s;
      };
      const best = [...named].sort((a, b) => score(b) - score(a))[0];
      // Several with one title and nothing to tell them apart: better the show than the wrong episode.
      if (named.length > 1 && score(best) === 0) return null;
      return `https://pca.st/episode/${best.uuid}`;
    } catch (e) {
      console.error('pocket casts lookup failed', e);
      return null;
    }
  }
}

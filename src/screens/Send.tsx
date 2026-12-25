/**
 * Send: find an album or a podcast episode (search the catalog, or paste a link from a supported app) and line
 * it up, plus your queue in each group, in the order it will go out. Podcasts go show first: pick a
 * show to see its recent episodes, or pick an episode straight from the results.
 */
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { shortDate } from '../../shared/day';
import { parseMusicLink, type ParsedLink } from '../../shared/links';
import { QUEUE_MAX, type Album, type AlbumCandidate, type EpisodeCandidate, type Group, type QueuedRec, type ShareKind, type ShowCandidate } from '../../shared/types';
import { get, messageOf, post, put } from '../lib/api';
import { notify } from '../lib/confirm';
import { useMe } from '../lib/session';
import { linedUpIn, nextUpIn } from '../lib/queue';
import { useClipboardHasText } from '../lib/useClipboardHasText';
import { invalidate, useApi } from '../lib/useApi';
import { lengthLabel } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { AppleMusicPicks } from '../ui/AppleMusicPicks';
import { ListeningHints } from '../ui/ListeningHints';
import { FindInApp } from '../ui/FindInApp';
import { FollowButton, FollowedShows, FollowFeed } from '../ui/FollowedShows';
import { GroupPicker, linedUpNote } from '../ui/GroupPicker';
import { HeldPick } from '../ui/HeldPick';
import { Icon } from '../ui/Icon';
import { ResultRow } from '../ui/ResultRow';
import { Badge, Button, Card, Choice, Columns, ErrorNote, Field, IconButton, Row, Screen, Section, T } from '../ui/kit';
import { ClubTile } from '../ui/ClubTile';
import { accountCorner } from '../ui/AccountMenu';
import { font, space, useColors, useIsWide } from '../ui/theme';
import { reach } from '../ui/Touch';
import { QueueSkeleton, ResultsSkeleton } from './Skeletons';

type Mode = 'albums' | 'podcasts' | 'videos';
const MODE_SHARE: Record<Mode, ShareKind> = { albums: 'albums', podcasts: 'episodes', videos: 'videos' };
const MODE_WORDS: Record<Mode, string> = { albums: 'albums', podcasts: 'podcast episodes', videos: 'videos and mixes' };
const MODE_PLACEHOLDER: Record<Mode, string> = {
  albums: 'Search, or paste an album link',
  podcasts: 'Search, or paste an episode or RSS link',
  videos: 'Paste a YouTube, SoundCloud, Mixcloud or NTS link',
};
type PodcastResults = { shows: ShowCandidate[]; episodes: EpisodeCandidate[] };

export function SendScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const { data: groups } = useApi<Group[]>('/groups');
  const me = useMe();
  const { data: queue } = useApi<QueuedRec[]>('/queue');
  const [picked, setPicked] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('albums');
  const [q, setQ] = useState('');
  const [albums, setAlbums] = useState<AlbumCandidate[] | null>(null);
  const [podcasts, setPodcasts] = useState<PodcastResults | null>(null);
  const [show, setShow] = useState<ShowCandidate | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<EpisodeCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const link = parseMusicLink(q);
  const isLink = !!link;
  const seq = useRef(0);
  const canPaste = useClipboardHasText();
  const wide = useIsWide();
  const c = useColors();
  // Where this pick goes: the group chosen here, else the one Send was opened from, else the first that takes this kind.
  const eligible = groups?.filter((g) => g.shares.includes(MODE_SHARE[mode])) ?? [];
  const group = eligible.find((g) => g.id === picked) ?? eligible.find((g) => g.id === groupId) ?? eligible[0] ?? null;
  const lined = group && queue ? linedUpIn(queue, group.id).length : 0;
  const full = !!group && lined >= QUEUE_MAX;

  useEffect(() => {
    setError(null);
    setShow(null);
    const term = q.trim();
    // Videos and mixes come by link only: searching YouTube needs a Google key and a daily quota.
    if (!term || isLink || mode === 'videos') {
      setAlbums(null);
      setPodcasts(null);
      // A search still on its way is for something no longer in the field.
      seq.current++;
      setSearching(false);
      return;
    }
    const mine = ++seq.current;
    setSearching(true);
    const t = setTimeout(() => {
      const request =
        mode === 'albums'
          ? get<AlbumCandidate[]>(`/albums/search?q=${encodeURIComponent(term)}`).then((r) => mine === seq.current && setAlbums(r))
          : get<PodcastResults>(`/podcasts/search?q=${encodeURIComponent(term)}`).then((r) => mine === seq.current && setPodcasts(r));
      request.catch((e) => mine === seq.current && setError(messageOf(e))).finally(() => mine === seq.current && setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [q, isLink, mode]);

  // A show picked from the results lists its recent episodes.
  useEffect(() => {
    setShowEpisodes(null);
    if (!show) return;
    let current = true;
    get<EpisodeCandidate[]>(`/podcasts/${show.showId}/episodes`)
      .then((r) => current && setShowEpisodes(r))
      .catch((e) => current && setError(messageOf(e)));
    return () => {
      current = false;
    };
  }, [show]);

  const choose = async (body: { appleId?: string; url?: string; episodeId?: string; showId?: string; followId?: string; guid?: string }, key: string) => {
    setOpening(key);
    setError(null);
    try {
      const album = await post<Album>('/albums/resolve', body);
      router.push({ pathname: '/compose', params: { albumId: album.id, groupId: group?.id ?? '' } });
      setQ('');
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setOpening(null);
    }
  };

  const paste = async () => {
    const text = await Clipboard.getStringAsync();
    if (text) setQ(text.trim());
  };

  // What's on screen from the last search here, which stays while the next one runs.
  const results = mode === 'albums' ? albums : mode === 'podcasts' ? podcasts : null;
  const takesMode = groups?.some((g) => g.shares.includes(MODE_SHARE[mode]));
  const findLabel = !link ? '' : link.kind === 'video' ? 'Find this video' : link.kind === 'mix' ? 'Find this mix' : isPodcastLink(link) ? 'Find this episode' : 'Find this album';

  const find = (
    <>
      <Choice<Mode>
        options={[
          { value: 'albums', label: 'Albums' },
          { value: 'podcasts', label: 'Podcasts' },
          { value: 'videos', label: 'Videos and mixes' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {groups && groups.length > 0 && !takesMode ? (
        <Card>
          <T soft>None of your clubs take {MODE_WORDS[mode]} yet. Whoever started a club can turn them on in the club's page, under "Shareables".</T>
        </Card>
      ) : null}
      <View style={{ gap: space.md }}>
        <View>
          <Field
            value={q}
            onChangeText={setQ}
            placeholder={MODE_PLACEHOLDER[mode]}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            clearButtonMode="while-editing"
            onSubmitEditing={() => isLink && void choose({ url: q }, 'link')}
          />
          {/* Left of the button that clears the field, while the last search's results are still below. */}
          {searching && results ? <ActivityIndicator size="small" color={c.inkSoft} style={{ position: 'absolute', right: 40, top: 0, bottom: 0 }} /> : null}
        </View>
        {/* Only when there's something to paste: a disabled button under a field that already says "paste" is noise. */}
        {!q && canPaste ? (
          <Row>
            <Button label="Paste a link" kind="ghost" small icon="link" onPress={() => void paste()} />
          </Row>
        ) : null}
        {group && eligible.length > 1 ? <GroupPicker groups={eligible} value={group.id} lined={lined} onChange={setPicked} /> : null}
        {full ? <T soft>{linedUpNote(group, me.id)} Pick another and you'll choose which one it replaces.</T> : null}
      </View>
      {mode === 'podcasts' && !q.trim() && !show ? <FollowedShows onPick={(followId, guid) => void choose({ followId, guid }, guid)} busyKey={opening} /> : null}
      {!q.trim() && !show ? <FindInApp kind={mode === 'albums' ? 'album' : mode === 'podcasts' ? 'episode' : 'video'} me={me} /> : null}
      {error ? <ErrorNote message={error} /> : null}
      {link && mode === 'podcasts' && link.service === 'other' ? (
        <FollowFeed url={q} onFollowed={() => setQ('')} onFind={() => void choose({ url: q }, 'link')} finding={opening === 'link'} />
      ) : link ? (
        <Card>
          <T>That's a link to {describeLink(link)}.</T>
          {link.kind === 'show' ? null : (
            <Button label={findLabel} onPress={() => void choose({ url: q }, 'link')} busy={opening === 'link'} />
          )}
        </Card>
      ) : null}
      {mode === 'videos' && q.trim() && !link ? (
        <T soft>Videos and mixes come by link: copy the link where you watched or heard it, and paste it here.</T>
      ) : null}
      {mode === 'podcasts' && me.podcastService === 'overcast' && !q.trim() && !show ? (
        <T soft>Listen in Overcast? Use the Share button on the episode in Overcast, copy its link and paste it here. Friends who use Overcast will open that exact episode.</T>
      ) : null}
      {searching && !results ? <ResultsSkeleton label={mode === 'albums' ? 'Looking for albums' : 'Looking for podcasts'} /> : null}
      {mode === 'albums' && albums ? (
        albums.length === 0 ? (
          <T soft>Nothing in the catalog matches “{q.trim()}”. Try the artist's name too, or paste a link from Spotify, Apple Music, YouTube Music, Bandcamp, Tidal or Deezer.</T>
        ) : (
          <View style={{ gap: space.md }}>
            {albums.map((r) => (
              <ResultRow
                key={r.appleId}
                art={r.artworkUrl}
                title={r.title}
                details={[r.artist, r.year ? String(r.year) : null]}
                length={r.trackCount ? `${r.trackCount} ${r.trackCount === 1 ? 'song' : 'songs'}` : null}
                busy={opening === r.appleId}
                onPress={() => void choose({ appleId: r.appleId! }, r.appleId!)}
              />
            ))}
          </View>
        )
      ) : null}
      {mode === 'podcasts' && podcasts && show ? (
        <View style={{ gap: space.lg }}>
          <Row>
            <Button label="All results" kind="ghost" small icon="chevronUp" onPress={() => setShow(null)} />
          </Row>
          <Row gap={space.md}>
            <AlbumArt uri={show.artworkUrl} size={64} radius={8} />
            <View style={{ flex: 1 }}>
              <T v="heading" numberOfLines={2}>
                {show.title}
              </T>
              <T v="small" soft>
                {show.artist}
              </T>
            </View>
          </Row>
          <FollowButton key={show.showId} showId={show.showId} title={show.title} />
          {!showEpisodes ? error ? null : <ResultsSkeleton label="Loading episodes" /> : showEpisodes.length === 0 ? <T soft>No episodes listed for this show.</T> : null}
          {showEpisodes?.map((e) => <EpisodeRow key={e.episodeId} e={e} withShow={false} busy={opening === e.episodeId} onPress={() => void choose({ episodeId: e.episodeId, showId: e.showId }, e.episodeId)} />)}
        </View>
      ) : null}
      {mode === 'podcasts' && podcasts && !show ? (
        podcasts.shows.length === 0 && podcasts.episodes.length === 0 ? (
          <T soft>No podcasts match “{q.trim()}”. Try the show's name, or paste a link to the episode from Apple Podcasts, Spotify, Overcast or Pocket Casts.</T>
        ) : (
          <>
            {podcasts.shows.length ? (
              <Section title="Shows">
                <View style={{ gap: space.md }}>
                  {podcasts.shows.map((p) => (
                    <ResultRow
                      key={p.showId}
                      art={p.artworkUrl}
                      title={p.title}
                      details={[p.artist]}
                      length={p.episodeCount ? `${p.episodeCount} ${p.episodeCount === 1 ? 'episode' : 'episodes'}` : null}
                      busy={false}
                      onPress={() => setShow(p)}
                    />
                  ))}
                </View>
              </Section>
            ) : null}
            {podcasts.episodes.length ? (
              <Section title="Episodes">
                <View style={{ gap: space.md }}>
                  {podcasts.episodes.map((e) => (
                    <EpisodeRow key={e.episodeId} e={e} withShow busy={opening === e.episodeId} onPress={() => void choose({ episodeId: e.episodeId, showId: e.showId }, e.episodeId)} />
                  ))}
                </View>
              </Section>
            ) : null}
          </>
        )
      ) : null}
      {mode === 'albums' && !q ? (
        <>
          <AppleMusicPicks onPick={(appleId) => void choose({ appleId }, appleId)} busyKey={opening} />
          <ListeningHints groupId={group?.id} onPick={(appleId) => void choose({ appleId }, appleId)} busyKey={opening} />
        </>
      ) : null}
    </>
  );
  return (
    <Screen wide topInset corner={accountCorner} keyboard>
      <T v="poster">Send</T>
      {wide ? (
        <Columns main={find} side={<Queue />} />
      ) : (
        <>
          {!q ? <Queue place="top" /> : null}
          {find}
          {!q ? <Queue place="bottom" /> : null}
        </>
      )}
    </Screen>
  );
}

const isPodcastLink = (p: ParsedLink) => p.kind === 'episode' || p.kind === 'show' || p.service === 'applePodcasts' || p.service === 'overcast' || p.service === 'pocketCasts';

const LINK_PLACES: Record<ParsedLink['service'], string> = {
  spotify: 'Spotify',
  appleMusic: 'Apple Music',
  youtubeMusic: 'YouTube Music',
  applePodcasts: 'Apple Podcasts',
  overcast: 'Overcast',
  pocketCasts: 'Pocket Casts',
  youtube: 'YouTube',
  soundcloud: 'SoundCloud',
  mixcloud: 'Mixcloud',
  nts: 'NTS',
  bandcamp: 'Bandcamp',
  tidal: 'Tidal',
  deezer: 'Deezer',
  other: 'a web page',
};

function describeLink(p: ParsedLink) {
  const where = LINK_PLACES[p.service];
  if (p.service === 'other') return 'a web page';
  if (p.kind === 'track') return `a song on ${where} (it'll find the album it's on)`;
  if (p.kind === 'video') return `a video on ${where}`;
  if (p.kind === 'mix') return `a mix on ${where}`;
  if (p.kind === 'show' && (p.service === 'soundcloud' || p.service === 'mixcloud')) return `a whole profile on ${where}. Open the one you mean and paste its link`;
  if (p.kind === 'show' && p.service === 'nts') return `a whole show on NTS. Open the episode you mean and paste its link`;
  if (p.kind === 'show') return `a whole show on ${where}. Search for the show under Podcasts and pick an episode`;
  if (p.kind === 'episode' || isPodcastLink(p)) return `an episode on ${where}`;
  return `${p.kind === 'album' ? 'an album' : 'something'} on ${where}`;
}

function EpisodeRow({ e, withShow, onPress, busy }: { e: EpisodeCandidate; withShow: boolean; onPress: () => void; busy: boolean }) {
  return <ResultRow art={e.artworkUrl} title={e.title} details={[withShow ? e.show : null, e.released ? shortDate(e.released) : null]} length={lengthLabel(e.durationMs)} onPress={onPress} busy={busy} />;
}

/**
 * What you've lined up in each group, in order. The arrows move one up or down. A queue with picks in it is
 * the first thing on the page ('top'); an empty one only explains itself, so it waits below the search ('bottom')
 * rather than pushing the search down. On a wide window it has a column of its own, full or empty, so it takes no `place`.
 */
function Queue({ place }: { place?: 'top' | 'bottom' }) {
  const { data: queue, error, reload, setData } = useApi<QueuedRec[]>('/queue');
  const { data: groups } = useApi<Group[]>('/groups');
  const c = useColors();
  if (error && !queue) return <ErrorNote message={error} onRetry={reload} />;
  if (!queue || !groups) return place === 'bottom' ? null : <QueueSkeleton clubs={groups?.length} />;
  if (place && (queue.length === 0) !== (place === 'bottom')) return null;
  if (queue.length === 0) {
    return (
      <Section title="Your queue">
        <Card style={{ gap: space.sm }}>
          <Row gap={space.sm}>
            <Icon name="queue" size={18} color={c.accent} />
            <T v="heading">Nothing lined up yet</T>
          </Row>
          <T soft>Your picks wait here until their day comes. You can reorder or remove them before then.</T>
        </Card>
      </Section>
    );
  }
  const move = async (groupId: string, id: string, by: -1 | 1) => {
    const list = queue.filter((r) => r.groupId === groupId);
    const i = list.findIndex((r) => r.id === id);
    const j = i + by;
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]];
    setData(queue.map((r) => (r.groupId === groupId ? list.shift()! : r)));
    const order = queue.filter((r) => r.groupId === groupId).map((r) => r.id);
    [order[i], order[j]] = [order[j], order[i]];
    try {
      await put(`/groups/${groupId}/queue`, { order });
    } catch (e) {
      notify("Couldn't change the order", messageOf(e));
    } finally {
      invalidate();
    }
  };
  return (
    <>
      {groups
        .filter((g) => queue.some((r) => r.groupId === g.id))
        .map((g) => {
          const list = queue.filter((r) => r.groupId === g.id);
          return (
            <Section
              key={g.id}
              leading={groups.length > 1 ? <ClubTile name={g.name} color={g.color} size={24} /> : undefined}
              title={g.mode === 'club' ? `Your picks for ${g.name}` : groups.length > 1 ? `Your queue in ${g.name}` : 'Your queue'}
              action={
                <T v="small" soft style={{ flexShrink: 0 }}>
                  {linedUpIn(queue, g.id).length} of {QUEUE_MAX} lined up
                </T>
              }
            >
              <Card style={{ gap: space.lg }}>
                {list.map((r, i) => (
                  <View key={r.id} style={{ gap: space.sm }}>
                    <QueueRow r={r} club={g.mode === 'club'} next={r.id === nextUpIn(queue, g.id)} first={i === 0} last={i === list.length - 1} onMove={(by) => void move(g.id, r.id, by)} />
                    {r.held ? <HeldPick rec={r} club={g.name} /> : null}
                  </View>
                ))}
              </Card>
            </Section>
          );
        })}
    </>
  );
}

/** The two arrows touch, so each takes taps from around it but not from the other. */
const ARROW_REACH = reach(30);

function QueueRow({ r, club, next, first, last, onMove }: { r: QueuedRec; club: boolean; next: boolean; first: boolean; last: boolean; onMove: (by: -1 | 1) => void }) {
  const c = useColors();
  const to = club && !r.held ? 'On your turn' : r.to ? `For ${r.to.name}` : 'For everyone';
  return (
    <Row gap={space.md}>
      <Pressable onPress={() => router.push(`/rec/${r.id}`)} style={({ pressed }) => ({ flex: 1, flexDirection: 'row', gap: space.md, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
        <AlbumArt uri={r.album.artworkUrl} size={52} radius={6} />
        <View style={{ flex: 1 }}>
          <T numberOfLines={1} style={{ fontFamily: font.semi }}>
            {r.album.title}
          </T>
          <T v="small" soft numberOfLines={1}>
            {r.album.artist}
          </T>
          <Row gap={6} wrap style={{ marginTop: next ? 4 : 0 }}>
            {next ? <Badge label="Next up" /> : null}
            <T v="small" soft numberOfLines={1} style={{ flexShrink: 1 }}>
              {to}
            </T>
          </Row>
          {!club && !r.to && r.deliveredTo.length ? (
            <T v="small" soft numberOfLines={1}>
              Sent to {r.deliveredTo.map((p) => p.name).join(', ')}
            </T>
          ) : null}
        </View>
      </Pressable>
      <View>
          <IconButton icon="chevronUp" label="Move up" size={18} hitSlop={{ ...ARROW_REACH, bottom: 0 }} color={first ? c.border : c.inkSoft} onPress={() => !first && onMove(-1)} />
          <IconButton icon="chevronDown" label="Move down" size={18} hitSlop={{ ...ARROW_REACH, top: 0 }} color={last ? c.border : c.inkSoft} onPress={() => !last && onMove(1)} />
      </View>
    </Row>
  );
}

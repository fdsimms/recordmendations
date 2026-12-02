/**
 * Send: find an album (search the catalog, or paste a link from any service) and line it up, plus
 * your queue in each group, in the order it will go out.
 */
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { parseMusicLink } from '../../shared/links';
import type { Album, AlbumCandidate, Group, QueuedRec } from '../../shared/types';
import { get, messageOf, post, put } from '../lib/api';
import { invalidate, useApi } from '../lib/useApi';
import { AlbumArt } from '../ui/AlbumArt';
import { Icon } from '../ui/Icon';
import { Button, Card, ErrorNote, Field, IconButton, Loading, Row, Screen, Section, T } from '../ui/kit';
import { font, space, useColors } from '../ui/theme';

export function SendScreen() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<AlbumCandidate[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isLink = !!parseMusicLink(q);
  const seq = useRef(0);

  useEffect(() => {
    setError(null);
    const term = q.trim();
    if (!term || isLink) {
      setResults(null);
      return;
    }
    const mine = ++seq.current;
    setSearching(true);
    const t = setTimeout(() => {
      get<AlbumCandidate[]>(`/albums/search?q=${encodeURIComponent(term)}`)
        .then((r) => mine === seq.current && setResults(r))
        .catch((e) => mine === seq.current && setError(messageOf(e)))
        .finally(() => mine === seq.current && setSearching(false));
    }, 350);
    return () => clearTimeout(t);
  }, [q, isLink]);

  const choose = async (body: { appleId?: string; url?: string }, key: string) => {
    setOpening(key);
    setError(null);
    try {
      const album = await post<Album>('/albums/resolve', body);
      router.push({ pathname: '/compose', params: { albumId: album.id, groupId: groupId ?? '' } });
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

  return (
    <Screen topInset keyboard>
      <T v="display">Send an album</T>
      <View style={{ gap: space.sm }}>
        <Field
          value={q}
          onChangeText={setQ}
          placeholder="Search, or paste a link from any app"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          clearButtonMode="while-editing"
          onSubmitEditing={() => isLink && void choose({ url: q }, 'link')}
        />
        {!q ? (
          <Row>
            <Button label="Paste a link" kind="ghost" small icon="link" onPress={() => void paste()} />
          </Row>
        ) : null}
      </View>
      {error ? <ErrorNote message={error} /> : null}
      {isLink ? (
        <Card>
          <T>That's a link to {describeLink(q)}.</T>
          <Button label="Find this album" onPress={() => void choose({ url: q }, 'link')} busy={opening === 'link'} />
        </Card>
      ) : null}
      {searching && !results ? <Loading /> : null}
      {results ? (
        results.length === 0 ? (
          <T soft>Nothing in the catalog matches “{q.trim()}”. Try the artist's name too, or paste a link from your music app.</T>
        ) : (
          <View style={{ gap: space.sm }}>
            {results.map((r) => (
              <ResultRow key={r.appleId} r={r} busy={opening === r.appleId} onPress={() => void choose({ appleId: r.appleId! }, r.appleId!)} />
            ))}
          </View>
        )
      ) : null}
      {!q ? <Queue /> : null}
    </Screen>
  );
}

function describeLink(text: string) {
  const p = parseMusicLink(text)!;
  const where = { spotify: 'Spotify', appleMusic: 'Apple Music', youtubeMusic: 'YouTube Music', bandcamp: 'Bandcamp', tidal: 'Tidal', deezer: 'Deezer', other: 'a web page' }[p.service];
  return p.kind === 'track' ? `a song on ${where} (it'll find the album it's on)` : p.service === 'other' ? 'a web page' : `${p.kind === 'album' ? 'an album' : 'something'} on ${where}`;
}

function ResultRow({ r, onPress, busy }: { r: AlbumCandidate; onPress: () => void; busy: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: 4, opacity: pressed || busy ? 0.6 : 1 })}>
      <AlbumArt uri={r.artworkUrl} size={56} radius={6} />
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontFamily: font.semi }}>
          {r.title}
        </T>
        <T v="small" soft numberOfLines={1}>
          {r.artist}
          {r.year ? ` · ${r.year}` : ''}
          {r.trackCount ? ` · ${r.trackCount} songs` : ''}
        </T>
      </View>
      <Icon name="chevronRight" size={18} color={c.inkFaint} />
    </Pressable>
  );
}

/** What you've lined up in each group, in order. The arrows move one up or down. */
function Queue() {
  const { data: queue, error, reload, setData } = useApi<QueuedRec[]>('/queue');
  const { data: groups } = useApi<Group[]>('/groups');
  if (error && !queue) return <ErrorNote message={error} onRetry={reload} />;
  if (!queue || !groups) return null;
  if (queue.length === 0) {
    return (
      <Section title="Your queue">
        <T soft>Nothing lined up. Anything you add waits here until it's someone's album of the day.</T>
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
            <Section key={g.id} title={g.mode === 'club' ? `Your picks for ${g.name}` : groups.length > 1 ? `Your queue in ${g.name}` : 'Your queue'}>
              <Card style={{ gap: space.md }}>
                {list.map((r, i) => (
                  <QueueRow key={r.id} r={r} club={g.mode === 'club'} first={i === 0} last={i === list.length - 1} onMove={(by) => void move(g.id, r.id, by)} />
                ))}
              </Card>
            </Section>
          );
        })}
    </>
  );
}

function QueueRow({ r, club, first, last, onMove }: { r: QueuedRec; club: boolean; first: boolean; last: boolean; onMove: (by: -1 | 1) => void }) {
  const c = useColors();
  const to = club ? 'On your turn' : r.to ? `For ${r.to.name}` : r.deliveredTo.length ? `For everyone · ${r.deliveredTo.map((p) => p.name).join(', ')} got it` : 'For everyone';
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
          <T v="small" color={first ? c.accent : c.inkSoft} numberOfLines={1}>
            {first ? 'Next up · ' : ''}
            {to}
          </T>
        </View>
      </Pressable>
      <View>
          <IconButton icon="chevronUp" label="Move up" size={18} color={first ? c.border : c.inkSoft} onPress={() => !first && onMove(-1)} />
          <IconButton icon="chevronDown" label="Move down" size={18} color={last ? c.border : c.inkSoft} onPress={() => !last && onMove(1)} />
      </View>
    </Row>
  );
}

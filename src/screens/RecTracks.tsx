/**
 * An album's songs. The sender's favorites are highlighted, each with what they said about it. For an
 * Apple Music album that plays in the app a row is a button: tap a track to play from it, and the
 * playing one opens into a panel with the controls (useAlbumPlayback). The hearts are your own favorites.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { lyricsSearchUrl } from '../../shared/links';
import { trackKey, type Delivery, type Me, type Person, type RecDetail, type Review, type Track } from '../../shared/types';
import { useAlbumPlayback } from '../lib/albumPlayback';
import { messageOf, patch } from '../lib/api';
import { notify } from '../lib/confirm';
import { openLink } from '../lib/open';
import { duration } from '../ui/Album';
import { PlayPause, TrackScrubber, TrackSkips } from '../ui/AlbumTrackControls';
import { Highlight } from '../ui/Highlight';
import { Icon } from '../ui/Icon';
import { Column, Row, Section, T, tap } from '../ui/kit';
import { markPad } from '../ui/marks';
import { MarkSwatch } from '../ui/MarkSwatch';
import { font, radius, size, space, useColors } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';

export function Tracklist({ recId, album, me, mine, reviews, pickedBy, onChange }: { recId: string; album: RecDetail['album']; me: Me; mine: Delivery | null; reviews: Review[]; pickedBy: { from: Person; keys: string[]; lines: Record<string, string>; own: boolean }; onChange: (d: Delivery) => void }) {
  const c = useColors();
  const playback = useAlbumPlayback(recId, album, me);
  const { tracks } = album;
  const discs = new Set(tracks.map((t) => t.disc)).size > 1;
  const favs = new Set(mine?.mine.favoriteTracks ?? []);
  const toggle = async (key: string) => {
    if (!mine) return;
    const next = favs.has(key) ? [...favs].filter((k) => k !== key) : [...favs, key];
    onChange({ ...mine, mine: { ...mine.mine, favoriteTracks: next } });
    try {
      onChange(await patch<Delivery>(`/deliveries/${mine.id}`, { favoriteTracks: next }));
    } catch (e) {
      onChange(mine);
      notify("Couldn't save that", messageOf(e));
    }
  };
  // Playing something that isn't one of the listed tracks (or an album with none listed): its controls still show, above the rows.
  const orphan = playback?.current && playback.index < 0 ? playback : null;
  if (!tracks.length && !orphan) return null;
  const marked = tracks.some((t) => pickedBy.keys.includes(trackKey(t)));
  const panel = { backgroundColor: c.fill, borderRadius: radius.md, marginHorizontal: -space.md, paddingHorizontal: space.md, paddingVertical: space.md, gap: space.xs } as const;

  const row = (t: Track, i: number) => {
    const key = trackKey(t);
    const loved = pickedBy.keys.includes(key);
    const lovedBy = reviews.filter((r) => r.favoriteTracks.includes(key)).map((r) => r.name);
    const current = !!playback?.current && playback.index === i;
    const said = pickedBy.lines[key];
    const lead = (
      <>
        {current ? (
          <PlayPause playing={playback.current!.playing} />
        ) : (
          <T v="small" soft style={{ width: discs ? 34 : 22, fontVariant: ['tabular-nums'] }}>
            {discs ? `${t.disc}.${t.number}` : t.number}
          </T>
        )}
        <View style={{ flex: 1, alignItems: 'flex-start' }}>
          {loved && !current ? (
            // The mark reaches out past the words, so they still line up with the other titles.
            <View style={{ marginLeft: -markPad(size.track) }}>
              <Highlight kind="title" size={size.track} face={font.note}>
                {t.title}
              </Highlight>
            </View>
          ) : (
            <T v="track" numberOfLines={2}>
              {t.title}
            </T>
          )}
          {said ? (
            <T v="small" soft>
              "{said}"
            </T>
          ) : null}
          {lovedBy.length ? (
            <T v="small" color={c.accent}>
              ♥ {lovedBy.join(', ')}
            </T>
          ) : null}
        </View>
      </>
    );
    const leadRow = { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 46, paddingVertical: space.sm } as const;
    const on = favs.has(key);
    return (
      <View key={key} style={current ? panel : undefined}>
        <Row gap={space.lg}>
          {playback ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${current && playback.current!.playing ? 'Pause' : 'Play'} ${t.title}${loved ? `. ${pickedBy.own ? 'Your' : `${pickedBy.from.name}'s`} favorite.` : ''}`}
              onPress={() => {
                tap();
                if (current) playback.toggle();
                else playback.playTrack(i);
              }}
              style={({ pressed }) => [leadRow, current && { gap: space.md, paddingVertical: 0 }, pressed && { opacity: 0.7 }]}
            >
              {lead}
            </Pressable>
          ) : (
            <View style={leadRow}>{lead}</View>
          )}
          {/* A list that plays keeps to the song you're hearing; one that doesn't has the lyrics of every song. */}
          {current || !playback ? (
            <Touch onPress={() => void openLink(lyricsSearchUrl(album.artist, t.title))} hitSlop={reach(20)} accessibilityRole="link" accessibilityLabel={`Lyrics for ${t.title}`}>
              <Icon name="lyrics" size={20} color={current ? c.ink : c.inkFaint} strokeWidth={1.8} />
            </Touch>
          ) : null}
          {/* Digits of one width, so the buttons beside them line up down the list. */}
          {current ? null : (
            <T v="small" soft style={{ minWidth: 34, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
              {duration(t.ms)}
            </T>
          )}
          {mine ? (
            <Touch onPress={() => void toggle(key)} hitSlop={reach(20)} accessibilityRole="checkbox" aria-checked={on} accessibilityLabel={`Favorite ${t.title}`}>
              <Icon name="heart" size={20} color={on ? c.star : c.inkFaint} fill={on ? c.star : undefined} />
            </Touch>
          ) : null}
        </Row>
        {current ? <TrackScrubber playback={playback} /> : null}
      </View>
    );
  };

  return (
    <Column>
      <Section big title={tracks.length ? 'Tracks' : 'Now playing'}>
        <View style={{ gap: space.md, marginTop: -space.sm }}>
          {marked ? (
            <Row gap={space.sm}>
              <MarkSwatch />
              <T v="small" soft>
                {pickedBy.own ? 'Your' : `${pickedBy.from.name}'s`} favorites
              </T>
            </Row>
          ) : null}
          {playback && tracks.length && !playback.current ? (
            <T v="small" soft>
              Tap a track to play it.
            </T>
          ) : null}
          {orphan ? (
            <View style={panel}>
              <T v="track" numberOfLines={1}>
                {orphan.current!.title}
              </T>
              <TrackScrubber playback={orphan} />
              <TrackSkips playback={orphan} />
            </View>
          ) : null}
          <View>{tracks.map(row)}</View>
        </View>
      </Section>
    </Column>
  );
}

/**
 * Where a pick plays: an album on the record player, a podcast episode on the tape deck, a YouTube
 * video on the TV. Opened by pressing play on a pick (usePickPlay) unless they're off in Settings.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { useWindowDimensions } from 'react-native';
import { playerFor, youtubeId } from '../../shared/embed';
import { recPath } from '../../shared/recPath';
import type { RecDetail } from '../../shared/types';
import type { Deck } from '../lib/pickPlay';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { wrapOn } from '../lib/wrapped';
import { AlbumTheme, rememberedColors, statusBarOver, useAlbumColors, usePageLook } from '../ui/AlbumTheme';
import { ErrorNote } from '../ui/kit';
import { space, useIsWide } from '../ui/theme';
import { DECK as TAPE_DECK } from '../ui/tape/TapeDeck';
import { DECK } from '../ui/turntable/Turntable';
import { Page, type PlayerProps } from './PlayParts';
import { ModalPlayerBars } from '../ui/PlayerBars';
import { BIGGEST, RecordPlayer } from './RecordPlayer';
import { TapePlayer } from './TapePlayer';
import { RecordPlayerSkeleton, TapeDeckSkeleton, TvSkeleton } from './Skeletons';
import { Tv, tvWidth } from './Tv';

export function PlayScreen() {
  // Which machine it is comes with the link, so the right one shows, and the TV's room is dark, before the pick has loaded.
  const { id, start, tv, tape } = useLocalSearchParams<{ id: string; start?: string; tv?: string; tape?: string }>();
  const me = useMe();
  const { data, error, reload, setData } = useApi<RecDetail>(`/recs/${id}`);
  const wrapped = !!data?.myDelivery && !!wrapOn(data.myDelivery);
  const dark = tv === '1' || (data && youtubeId(data.album)) ? 'dark' : undefined;
  const colors = useAlbumColors(wrapped ? null : data ? data.album.coverColors : rememberedColors(id), dark);
  usePageLook(colors, colors && statusBarOver(null, colors, true));
  // A pick that hasn't been opened is opened on its own page first.
  if (wrapped) return <Redirect href={recPath(id)} />;
  return (
    <AlbumTheme colors={colors}>
      {data ? <Machine rec={data} me={me} start={start === '1'} onRated={(d) => setData({ ...data, myDelivery: d })} /> : <Page>{error ? <ErrorNote message={error} onRetry={reload} /> : <Waiting deck={tv === '1' ? 'tv' : tape === '1' ? 'tape' : 'record'} />}</Page>}
      <ModalPlayerBars />
    </AlbumTheme>
  );
}

/** The machine it plays on, before the pick is here. */
function Waiting({ deck }: { deck: Deck }) {
  const wide = useIsWide();
  const window = useWindowDimensions();
  if (deck === 'tv') return <TvSkeleton width={tvWidth(window.width, wide)} />;
  const { width } = deck === 'tape' ? TAPE_DECK : DECK;
  const k = Math.min(BIGGEST, (window.width - space.lg * 2) / width);
  return deck === 'tape' ? <TapeDeckSkeleton k={k} /> : <RecordPlayerSkeleton k={k} />;
}

function Machine(props: PlayerProps) {
  const { album } = props.rec;
  const video = youtubeId(album);
  if (video) return <Tv {...props} video={video} />;
  const player = playerFor(album, props.me);
  if (player?.type === 'audio') return <TapePlayer {...props} url={player.url} />;
  return <RecordPlayer {...props} />;
}

/**
 * Where a pick plays: an album on the record player, a podcast episode on the tape deck, a YouTube
 * video on the TV. Opened by pressing play on a pick (usePickPlay) unless they're off in Settings.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { playerFor, youtubeId } from '../../shared/embed';
import { recPath } from '../../shared/recPath';
import type { RecDetail } from '../../shared/types';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { wrapOn } from '../lib/wrapped';
import { AlbumTheme, rememberedColors, statusBarOver, useAlbumColors, usePageLook } from '../ui/AlbumTheme';
import { ErrorNote, Loading } from '../ui/kit';
import { Page, type PlayerProps } from './PlayParts';
import { ModalPlayerBars } from '../ui/PlayerBars';
import { RecordPlayer } from './RecordPlayer';
import { TapePlayer } from './TapePlayer';
import { Tv } from './Tv';

export function PlayScreen() {
  // `tv` is known before the pick has loaded, so the TV's dark room doesn't start out light.
  const { id, start, tv } = useLocalSearchParams<{ id: string; start?: string; tv?: string }>();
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
      {data ? <Machine rec={data} me={me} start={start === '1'} onRated={(d) => setData({ ...data, myDelivery: d })} /> : <Page>{error ? <ErrorNote message={error} onRetry={reload} /> : <Loading />}</Page>}
      <ModalPlayerBars />
    </AlbumTheme>
  );
}

function Machine(props: PlayerProps) {
  const { album } = props.rec;
  const video = youtubeId(album);
  if (video) return <Tv {...props} video={video} />;
  const player = playerFor(album, props.me);
  if (player?.type === 'audio') return <TapePlayer {...props} url={player.url} />;
  return <RecordPlayer {...props} />;
}

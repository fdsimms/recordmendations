/**
 * Sending one album: which group, who it's for, and a note on why. Opened from Send with the album
 * already found. The share sheet's card (targets/share/ShareViewController.swift) is the same form
 * in Swift: keep the two saying the same things.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { groupTakes, kindNoun, QUEUE_MAX, REC_MEANING_MAX, REC_NOTE_MAX, type Album, type Group, type QueuedRec, type TodayView } from '../../shared/types';
import { upcomingDayLabel } from '../../shared/day';
import { keepPlaylist } from '../lib/favoritesPlaylist';
import { messageOf, post } from '../lib/api';
import { linedUpIn } from '../lib/queue';
import { useMe } from '../lib/session';
import { useLastWrap } from '../lib/lastWrap';
import { invalidate, useApi } from '../lib/useApi';
import { AlbumFacts, AlbumTitle } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { ArtGlow } from '../ui/ArtGlow';
import { Button, Choice, ErrorNote, Field, Screen, T } from '../ui/kit';
import { showToast } from '../ui/Toast';
import { ReplacePick } from '../ui/ReplacePick';
import { TrackPicker } from '../ui/TrackPicker';
import { READABLE, space } from '../ui/theme';
import { WrapChoice } from '../ui/wrap/WrapChoice';
import { ComposeSkeleton } from './Skeletons';

export function ComposeScreen() {
  const me = useMe();
  const { albumId, groupId: preferred } = useLocalSearchParams<{ albumId: string; groupId?: string }>();
  const { data: allGroups } = useApi<Group[]>('/groups');
  const { data: today } = useApi<TodayView>('/today');
  const { data: latestQueue, reload: reloadQueue } = useApi<QueuedRec[]>('/queue');
  const { data: a, error: albumError } = useApi<Album>(`/albums/${albumId}`);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const [note, setNote] = useState('');
  const [meaning, setMeaning] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [lines, setLines] = useState<Record<string, string>>({});
  const [wrap, setWrap] = useLastWrap();
  const [replacing, setReplacing] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Held still from the tap on: sending changes the queue, and the page would rearrange itself as it slides away.
  const heldQueue = useRef(latestQueue);
  if (!busy) heldQueue.current = latestQueue;
  const queue = heldQueue.current;
  // Only the groups that take this kind of pick (an albums-only group can't get an episode).
  const groups = a && allGroups ? allGroups.filter((g) => groupTakes(g.shares, a.kind)) : undefined;
  useEffect(() => {
    if (!groups || groupId) return;
    const g = groups.find((x) => x.id === preferred) ?? groups[0];
    if (g) setGroupId(g.id);
  }, [groups, preferred, groupId]);

  const group = groups?.find((g) => g.id === groupId) ?? null;
  const others = group?.members.filter((m) => m.id !== me.id) ?? [];
  const club = group?.mode === 'club';
  const clubToday = today?.groups.find((g) => g.group.id === group?.id);
  // What happens to a club pick depends on the day, so say which: the same state `deliverDue` goes by.
  const noun = a ? kindNoun(a.kind) : 'album';
  const nextLabel = clubToday && today ? upcomingDayLabel(clubToday.nextDropDay, today.dayKey) : '';
  const clubHint = !group || !clubToday || !today ? null : clubToday.group.paused ? `${group.name} is paused. If you add this ${noun}, it goes out when the club resumes.` : clubToday.openToday ? `If you add this ${noun}, it goes to everyone in ${group.name} today.` : clubToday.waiting.length > 0 ? `Other picks are lined up first. If you add this ${noun}, it goes to everyone in ${group.name} after them.` : `If you add this ${noun}, it goes to everyone in ${group.name} ${nextLabel === 'tomorrow' ? nextLabel : `on ${nextLabel}`}.`;
  // Two lined up at most (QUEUE_MAX), so another takes the place of one of them. Looked up in the queue
  // as it is now: the one chosen may have gone out since, or be in a club they've switched away from.
  const lined = group && queue ? linedUpIn(queue, group.id) : [];
  const full = lined.length >= QUEUE_MAX;
  const old = full ? lined.find((r) => r.id === replacing) : undefined;
  // In a pair there's one person to send to; in a bigger group, everyone by default.
  useEffect(() => {
    setTo(others.length === 1 ? others[0].id : null);
  }, [groupId, others.length]);

  if (albumError) return <Screen><ErrorNote message={albumError} /></Screen>;
  if (!groups || !a) return <Screen><ComposeSkeleton clubs={groups?.length} /></Screen>;
  if (groups.length === 0 && allGroups!.length > 0) {
    return (
      <Screen>
        <T level={2} v="heading">None of your clubs take {a.kind === 'episode' ? 'podcast episodes' : a.kind === 'album' ? 'albums' : 'videos and mixes'}</T>
        <T soft>Whoever started a club can change what it shares on the club's page, under "Shareables".</T>
        <Button label="Back" kind="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }
  if (groups.length === 0) {
    return (
      <Screen>
        <T level={2} v="heading">Start a club first</T>
        <T soft>Albums go to the people in a club. Start one and invite them.</T>
        <Button label="Start a club" onPress={() => router.replace('/group-new')} />
      </Screen>
    );
  }

  const send = async () => {
    if (!group || !a) return;
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ id: string; deliveredNow: boolean; replaced: boolean; queuedNote?: string }>('/recs', { groupId: group.id, albumId: a.id, toUserId: club ? null : to, note, meaning, favoriteTracks: favorites, favoriteLines: lines, wrap, replaces: old?.id });
      keepPlaylist(a, [], favorites);
      invalidate();
      const who = to ? others.find((o) => o.id === to)?.name : 'everyone';
      const noun = kindNoun(a.kind);
      router.back();
      const gone = old && r.replaced ? `It replaced ${old.album.title}.` : '';
      const sent = club ? `This is today's ${noun} in ${group.name}.` : who === 'everyone' ? `This is today's ${noun} for whoever didn't have one yet.` : `This is ${who}'s ${noun} for today.`;
      // The server says when it goes out. An older one doesn't, and then the title says enough.
      const queued = [gone, r.queuedNote].filter(Boolean).join(' ');
      showToast({
        artworkUrl: a.artworkUrl,
        wide: a.kind === 'video',
        title: r.deliveredNow ? 'Sent' : club ? 'Added to your picks' : 'Added to your queue',
        message: r.deliveredNow ? `${sent} ${gone}`.trim() : queued || undefined,
      });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
      // It may be refused because the queue moved on, so show it as it is now.
      void reloadQueue();
      // Or because the club now gives everyone the same pick, which this screen doesn't know yet.
      invalidate();
    }
  };

  return (
    <Screen keyboard backdrop={a.artworkUrl ? <ArtGlow uri={a.artworkUrl} /> : undefined}>
      <Stack.Screen options={{ title: 'New recordmendation' }} />
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        <AlbumArt uri={a.artworkUrl} size={a.kind === 'video' ? 280 : 180} wide={a.kind === 'video'} record={a.kind === 'album'} />
        <View style={{ alignSelf: 'stretch', gap: space.md }}>
          <AlbumTitle album={a} level={2} width={Math.min(width, READABLE) - (space.xl - 4) * 2} />
          <AlbumFacts album={a} />
        </View>
      </View>
      {groups.length > 1 ? (
        <View style={{ gap: space.lg }}>
          <T level={2} v="label">Club</T>
          <Choice options={groups.map((g) => ({ value: g.id as string | null, label: g.name, color: g.color }))} value={groupId} onChange={(v) => setGroupId(v)} />
        </View>
      ) : null}
      {club ? (
        clubHint ? <T soft>{clubHint}</T> : null
      ) : others.length > 1 ? (
        <View style={{ gap: space.lg }}>
          <T level={2} v="label">For</T>
          <Choice options={[{ value: null as string | null, label: 'Everyone' }, ...others.map((o) => ({ value: o.id as string | null, label: o.name }))]} value={to} onChange={setTo} />
          <T v="small" soft>
            {to ? 'Only they get it.' : 'Each of them gets it on a day of its own, when it comes up in your queue.'}
          </T>
        </View>
      ) : others.length === 1 ? (
        <T soft>For {others[0].name}</T>
      ) : (
        <T soft>Nobody else is in {group?.name} yet. It'll wait in your queue until someone joins.</T>
      )}
      {full ? <ReplacePick album={a} group={group!} meId={me.id} queue={queue!} options={lined} value={old?.id ?? null} onChange={setReplacing} /> : null}
      <Field
        label="Why they'll like it"
        optional
        value={note}
        onChangeText={setNote}
        placeholder="e.g. Put this on for your run."
        multiline
        maxLength={REC_NOTE_MAX}
      />
      <Field
        label="What it means to me"
        optional
        value={meaning}
        onChangeText={setMeaning}
        placeholder="e.g. I played this on repeat the summer I moved."
        multiline
        maxLength={REC_MEANING_MAX}
      />
      {a.tracks.length > 0 ? (
        <View style={{ gap: space.md }}>
          <T level={2} v="label">My favorite tracks (optional)</T>
          <T v="small" soft>
            Check the ones you love most.
          </T>
          <TrackPicker tracks={a.tracks} value={favorites} onChange={setFavorites} lines={lines} onLinesChange={setLines} />
        </View>
      ) : null}
      <WrapChoice value={wrap} onChange={setWrap} />
      {error ? <ErrorNote message={error} /> : null}
      <Button label={`${full ? 'Replace and add' : 'Add'} to ${club ? 'my picks' : 'queue'}`} icon="send" onPress={() => void send()} busy={busy} disabled={!a || !group || (full && !old)} />
    </Screen>
  );
}

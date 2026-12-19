/**
 * Sending one album: which group, who it's for, and a note on why. Opened from Send with the album
 * already found. The share sheet's card (targets/share/ShareViewController.swift) is the same form
 * in Swift: keep the two saying the same things.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { groupTakes, kindNoun, QUEUE_MAX, REC_MEANING_MAX, REC_NOTE_MAX, type Album, type Group, type QueuedRec, type TodayView } from '../../shared/types';
import { upcomingDayLabel } from '../../shared/day';
import { linedUpIn } from './Send';
import { messageOf, post } from '../lib/api';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { AlbumFacts, AlbumTitle } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { ArtGlow } from '../ui/ArtGlow';
import { Button, Choice, ErrorNote, Field, Loading, Screen, T } from '../ui/kit';
import { showToast } from '../ui/Toast';
import { TrackPicker } from '../ui/TrackPicker';
import { space } from '../ui/theme';

export function ComposeScreen() {
  const me = useMe();
  const { albumId, groupId: preferred } = useLocalSearchParams<{ albumId: string; groupId?: string }>();
  const { data: allGroups } = useApi<Group[]>('/groups');
  const { data: today } = useApi<TodayView>('/today');
  const { data: queue } = useApi<QueuedRec[]>('/queue');
  const { data: a, error: albumError } = useApi<Album>(`/albums/${albumId}`);
  const [groupId, setGroupId] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [meaning, setMeaning] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [lines, setLines] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  // Two lined up at most (QUEUE_MAX): said here, before they've written a note for nothing.
  const full = !!group && !!queue && linedUpIn(queue, group.id) >= QUEUE_MAX;
  // In a pair there's one person to send to; in a bigger group, everyone by default.
  useEffect(() => {
    setTo(others.length === 1 ? others[0].id : null);
  }, [groupId, others.length]);

  if (albumError) return <Screen><ErrorNote message={albumError} /></Screen>;
  if (!groups || !a) return <Screen><Loading /></Screen>;
  if (groups.length === 0 && allGroups!.length > 0) {
    return (
      <Screen>
        <T v="heading">None of your clubs take {a.kind === 'episode' ? 'podcast episodes' : a.kind === 'album' ? 'albums' : 'videos and mixes'}</T>
        <T soft>Whoever started a club can change what it shares on the club's page, under "Shareables".</T>
        <Button label="Back" kind="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }
  if (groups.length === 0) {
    return (
      <Screen>
        <T v="heading">Start a club first</T>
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
      const r = await post<{ id: string; deliveredNow: boolean }>('/recs', { groupId: group.id, albumId: a.id, toUserId: to, note, meaning, favoriteTracks: favorites, favoriteLines: lines });
      invalidate();
      const who = to ? others.find((o) => o.id === to)?.name : 'everyone';
      const noun = kindNoun(a.kind);
      router.back();
      const cover = { artworkUrl: a.artworkUrl, wide: a.kind === 'video' };
      if (club) showToast({ ...cover, title: r.deliveredNow ? 'Sent' : 'Added to your picks', message: r.deliveredNow ? `This is today's ${noun} in ${group.name}.` : `This ${noun} goes to everyone in ${group.name} on your next turn.` });
      else showToast({ ...cover, title: r.deliveredNow ? 'Sent' : 'Added to your queue', message: r.deliveredNow ? `This is ${who === 'everyone' ? `today's ${noun} for whoever didn't have one yet` : `${who}'s ${noun} for today`}.` : `This ${noun} goes out after anything ahead of it in your queue.` });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Screen keyboard backdrop={a.artworkUrl ? <ArtGlow uri={a.artworkUrl} /> : undefined}>
      <Stack.Screen options={{ title: 'New recordmendation' }} />
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        <AlbumArt uri={a.artworkUrl} size={a.kind === 'video' ? 280 : 180} wide={a.kind === 'video'} record={a.kind === 'album'} />
        <View style={{ alignSelf: 'stretch', gap: space.md }}>
          <AlbumTitle album={a} big />
          <AlbumFacts album={a} />
        </View>
      </View>
      {groups.length > 1 ? (
        <View style={{ gap: space.lg }}>
          <T v="label">Club</T>
          <Choice options={groups.map((g) => ({ value: g.id as string | null, label: g.name, color: g.color }))} value={groupId} onChange={(v) => setGroupId(v)} />
        </View>
      ) : null}
      {club ? (
        clubHint ? <T soft>{clubHint}</T> : null
      ) : others.length > 1 ? (
        <View style={{ gap: space.lg }}>
          <T v="label">For</T>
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
      <Field
        label="Why they'll like it"
        optional
        value={note}
        onChangeText={setNote}
        placeholder="e.g. Put this on for your run."
        multiline
        maxLength={REC_NOTE_MAX}
        hint={`${note.length}/${REC_NOTE_MAX}`}
      />
      <Field
        label="What it means to me"
        optional
        value={meaning}
        onChangeText={setMeaning}
        placeholder="e.g. I played this on repeat the summer I moved."
        multiline
        maxLength={REC_MEANING_MAX}
        hint={`${meaning.length}/${REC_MEANING_MAX}`}
      />
      {a.tracks.length > 0 ? (
        <View style={{ gap: space.md }}>
          <T v="label">My favorite tracks (optional)</T>
          <T v="small" soft>
            Check the ones you love most.
          </T>
          <TrackPicker tracks={a.tracks} value={favorites} onChange={setFavorites} lines={lines} onLinesChange={setLines} />
        </View>
      ) : null}
      {full ? (
        <T soft>
          You already have {QUEUE_MAX} lined up for {others.length === 1 && !club ? others[0].name : group?.name}. Add another once one of them goes out.
        </T>
      ) : null}
      {error ? <ErrorNote message={error} /> : null}
      <Button label={club ? 'Add to my picks' : 'Add to queue'} icon="send" onPress={() => void send()} busy={busy} disabled={!a || !group || full} />
    </Screen>
  );
}

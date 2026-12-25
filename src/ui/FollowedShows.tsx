/**
 * The shows someone follows, on Send's Podcasts tab: the list with how many episodes are new, one
 * show's episodes to pick from, and the buttons that follow a show (from search, or by RSS link).
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { shortDate } from '../../shared/day';
import type { FollowedEpisode, FollowedShow } from '../../shared/types';
import { del, messageOf, post } from '../lib/api';
import { notify } from '../lib/confirm';
import { invalidate, useApi } from '../lib/useApi';
import { lengthLabel } from './Album';
import { AlbumArt } from './AlbumArt';
import { Button, Card, ErrorNote, Row, Section, T } from './kit';
import { ResultRow, ResultRowBones } from './ResultRow';
import { Skeleton } from './Skeleton';
import { space } from './theme';

const newLabel = (n: number) => (n ? `${n} new ${n === 1 ? 'episode' : 'episodes'}` : null);

export function FollowedShows({ onPick, busyKey }: { onPick: (followId: string, guid: string) => void; busyKey: string | null }) {
  const { data: follows, error, reload } = useApi<FollowedShow[]>('/follows');
  const [open, setOpen] = useState<{ show: FollowedShow; episodes: FollowedEpisode[] | null; error: string | null } | null>(null);
  const [leaving, setLeaving] = useState(false);

  const show = async (s: FollowedShow) => {
    setOpen({ show: s, episodes: null, error: null });
    // Only if this show is still the one open when the answer comes.
    const put = (episodes: FollowedEpisode[] | null, error: string | null) => setOpen((now) => (now?.show.id === s.id ? { show: s, episodes, error } : now));
    try {
      put(await post<FollowedEpisode[]>(`/follows/${s.id}/open`), null);
      invalidate();
    } catch (e) {
      put(null, messageOf(e));
    }
  };

  const unfollow = async (s: FollowedShow) => {
    setLeaving(true);
    try {
      await del(`/follows/${s.id}`);
      setOpen(null);
      invalidate();
    } catch (e) {
      notify(`Couldn't unfollow ${s.title}`, messageOf(e));
    } finally {
      setLeaving(false);
    }
  };

  if (open) {
    return (
      <View style={{ gap: space.lg }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Button label="Followed shows" kind="ghost" small icon="chevronUp" onPress={() => setOpen(null)} />
          <Button label="Unfollow" kind="ghost" small busy={leaving} onPress={() => void unfollow(open.show)} />
        </Row>
        <Row gap={space.md}>
          <AlbumArt uri={open.show.artworkUrl} size={64} radius={8} />
          <View style={{ flex: 1 }}>
            <T v="heading" numberOfLines={2}>
              {open.show.title}
            </T>
            <T v="small" soft>
              {open.show.artist}
            </T>
          </View>
        </Row>
        {open.error ? <ErrorNote message={open.error} onRetry={() => void show(open.show)} /> : !open.episodes ? <EpisodesSkeleton /> : null}
        {open.episodes?.map((e) => (
          <ResultRow
            key={e.guid}
            art={e.artworkUrl}
            title={e.title}
            details={[e.isNew ? 'New' : null, e.released ? shortDate(e.released) : null]}
            length={lengthLabel(e.durationMs)}
            busy={busyKey === e.guid}
            onPress={() => onPick(open.show.id, e.guid)}
          />
        ))}
      </View>
    );
  }
  if (error && !follows) return <ErrorNote message={error} onRetry={reload} />;
  if (!follows?.length) return null;
  return (
    <Section title="Followed shows">
      <View style={{ gap: space.md }}>
        {follows.map((s) => (
          <ResultRow key={s.id} art={s.artworkUrl} title={s.title} details={[s.artist, newLabel(s.newCount)]} busy={false} onPress={() => void show(s)} />
        ))}
      </View>
    </Section>
  );
}

function EpisodesSkeleton() {
  return (
    <Skeleton label="Loading episodes">
      {[0, 1, 2, 3, 4].map((i) => (
        <ResultRowBones key={i} i={i} />
      ))}
    </Skeleton>
  );
}

/** Follow or unfollow a show picked from search. */
export function FollowButton({ showId, title }: { showId: string; title: string }) {
  const { data: follows, error } = useApi<FollowedShow[]>('/follows');
  const [busy, setBusy] = useState(false);
  const followed = follows?.find((s) => s.showId === showId);
  if (!follows && error) return null;
  const toggle = async () => {
    setBusy(true);
    try {
      if (followed) await del(`/follows/${followed.id}`);
      else await post('/follows', { showId });
      invalidate();
    } catch (e) {
      notify(followed ? `Couldn't unfollow ${title}` : `Couldn't follow ${title}`, messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row>
      <Button label={followed ? 'Unfollow' : 'Follow'} kind="secondary" small busy={busy || !follows} onPress={() => void toggle()} />
    </Row>
  );
}

/** Under a pasted web link on the Podcasts tab: follow it, if it's a show's RSS feed. */
export function FollowFeed({ url, onFollowed, onFind, finding }: { url: string; onFollowed: () => void; onFind: () => void; finding: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ url: string; message: string } | null>(null);
  const follow = async () => {
    setBusy(true);
    setError(null);
    try {
      await post('/follows', { feedUrl: url.trim() });
      invalidate();
      onFollowed();
    } catch (e) {
      setError({ url, message: messageOf(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card style={{ gap: space.md }}>
      <T>That's a web link. If it's a show's RSS feed, you can follow it.</T>
      <Button label="Follow this feed" busy={busy} onPress={() => void follow()} />
      <Button label="Find an episode at this link" kind="ghost" busy={finding} onPress={onFind} />
      {error && error.url === url ? <ErrorNote message={error.message} /> : null}
    </Card>
  );
}

/**
 * One album someone sent: where to play it, your own rating, note and favorite tracks (saved as you
 * go), what everyone else it reached thought, and the conversation about it. The sender also sees
 * who it's still on its way to, and can change their note or take it out of the queue.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { albumDayKey, dayLabel } from '../../shared/day';
import { lyricsSearchUrl } from '../../shared/links';
import type { RecSpot } from '../../shared/recPath';
import { COMMENT_MAX, kindNoun, NOTE_MAX, REC_MEANING_MAX, REC_NOTE_MAX, trackKey, type Delivery, type Me, type RecDetail, type Review, type Track } from '../../shared/types';
import { del, messageOf, patch, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { useAlbumPlayback } from '../lib/albumPlayback';
import { openLink } from '../lib/open';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { AlbumTrackControls, PlayingBars } from '../ui/AlbumTrackControls';
import { AlbumFacts, AlbumTitle, OpenButtons, OwnNote, SenderNote, duration } from '../ui/Album';
import { MediaPlayer, hasInAppPlayer } from '../ui/MediaPlayer';
import { MomentQuote, PinnedMoment } from '../ui/MomentQuote';
import { AlbumArt } from '../ui/AlbumArt';
import { ArtLightbox } from '../ui/ArtLightbox';
import { ArtGlow } from '../ui/ArtGlow';
import { Icon } from '../ui/Icon';
import { Avatar, Button, Card, Columns, Divider, ErrorNote, Field, IconButton, Loading, Row, Screen, Section, T, tap } from '../ui/kit';
import { Spot, useLanding } from '../ui/Landing';
import { ReportButton } from '../ui/Moderation';
import { FavoriteTracks, SenderChip } from '../ui/SenderChip';
import { ScrolledTitle, useTitleOnScroll } from '../ui/ScrolledTitle';
import { Stars, ratingWord } from '../ui/Stars';
import { TrackPicker } from '../ui/TrackPicker';
import { font, radius, space, useColors, useIsWide } from '../ui/theme';

export function RecScreen() {
  const { id, at } = useLocalSearchParams<{ id: string; at?: RecSpot }>();
  const landing = useLanding(at);
  const me = useMe();
  const { data, error, reload, setData } = useApi<RecDetail>(`/recs/${id}`);
  const wide = useIsWide();
  // The moment of an episode pinned from its transcript, waiting to go with the next comment.
  const [pin, setPin] = useState<number | null>(null);
  const [artOpen, setArtOpen] = useState(false);
  // The page's own title is about 220 points down; once it is under the header, the header names the album.
  const { shown: titleShown, onScroll } = useTitleOnScroll(220);

  useEffect(() => {
    void post(`/recs/${id}/read`).catch(() => undefined);
  }, [id, data?.comments.length]);

  if (error && !data) {
    return (
      <Screen>
        <ErrorNote message={error} onRetry={reload} />
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  const todayKey = albumDayKey(new Date(), me.timeZone, me.dropHour);
  const mine = data.myDelivery;
  const isSender = data.from.id === me.id;
  const others = data.reviews.filter((r) => r.userId !== me.id);
  const setMine = (d: Delivery) => setData({ ...data, myDelivery: d });
  const club = data.club;
  const ratings = data.reviews.map((r) => r.rating).filter((n): n is number => !!n);

  // On a wide window the album and its tracks sit beside your review and the conversation.
  const intro = (
    <>
      <View style={{ alignItems: 'center' }}>
        <Pressable onPress={() => setArtOpen(true)} disabled={!data.album.artworkUrl} accessibilityRole="imagebutton" accessibilityLabel="View the cover full size">
          <AlbumArt
            uri={data.album.artworkUrl}
            size={data.album.kind === 'video' ? 320 : 240}
            wide={data.album.kind === 'video'}
            record={data.album.kind === 'album' && !!mine && mine.dayKey === todayKey}
          />
        </Pressable>
      </View>
      {artOpen ? <ArtLightbox uri={data.album.artworkUrl} wide={data.album.kind === 'video'} onClose={() => setArtOpen(false)} /> : null}
      <Row style={{ justifyContent: 'space-between' }}>
        <SenderChip rec={data} meId={me.id} />
        {!isSender ? <ReportButton target={{ kind: 'rec', id: data.id }} who={data.from} onBlocked={() => router.back()} /> : null}
      </Row>
      <View style={{ gap: space.md }}>
        <AlbumTitle album={data.album} big />
        <AlbumFacts album={data.album} />
        {mine ? (
          <T v="small" soft>
            {arrivedLabel(mine.dayKey, todayKey)}
          </T>
        ) : null}
      </View>
      {isSender ? <SenderTools rec={data} onChanged={reload} /> : <SenderNote note={data.note} from={data.from.name} meaning={data.meaning} />}
      {!isSender ? <FavoriteTracks name={data.from.name} tracks={data.album.tracks} keys={data.favoriteTracks} lines={data.favoriteLines} /> : null}
      <Spot landing={landing} name="player">
        <MediaPlayer recId={data.id} album={data.album} me={me} pin={{ onPin: setPin, pinnedAt: pin }} />
      </Spot>
      <OpenButtons album={data.album} me={me} hasPlayer={hasInAppPlayer(data.album, me)} />
    </>
  );
  const review = (
    <>
      {mine ? (
        <Spot landing={landing} name="take">
          <MyReview d={mine} ratings={data.ratings} canPost={data.canPost !== false} onChange={setMine} onOpened={data.hiddenReviews > 0 ? reload : undefined} />
        </Spot>
      ) : null}
      {data.hiddenReviews > 0 ? (
        <Card>
          <T>
            {data.hiddenReviews === 1 ? '1 person has' : `${data.hiddenReviews} people have`} shared what they thought.{' '}
            {data.ratings ? 'Submit your rating to see what they said.' : 'Mark it as listened to see what they said.'}
          </T>
          <T v="small" soft>
            In this club, everyone gives their own take before seeing the others'.
          </T>
        </Card>
      ) : null}
    </>
  );
  const about = (
    <>
      {data.album.kind === 'episode' && data.album.description ? (
        <Section title="About this episode">
          <Card>
            <T selectable>{data.album.description}</T>
          </Card>
        </Section>
      ) : null}
      <Tracklist recId={data.id} album={data.album} me={me} artist={data.album.artist} tracks={data.album.tracks} mine={mine} reviews={others} pickedBy={{ name: data.from.name, keys: data.favoriteTracks, lines: data.favoriteLines, own: isSender }} onChange={setMine} />
    </>
  );
  const rest = (
    <>
      {others.length > 0 ? (
        <Spot landing={landing} name="said">
          <Section title={isSender ? 'What they thought' : 'What the others thought'}>
            {ratings.length > 1 ? (
              <T soft>
                Average {(ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1)} stars from {ratings.length} ratings.
              </T>
            ) : null}
            {others.map((r) => (
              <ReviewCard key={r.userId} r={r} todayKey={todayKey} recId={data.id} />
            ))}
          </Section>
        </Spot>
      ) : null}
      {isSender && data.waitingFor.length > 0 ? (
        <T v="small" soft>
          Still on its way to {data.waitingFor.map((p) => p.name).join(', ')}.
        </T>
      ) : null}
      <Spot landing={landing} name="talk">
        <Comments rec={data} onChange={(rec) => setData(rec)} pin={pin} onClearPin={() => setPin(null)} />
      </Spot>
    </>
  );

  return (
    <Screen keyboard wide landing={landing} onScroll={onScroll} backdrop={data.album.artworkUrl ? <ArtGlow uri={data.album.artworkUrl} /> : undefined}>
      <Stack.Screen options={{ title: data.album.title, headerTitle: () => <ScrolledTitle title={data.album.title} subtitle={data.album.artist} shown={titleShown} /> }} />
      {wide ? (
        <Columns
          main={
            <>
              {intro}
              {about}
            </>
          }
          side={
            <>
              {review}
              {rest}
            </>
          }
        />
      ) : (
        <>
          {intro}
          {review}
          {about}
          {rest}
        </>
      )}
    </Screen>
  );
}

/** "Arrived today", "Arrived Saturday": when it reached you, which isn't a fact about the album, so it isn't one of its chips. */
function arrivedLabel(dayKey: string, todayKey: string): string {
  const day = dayLabel(dayKey, todayKey);
  return `Arrived ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : day}`;
}

// ==== Your review ====

/**
 * Your rating (when the group uses them), note and listened mark. The rating and note save to a draft
 * as you go, and only the Submit button sends them to the group. `onOpened` is called once a submit could
 * open the others' hidden reviews, to show them.
 */
function MyReview({ d, ratings, canPost, onChange, onOpened }: { d: Delivery; ratings: boolean; canPost: boolean; onChange: (d: Delivery) => void; onOpened?: () => void }) {
  const c = useColors();
  const [note, setNote] = useState(d.mine.note);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Saves a note still waiting on the timer; null when there's none.
  const flush = useRef<(() => void) | null>(null);

  const save = async (changes: Record<string, unknown>, submit = false) => {
    if (submit) setBusy(true);
    try {
      const saved = await patch<Delivery>(`/deliveries/${d.id}`, submit ? { ...changes, submit: true } : changes);
      onChange(saved);
      invalidate();
      if (submit) setEditing(false);
      if (submit && onOpened) onOpened();
    } catch (e) {
      notify(submit ? "Couldn't submit your take" : "Couldn't save that", messageOf(e));
    } finally {
      if (submit) setBusy(false);
    }
  };

  // The note saves to your draft a moment after you stop typing. Nobody else sees it until you submit.
  const cancelTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    flush.current = null;
  };
  const onNote = (t: string) => {
    setNote(t);
    cancelTimer();
    flush.current = () => {
      cancelTimer();
      void save({ note: t });
    };
    timer.current = setTimeout(() => flush.current?.(), 1200);
  };
  // Leaving the page before then saves it right away.
  useEffect(() => () => flush.current?.(), []);

  const submitted = d.mine.reviewedAt !== null;
  const typedSince = note.trim() !== d.mine.note;
  const hasContent = d.mine.rating !== null || note.trim() !== '';
  const waiting = d.unsent || typedSince;
  // Once submitted, the note reads as text. The pencil turns it back into an input.
  const settled = submitted && !editing && d.mine.note.trim() !== '';
  const submit = () => {
    cancelTimer();
    void save(typedSince ? { note } : {}, true);
  };

  return (
    <Card style={{ gap: space.lg }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="label">Your take</T>
        {settled ? <IconButton icon="edit" label="Edit your take" size={18} color={c.inkSoft} onPress={() => setEditing(true)} /> : null}
      </Row>
      {ratings ? (
        <View style={{ gap: space.md }}>
          <Stars
            value={d.mine.rating}
            size={32}
            onChange={(rating) => {
              onChange({ ...d, mine: { ...d.mine, rating }, unsent: true });
              void save({ rating });
            }}
          />
          {d.mine.rating ? (
            <T v="small" soft>
              {ratingWord(d.mine.rating)}
            </T>
          ) : null}
        </View>
      ) : null}
      {settled ? (
        <T selectable>{d.mine.note}</T>
      ) : (
        <Field value={note} onChangeText={onNote} placeholder="What did you think?" multiline maxLength={NOTE_MAX} autoFocus={editing} hint={note.length > NOTE_MAX - 100 ? `${note.length}/${NOTE_MAX}` : undefined} />
      )}
      <Pressable
        onPress={() => {
          tap();
          void save({ listened: !d.mine.listenedAt });
        }}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: !!d.mine.listenedAt }}
      >
        <Row gap={space.sm}>
          <Icon name="check" size={20} color={d.mine.listenedAt ? c.accent : c.inkFaint} strokeWidth={2.6} />
          <T color={d.mine.listenedAt ? c.accent : c.inkSoft} style={{ fontFamily: font.semi }}>
            {d.mine.listenedAt ? 'Listened' : 'Mark as listened'}
          </T>
        </Row>
      </Pressable>
      {/* The button appears once there's something to send, as on Today, rather than waiting disabled under an empty form. */}
      {submitted && !waiting ? (
        <T v="small" soft>
          Submitted. The club can see your take.
        </T>
      ) : !canPost ? (
        <T v="small" soft>
          You're not in this club anymore, so what you write here stays private.
        </T>
      ) : hasContent ? (
        <View style={{ gap: space.sm }}>
          <Button label={submitted ? 'Update your take' : 'Submit your take'} onPress={submit} busy={busy} />
          <T v="small" soft>
            {submitted ? 'Your changes are saved here. The club sees them when you update.' : 'Your take is saved here. The club sees it when you submit.'}
          </T>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * `pickedBy` is the sender's own favorites: a line under the title for the people they sent it to, a heart for the sender.
 * For an Apple Music album that plays in the app a row is a button: tap a track to play from it, and
 * the playing one holds the scrubber and controls (useAlbumPlayback).
 */
function Tracklist({ recId, album, me, artist, tracks, mine, reviews, pickedBy, onChange }: { recId: string; album: RecDetail['album']; me: Me; artist: string; tracks: Track[]; mine: Delivery | null; reviews: Review[]; pickedBy: { name: string; keys: string[]; lines: Record<string, string>; own: boolean }; onChange: (d: Delivery) => void }) {
  const c = useColors();
  const playback = useAlbumPlayback(recId, album, me);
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
  return (
    <Section title={tracks.length ? 'Tracks' : 'Now playing'}>
      {playback && tracks.length && !playback.current ? (
        <T v="small" soft>
          Tap a track to play it.
        </T>
      ) : null}
      {mine && tracks.length ? (
        <T v="small" soft>
          Tap the heart on your favorites.
        </T>
      ) : null}
      <Card style={{ gap: 0, paddingVertical: space.sm }}>
        {orphan ? (
          <View style={{ gap: space.xs, paddingTop: space.sm }}>
            <T numberOfLines={1}>{orphan.current!.title}</T>
            <AlbumTrackControls playback={orphan} />
          </View>
        ) : null}
        {tracks.map((t, i) => {
          const key = trackKey(t);
          const lovedBy = reviews.filter((r) => r.favoriteTracks.includes(key)).map((r) => r.name);
          const on = favs.has(key);
          const senderLoves = pickedBy.keys.includes(key);
          const isCur = !!playback?.current && playback.index === i;
          const bars = isCur && playback!.current!.playing;
          const lead = (
            <>
              <View style={{ width: discs ? 34 : 22, alignItems: 'flex-end' }}>
                {bars ? (
                  <PlayingBars color={c.accent} />
                ) : (
                  <T v="small" soft>
                    {discs ? `${t.disc}.${t.number}` : t.number}
                  </T>
                )}
              </View>
              {pickedBy.own ? <View style={{ width: 16 }}>{senderLoves ? <Icon name="heart" size={16} color={c.star} fill={c.star} /> : null}</View> : null}
              <View style={{ flex: 1 }}>
                <T numberOfLines={2} color={isCur ? c.accent : undefined} style={isCur ? { fontFamily: font.semi } : undefined}>
                  {t.title}
                </T>
                {pickedBy.own && pickedBy.lines[key] ? (
                  <T v="small" soft>
                    "{pickedBy.lines[key]}"
                  </T>
                ) : null}
                {senderLoves && !pickedBy.own ? (
                  <T v="small" color={c.accent}>
                    ♥ {pickedBy.name}'s favorite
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
          return (
            <View key={key} style={isCur ? { backgroundColor: c.fill, borderRadius: radius.md, marginHorizontal: -space.sm, paddingHorizontal: space.sm } : undefined}>
              {i > 0 && !isCur && playback?.index !== i - 1 ? <Divider /> : null}
              <Row gap={space.md} style={{ paddingVertical: 10 }}>
                {playback ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${bars ? 'Pause' : 'Play'} ${t.title}`}
                    onPress={() => {
                      tap();
                      if (isCur) playback.toggle();
                      else playback.playTrack(i);
                    }}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 36 }}
                  >
                    {lead}
                  </Pressable>
                ) : (
                  lead
                )}
                <Pressable onPress={() => void openLink(lyricsSearchUrl(artist, t.title))} hitSlop={10} accessibilityRole="link" accessibilityLabel={`Lyrics for ${t.title}`}>
                  <Icon name="note" size={18} color={c.inkFaint} />
                </Pressable>
                <T v="small" soft>
                  {duration(t.ms)}
                </T>
                {mine ? (
                  <Pressable onPress={() => void toggle(key)} hitSlop={10} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Favorite ${t.title}`}>
                    <Icon name="heart" size={20} color={on ? c.star : c.inkFaint} fill={on ? c.star : undefined} />
                  </Pressable>
                ) : null}
              </Row>
              {isCur ? <AlbumTrackControls playback={playback!} /> : null}
            </View>
          );
        })}
      </Card>
    </Section>
  );
}

function ReviewCard({ r, todayKey, recId }: { r: Review; todayKey: string; recId: string }) {
  const c = useColors();
  const nothing = !r.rating && !r.note && !r.listenedAt;
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Row gap={space.sm}>
          <Avatar name={r.name} look={r.avatar} size={28} />
          <T style={{ fontFamily: font.semi }}>{r.name}</T>
        </Row>
        <Row gap={space.sm}>
          <T v="small" soft>
            {dayLabel(r.dayKey, todayKey)}
          </T>
          {r.note ? <ReportButton target={{ kind: 'review', id: recId, userId: r.userId }} who={{ id: r.userId, name: r.name, avatar: r.avatar }} /> : null}
        </Row>
      </Row>
      {r.rating ? <Stars value={r.rating} size={18} color={c.starOther} /> : null}
      {r.note ? <T selectable>{r.note}</T> : null}
      {nothing ? (
        <T v="small" soft>
          Hasn't listened yet.
        </T>
      ) : !r.rating && !r.note && r.listenedAt ? (
        <Row gap={space.sm}>
          <View style={{ width: 22, height: 22, borderRadius: radius.pill, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="check" size={14} color={c.onAccent} strokeWidth={3} />
          </View>
          <View style={{ flex: 1 }}>
            <T style={{ fontFamily: font.semi }}>Listened</T>
            <T v="small" soft>
              No review yet.
            </T>
          </View>
        </Row>
      ) : null}
    </Card>
  );
}

// ==== The sender's tools ====

function SenderTools({ rec, onChanged }: { rec: RecDetail; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(rec.note);
  const [meaning, setMeaning] = useState(rec.meaning);
  const [favorites, setFavorites] = useState(rec.favoriteTracks);
  const [lines, setLines] = useState(rec.favoriteLines);
  const [busy, setBusy] = useState(false);
  const delivered = rec.reviews.length > 0;
  const stillGoing = !rec.withdrawn && rec.waitingFor.length > 0;
  const said = !!(rec.note || rec.meaning || rec.favoriteTracks.length);
  if (editing) {
    return (
      <View style={{ gap: space.lg }}>
        <Field label="Your note" value={note} onChangeText={setNote} multiline maxLength={REC_NOTE_MAX} placeholder="Why they'll like it" hint={`${note.length}/${REC_NOTE_MAX}`} autoFocus />
        <Field label="What it means to me" value={meaning} onChangeText={setMeaning} multiline maxLength={REC_MEANING_MAX} hint={`${meaning.length}/${REC_MEANING_MAX}`} />
        {rec.album.tracks.length > 0 ? (
          <View style={{ gap: space.md }}>
            <T v="label">My favorite tracks</T>
            <TrackPicker tracks={rec.album.tracks} value={favorites} onChange={setFavorites} lines={lines} onLinesChange={setLines} />
          </View>
        ) : null}
        <Row>
          <Button
            label="Save"
            small
            busy={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await patch(`/recs/${rec.id}`, { note, meaning, favoriteTracks: favorites, favoriteLines: lines });
                setEditing(false);
                onChanged();
              } catch (e) {
                notify("Couldn't save that", messageOf(e));
              } finally {
                setBusy(false);
              }
            }}
          />
          <Button label="Cancel" small kind="ghost" onPress={() => setEditing(false)} />
        </Row>
      </View>
    );
  }
  return (
    <View style={{ gap: space.lg }}>
      <OwnNote note={rec.note} meaning={rec.meaning} />
      <Row wrap gap={space.sm}>
        {rec.canPost !== false ? <Button label={said ? 'Edit what you said' : 'Add a note'} kind="secondary" small icon="edit" onPress={() => setEditing(true)} /> : null}
        {stillGoing ? (
          <Button
            label={delivered ? 'Stop sending' : 'Remove from queue'}
            kind="danger"
            small
            icon="trash"
            onPress={async () => {
              const ok = await confirm(
                delivered ? `Stop sending this ${kindNoun(rec.album.kind)}?` : 'Remove from your queue?',
                delivered ? `${rec.waitingFor.map((p) => p.name).join(', ')} won't get it. Whoever already has it keeps it.` : "It won't go to anyone.",
                delivered ? 'Stop sending' : 'Remove',
              );
              if (!ok) return;
              try {
                await del(`/recs/${rec.id}`);
                invalidate();
                if (delivered) onChanged();
                else router.back();
              } catch (e) {
                notify("Couldn't remove it", messageOf(e));
              }
            }}
          />
        ) : null}
      </Row>
    </View>
  );
}

// ==== Comments ====

function Comments({ rec, onChange, pin, onClearPin }: { rec: RecDetail; onChange: (r: RecDetail) => void; pin: number | null; onClearPin: () => void }) {
  const me = useMe();
  const c = useColors();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      onChange(await post<RecDetail>(`/recs/${rec.id}/comments`, { body, moment: pin === null ? undefined : { at: pin } }));
      setBody('');
      onClearPin();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Section title="Talk about it">
      {rec.comments.length === 0 ? (
        <T v="small" soft>
          No comments yet.
        </T>
      ) : (
        <View style={{ gap: space.lg }}>
          {rec.comments.map((cm) => {
            const own = cm.userId === me.id;
            return (
              <View key={cm.id} style={{ flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' }}>
                <Avatar name={cm.name} look={cm.avatar} size={28} />
                <View style={{ flex: 1, backgroundColor: own ? c.fill : c.surface, borderRadius: 14, padding: space.md, gap: 4, borderWidth: own ? 0 : 1, borderColor: c.border }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <T v="small" style={{ fontFamily: font.semi }}>
                      {cm.name}
                    </T>
                    {!own ? <ReportButton target={{ kind: 'comment', id: cm.id }} who={{ id: cm.userId, name: cm.name, avatar: cm.avatar }} onBlocked={cm.userId === rec.from.id ? () => router.back() : undefined} /> : null}
                    {own ? (
                      <IconButton
                        icon="trash"
                        size={14}
                        color={c.inkFaint}
                        label="Delete comment"
                        onPress={async () => {
                          if (!(await confirm('Delete this comment?', 'It goes for everyone.', 'Delete'))) return;
                          try {
                            await del(`/comments/${cm.id}`);
                            onChange({ ...rec, comments: rec.comments.filter((x) => x.id !== cm.id) });
                          } catch (e) {
                            notify("Couldn't delete the comment", messageOf(e));
                          }
                        }}
                      />
                    ) : null}
                  </Row>
                  {cm.body ? <T selectable>{cm.body}</T> : null}
                  {cm.moment ? <MomentQuote recId={rec.id} album={rec.album} me={me} moment={cm.moment} /> : null}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {rec.canPost !== false ? (
        <>
          {pin !== null ? <PinnedMoment recId={rec.id} at={pin} onRemove={onClearPin} /> : null}
          <Field value={body} onChangeText={setBody} placeholder={rec.from.id === me.id ? 'Ask what they thought' : `Say something to ${rec.from.name}`} multiline maxLength={COMMENT_MAX} error={error} style={{ minHeight: 56 }} />
          <Row>
            <Button label="Send" small icon="send" onPress={() => void send()} busy={busy} disabled={!body.trim() && pin === null} />
          </Row>
        </>
      ) : (
        <T v="small" soft>
          You're not in this club anymore, so you can't comment.
        </T>
      )}
    </Section>
  );
}

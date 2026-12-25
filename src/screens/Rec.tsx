/**
 * One album someone sent: where to play it, your own rating, note and favorite tracks (saved as you
 * go), what everyone else it reached thought, and the conversation about it. The sender also sees
 * who it's still on its way to, and can change their note or take it out of the queue.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { albumDayKey, dayLabel } from '../../shared/day';
import { draftNote } from '../../shared/draft';
import type { RecSpot } from '../../shared/recPath';
import { COMMENT_MAX, kindNoun, NOTE_MAX, REC_MEANING_MAX, REC_NOTE_MAX, type Delivery, type RecDetail, type Review } from '../../shared/types';
import { del, messageOf, patch, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { keepPlaylist } from '../lib/favoritesPlaylist';
import { useMe } from '../lib/session';
import { useBusy } from '../lib/useBusy';
import { invalidate, useApi } from '../lib/useApi';
import { wrapOn } from '../lib/wrapped';
import { AlbumFacts, OtherPlaces } from '../ui/Album';
import { AlbumTheme, rememberedColors, statusBarOver, useAlbumColors, usePageLook } from '../ui/AlbumTheme';
import { CoverHero, useCoverSize } from '../ui/CoverHero';
import { MediaPlayer } from '../ui/MediaPlayer';
import { MomentQuote, PinnedMoment } from '../ui/MomentQuote';
import { ArtLightbox } from '../ui/ArtLightbox';
import { Average } from '../ui/Average';
import { ListenedToggle } from '../ui/CheckBox';
import { HeldPick } from '../ui/HeldPick';
import { Icon } from '../ui/Icon';
import { Avatar, Button, Card, Column, Columns, ErrorNote, Field, IconButton, Row, Screen, Section, T } from '../ui/kit';
import { Spot, useLanding } from '../ui/Landing';
import { ReportButton, ReportSheet } from '../ui/Moderation';
import { Said } from '../ui/Note';
import { BarButton, PageBar, usePageBarHeight } from '../ui/PageBar';
import { useTitleOnScroll } from '../ui/ScrolledTitle';
import { Stars, ratingWord } from '../ui/Stars';
import { TrackPicker } from '../ui/TrackPicker';
import { font, radius, space, useColors, useIsWide } from '../ui/theme';
import { WrapChoice } from '../ui/wrap/WrapChoice';
import { WrappedPick } from '../ui/wrap/WrappedPick';
import { Tracklist } from './RecTracks';
import { RecSkeleton } from './Skeletons';

export function RecScreen() {
  const { id, at } = useLocalSearchParams<{ id: string; at?: RecSpot }>();
  const bar = usePageBarHeight();
  const landing = useLanding(at, bar);
  const me = useMe();
  const { data, error, reload, setData } = useApi<RecDetail>(`/recs/${id}`);
  const wide = useIsWide();
  // The moment of an episode pinned from its transcript, waiting to go with the next comment.
  const [pin, setPin] = useState<number | null>(null);
  const [artOpen, setArtOpen] = useState(false);
  const [reporting, setReporting] = useState(false);
  // Until it has loaded, the page is the color Today showed it in.
  const wrap = data?.myDelivery ? wrapOn(data.myDelivery) : null;
  const cover = wrap ? null : data ? data.album.coverColors : rememberedColors(id);
  const colors = useAlbumColors(cover);
  const { height: coverHeight } = useCoverSize(data?.album.kind ?? 'album');
  // Once the cover and the title over its edge are under the bar, the bar names the album.
  const { shown: scrolled, onScroll } = useTitleOnScroll(coverHeight + (wide ? 60 : 30 - bar));
  usePageLook(colors, data && !wrap && !wide ? statusBarOver(cover, colors, scrolled) : colors && statusBarOver(null, colors, true));

  // Read once it has loaded and is open: the server takes reading it as opening it.
  const reading = !!data && !wrap;
  useEffect(() => {
    if (reading) void post(`/recs/${id}/read`).catch(() => undefined);
  }, [id, reading, data?.comments.length]);

  if (!data) {
    return (
      <AlbumTheme colors={colors}>
        {error ? (
          <Screen contentStyle={{ paddingTop: bar + space.lg }}>
            <ErrorNote message={error} onRetry={reload} />
          </Screen>
        ) : (
          <Screen wide bleed={!wide} contentStyle={wide ? { paddingTop: bar + space.md } : undefined}>
            <RecSkeleton />
          </Screen>
        )}
        <PageBar shown={false} />
      </AlbumTheme>
    );
  }
  if (wrap && data.myDelivery) {
    const d = data.myDelivery;
    return (
      <>
        <Stack.Screen options={{ title: '' }} />
        <Screen contentStyle={{ paddingTop: bar + space.lg }}>
          <Section big title={`From ${d.from.name}`}>
            <WrappedPick d={d} wrap={wrap} onOpened={() => setData({ ...data, myDelivery: { ...d, wrapped: null } })} />
          </Section>
        </Screen>
        <PageBar shown={false} />
      </>
    );
  }
  const todayKey = albumDayKey(new Date(), me.timeZone, me.dropHour);
  const mine = data.myDelivery;
  const isSender = data.from.id === me.id;
  const others = data.reviews.filter((r) => r.userId !== me.id);
  const setMine = (d: Delivery) => setData({ ...data, myDelivery: d });
  const club = data.club;
  const ratings = data.reviews.map((r) => r.rating).filter((n): n is number => !!n);

  const said = (
    <Said
      note={data.note}
      meaning={data.meaning}
      who={data.from}
      name={isSender ? 'You' : data.from.name}
      lines={[pickedFor(data, me.id), ...(mine ? [arrivedLabel(mine.dayKey, todayKey)] : [])]}
      onPress={() => router.push(`/person/${data.from.id}`)}
      label={`${isSender ? 'You' : data.from.name}. ${pickedFor(data, me.id)}. Open profile.`}
    />
  );

  // On a wide window the album and its tracks sit beside your review and the conversation.
  const intro = (
    <View>
      <CoverHero album={data.album} onCover={() => setArtOpen(true)} coverLabel="View the cover full size" />
      {artOpen ? <ArtLightbox uri={data.album.artworkUrl} wide={data.album.kind === 'video'} onClose={() => setArtOpen(false)} /> : null}
      <Column style={{ paddingTop: space.lg }}>
        <AlbumFacts album={data.album} />
        {isSender ? <SenderTools rec={data} said={said} onChanged={reload} /> : said}
        <Spot landing={landing} name="player">
          <MediaPlayer recId={data.id} album={data.album} me={me} pin={{ onPin: setPin, pinnedAt: pin }} open={at === 'player'} />
        </Spot>
      </Column>
    </View>
  );
  const review = mine || data.hiddenReviews > 0 ? (
    <Column>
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
    </Column>
  ) : null;
  const about = (
    <>
      {data.album.kind === 'episode' && data.album.description ? (
        <Column>
          <Section big title="About this episode">
            <T selectable>{data.album.description}</T>
          </Section>
        </Column>
      ) : null}
      <Tracklist recId={data.id} album={data.album} me={me} mine={mine} reviews={others} pickedBy={{ from: data.from, keys: data.favoriteTracks, lines: data.favoriteLines, own: isSender }} onChange={setMine} onPicked={isSender && data.canPost !== false ? (favoriteTracks, favoriteLines) => setData({ ...data, favoriteTracks, favoriteLines }) : null} />
    </>
  );
  const rest = (
    <>
      {others.length > 0 ? (
        <Column>
          <Spot landing={landing} name="said">
            <Section big title={isSender ? 'What they thought' : 'What the others thought'}>
              {ratings.length > 1 ? (
                <Average label value={ratings.reduce((a, b) => a + b, 0) / ratings.length} count={ratings.length} />
              ) : null}
              {others.map((r) => (
                <ReviewCard key={r.userId} r={r} todayKey={todayKey} recId={data.id} />
              ))}
            </Section>
          </Spot>
        </Column>
      ) : null}
      {isSender && data.waitingFor.length > 0 && !data.held ? (
        <Column>
          <T v="small" soft>
            Still on its way to {data.waitingFor.map((p) => p.name).join(', ')}.
          </T>
        </Column>
      ) : null}
      <Column>
        <Spot landing={landing} name="talk">
          <Comments rec={data} onChange={(rec) => setData(rec)} pin={pin} onClearPin={() => setPin(null)} />
        </Spot>
      </Column>
      <Column>
        <OtherPlaces album={data.album} me={me} />
      </Column>
    </>
  );

  return (
    <AlbumTheme colors={colors}>
      <Stack.Screen options={{ title: data.album.title }} />
      <Screen keyboard wide bleed={!wide} landing={landing} onScroll={onScroll} contentStyle={wide ? { paddingTop: bar + space.md } : { gap: space.xxl }}>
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
            {about}
            {review}
            {rest}
          </>
        )}
      </Screen>
      <PageBar title={data.album.title} subtitle={data.album.artist} shown={scrolled} right={isSender ? undefined : <BarButton icon="more" label={`Report or block ${data.from.name}`} onPress={() => setReporting(true)} />} />
      {reporting ? <ReportSheet target={{ kind: 'rec', id: data.id }} who={data.from} onBlocked={() => router.back()} onClose={() => setReporting(false)} /> : null}
    </AlbumTheme>
  );
}

/** "Picked this for you": who the sender chose it for. */
function pickedFor(rec: Pick<RecDetail, 'to' | 'club' | 'groupName'>, meId: string): string {
  if (rec.club) return `Picked this for ${rec.groupName}`;
  return rec.to ? `Picked this for ${rec.to.id === meId ? 'you' : rec.to.name}` : `Picked this for everyone in ${rec.groupName}`;
}

/** "Arrived today", "Arrived Saturday": when it reached you, which isn't a fact about the album, so it isn't one of its facts. */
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
  // What's been typed since the page opened, or null while nothing has: then the field shows what's saved.
  const [typed, setTyped] = useState<string | null>(null);
  const { note, typedSince } = draftNote(typed, d.mine.note);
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
      if (submit) {
        setEditing(false);
        // Anything typed while it was on its way stays in the field.
        setTyped((t) => (t === typed ? null : t));
      }
      if (submit && onOpened) onOpened();
      return true;
    } catch (e) {
      notify(submit ? "Couldn't submit your take" : "Couldn't save that", messageOf(e));
      return false;
    } finally {
      if (submit) setBusy(false);
    }
  };

  const toggleListened = () => {
    const listened = !d.mine.listenedAt;
    onChange({ ...d, mine: { ...d.mine, listenedAt: listened ? new Date().toISOString() : null } });
    void save({ listened }).then((ok) => ok || onChange(d));
  };

  // The note saves to your draft a moment after you stop typing. Nobody else sees it until you submit.
  const cancelTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    flush.current = null;
  };
  const onNote = (t: string) => {
    setTyped(t);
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
  const hasContent = d.mine.rating !== null || note.trim() !== '';
  const waiting = d.unsent || typedSince;
  // Once submitted, the note reads as text. The pencil turns it back into an input.
  const settled = submitted && !editing && d.mine.note.trim() !== '';
  const submit = () => {
    cancelTimer();
    void save(typedSince ? { note } : {}, true);
  };

  return (
    <Section big title="Your take" action={<ListenedToggle on={!!d.mine.listenedAt} onPress={toggleListened} />}>
      {ratings ? (
        <View style={{ gap: space.md }}>
          <Stars
            value={d.mine.rating}
            size={36}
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
        <Row style={{ alignItems: 'flex-start' }}>
          <T selectable style={{ flex: 1 }}>
            {d.mine.note}
          </T>
          <IconButton icon="edit" label="Edit your take" size={18} color={c.inkSoft} onPress={() => setEditing(true)} />
        </Row>
      ) : (
        <Field value={note} onChangeText={onNote} placeholder="What did you think?" multiline maxLength={NOTE_MAX} autoFocus={editing} />
      )}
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

/** What the sender said, with the buttons to change it or stop sending it. While they're changing it, the fields take its place. */
function SenderTools({ rec, said: shownNote, onChanged }: { rec: RecDetail; said: React.ReactNode; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(rec.note);
  const [meaning, setMeaning] = useState(rec.meaning);
  const [favorites, setFavorites] = useState(rec.favoriteTracks);
  const [lines, setLines] = useState(rec.favoriteLines);
  const [wrap, setWrap] = useState(rec.wrap);
  const [busy, setBusy] = useState(false);
  const [removing, runRemove] = useBusy();
  const delivered = rec.reviews.length > 0;
  const stillGoing = !rec.withdrawn && rec.waitingFor.length > 0;
  const said = !!(rec.note || rec.meaning || rec.favoriteTracks.length);
  // From what's saved now: the page can open with an older copy and get this one after.
  const edit = () => {
    setNote(rec.note);
    setMeaning(rec.meaning);
    setFavorites(rec.favoriteTracks);
    setLines(rec.favoriteLines);
    setWrap(rec.wrap);
    setEditing(true);
  };
  if (editing) {
    return (
      <View style={{ gap: space.lg }}>
        <Field label="Your note" value={note} onChangeText={setNote} multiline maxLength={REC_NOTE_MAX} placeholder="Why they'll like it" autoFocus />
        <Field label="What it means to me" value={meaning} onChangeText={setMeaning} multiline maxLength={REC_MEANING_MAX} />
        {rec.album.tracks.length > 0 ? (
          <View style={{ gap: space.md }}>
            <T level={2} v="label">My favorite tracks</T>
            <TrackPicker tracks={rec.album.tracks} value={favorites} onChange={setFavorites} lines={lines} onLinesChange={setLines} />
          </View>
        ) : null}
        {stillGoing ? <WrapChoice value={wrap} onChange={setWrap} /> : null}
        <Row>
          <Button
            label="Save"
            small
            busy={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await patch(`/recs/${rec.id}`, { note, meaning, favoriteTracks: favorites, favoriteLines: lines, wrap });
                keepPlaylist(rec.album, rec.favoriteTracks, favorites);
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
      {shownNote}
      {rec.held ? <HeldPick rec={rec} club={rec.groupName} onSent={onChanged} /> : null}
      <Row wrap gap={space.sm}>
        {rec.canPost !== false ? <Button label={said ? 'Edit what you said' : 'Add a note'} kind="secondary" small icon="edit" onPress={edit} /> : null}
        {stillGoing ? (
          <Button
            label={delivered ? 'Stop sending' : 'Remove from queue'}
            kind="danger"
            small
            icon="trash"
            busy={removing}
            onPress={async () => {
              const ok = await confirm(
                delivered ? `Stop sending this ${kindNoun(rec.album.kind)}?` : 'Remove from your queue?',
                delivered ? `${rec.waitingFor.map((p) => p.name).join(', ')} won't get it. Whoever already has it keeps it.` : "It won't go to anyone.",
                delivered ? 'Stop sending' : 'Remove',
              );
              if (!ok) return;
              await runRemove(async () => {
                try {
                  await del(`/recs/${rec.id}`);
                  invalidate();
                  if (delivered) onChanged();
                  else router.back();
                } catch (e) {
                  notify("Couldn't remove it", messageOf(e));
                }
              });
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
  const [deleting, setDeleting] = useState<string | null>(null);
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
    <Section big title="Talk about it">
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
                        busy={deleting === cm.id}
                        onPress={async () => {
                          if (!(await confirm('Delete this comment?', 'It goes for everyone.', 'Delete'))) return;
                          setDeleting(cm.id);
                          try {
                            await del(`/comments/${cm.id}`);
                            onChange({ ...rec, comments: rec.comments.filter((x) => x.id !== cm.id) });
                          } catch (e) {
                            notify("Couldn't delete the comment", messageOf(e));
                          } finally {
                            setDeleting(null);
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
          <Field value={body} onChangeText={setBody} placeholder={rec.from.id === me.id ? 'Add a comment' : `Say something to ${rec.from.name}`} multiline maxLength={COMMENT_MAX} error={error} style={{ minHeight: 56 }} />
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

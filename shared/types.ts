/** The shapes the API sends and the app reads. The server builds them in server/src/views.ts. */
import type { CoverColors } from './albumColors.ts';
import type { AlbumLinks, PodcastService, Service } from './links.ts';
import type { Cadence } from './day.ts';
import type { AvatarLook } from './avatar.ts';
import type { Wrap } from './wrap.ts';

export interface Track {
  disc: number;
  number: number;
  title: string;
  ms: number | null;
}

/** How a track is named in a favorites list (a review's, or a sender's): its disc and number. */
export const trackKey = (t: Pick<Track, 'disc' | 'number'>) => `${t.disc}-${t.number}`;

/**
 * What gets sent: an album, a podcast episode, a video (YouTube) or a mix (SoundCloud, Mixcloud,
 * NTS). They share one shape (and one table) because they travel the same way. For anything but an
 * album, `artist` is the show, channel or uploader and `tracks` is empty; a video or mix opens at its
 * own page (`links.other`).
 */
export type AlbumKind = 'album' | 'episode' | 'video' | 'mix';

/** "album", "episode", "video", "mix": how the app names one in a sentence. */
export const kindNoun = (kind: AlbumKind) => kind;
/** "an album", "a video". */
export const aNoun = (kind: AlbumKind) => `${/^[aeiou]/.test(kindNoun(kind)) ? 'an' : 'a'} ${kindNoun(kind)}`;

export interface Album {
  id: string;
  kind: AlbumKind;
  title: string;
  artist: string;
  /** An episode's release day (YYYY-MM-DD). */
  released: string | null;
  /** An episode's length. */
  durationMs: number | null;
  /** An episode's show notes, as plain text. */
  description: string | null;
  /** An episode's show in the Apple catalog, which Overcast and Pocket Casts can open. */
  showId: string | null;
  year: number | null;
  genre: string | null;
  artworkUrl: string | null;
  trackCount: number | null;
  links: AlbumLinks;
  tracks: Track[];
  /** The cover's main colors, which its pages are drawn in; null when they haven't been read or can't be. */
  coverColors: CoverColors | null;
}

/** A podcast show in search results: picking one lists its recent episodes. */
export interface ShowCandidate {
  showId: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
  episodeCount: number | null;
}

/** A podcast episode in search results or a show's list, before anyone has sent it. */
export interface EpisodeCandidate {
  episodeId: string;
  showId: string;
  title: string;
  show: string;
  released: string | null;
  durationMs: number | null;
  artworkUrl: string | null;
}

/** A show someone follows, with how many episodes have come out since they last opened it. */
export interface FollowedShow {
  id: string;
  /** The Apple catalog's id, for a show followed from search. */
  showId: string | null;
  title: string;
  artist: string;
  artworkUrl: string | null;
  newCount: number;
}

/** An episode in a followed show's feed, before anyone has sent it. */
export interface FollowedEpisode {
  guid: string;
  title: string;
  released: string | null;
  durationMs: number | null;
  artworkUrl: string | null;
  isNew: boolean;
}

/** A search result or a resolved link, before anyone has sent it. */
export interface AlbumCandidate {
  appleId: string | null;
  title: string;
  artist: string;
  year: number | null;
  artworkUrl: string | null;
  trackCount: number | null;
  genre: string | null;
}

/** An album someone has been playing, as the Apple Music catalog names it (shared/appleMusic.ts reads it from Apple's reply). */
export interface ListeningAlbum {
  appleId: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
}

/** What one person has been playing lately, shown to the people they share a group with and who they've turned it on for. */
export interface Listening {
  userId: string;
  name: string;
  albums: ListeningAlbum[];
}

export interface Person {
  id: string;
  name: string;
  avatar: AvatarLook;
}

export interface Me extends Person {
  email: string;
  service: Service;
  podcastService: PodcastService;
  timeZone: string;
  dropHour: number;
  pushDrops: boolean;
  pushActivity: boolean;
  emailDrops: boolean;
  /** The evening-before reminder when it's their pick and nothing's lined up. */
  nudges: boolean;
  /** True when they've made a key for another app (dundundun) to read what's due. */
  statusKey: boolean;
  /** True when what they've been playing in Apple Music is shared with the people they share a group with. */
  shareListening: boolean;
  /** True unless they've turned transcripts off: a podcast episode shows its transcript, when its show publishes one. */
  showTranscripts: boolean;
  /** True unless they've turned wrapping off: a pick arrives wrapped, and they open it to see what it is. */
  wrapPicks: boolean;
  /** True unless they've turned the record player, the tape deck and the TV off: a pick that plays in the app plays on the one it goes on, and otherwise with plain controls. */
  recordPlayer: boolean;
  /** True until they've picked a name: the app shows the welcome screen first. */
  needsSetup: boolean;
}

/**
 * How a group's albums go out. 'each': everyone gets their own album, from the others in turn.
 * 'club': the whole group gets the same album, the pick passing from member to member.
 */
export type GroupMode = 'each' | 'club';
export const GROUP_MODES: GroupMode[] = ['each', 'club'];

export interface Group {
  id: string;
  name: string;
  inviteCode: string;
  members: Person[];
  mode: GroupMode;
  cadence: Cadence;
  /** For a weekly group: 0 for Sunday to 6 for Saturday. */
  weeklyDay: number;
  /** What the group sends each other. */
  shares: GroupShares;
  /** False when the group doesn't use star ratings: notes and comments only. */
  ratings: boolean;
  /** True while an admin has paused this album club: nothing goes out, and the queue waits. */
  paused: boolean;
  /** The club's color (shared/clubColor.ts): the one an admin chose, or one picked from its id. Always set. */
  color: string;
  /** Member ids of its admins, who change how it works, rename it, make invite links and remove people. Never empty. */
  admins: string[];
}

/** The kinds of pick a group can take: videos and mixes go together, as links to watch or hear. */
export type ShareKind = 'albums' | 'episodes' | 'videos';
export const SHARE_KINDS: ShareKind[] = ['albums', 'episodes', 'videos'];
/** What a group takes: at least one kind. */
export type GroupShares = ShareKind[];

export const shareKindOf = (kind: AlbumKind): ShareKind => (kind === 'album' ? 'albums' : kind === 'episode' ? 'episodes' : 'videos');

/** Whether a group takes this kind of pick. */
export const groupTakes = (shares: GroupShares, kind: AlbumKind) => shares.includes(shareKindOf(kind));

export interface Review {
  userId: string;
  name: string;
  avatar: AvatarLook;
  dayKey: string;
  listenedAt: string | null;
  rating: number | null;
  note: string;
  favoriteTracks: string[];
  reviewedAt: string | null;
}

export interface Comment {
  id: string;
  userId: string;
  name: string;
  avatar: AvatarLook;
  body: string;
  createdAt: string;
  /** The part of a podcast episode this comment points at: where (seconds) and the words said there. */
  moment: { at: number; text: string } | null;
}

/** One album arriving for the person reading it. */
export interface Delivery {
  id: string;
  recId: string;
  groupId: string;
  groupName: string;
  dayKey: string;
  from: Person;
  /** Why the sender picked it ("Put this on for your run"). */
  note: string;
  /** What it means to the sender, in their words. Empty when they left it out. */
  meaning: string;
  /** The sender's own favorite tracks (`trackKey`s), not the reader's: those are in `mine`. */
  favoriteTracks: string[];
  /** True when it was sent to the whole group rather than only to them. */
  toEveryone: boolean;
  /** True when it's an album club's pick: everyone in the group got it the same day. */
  club: boolean;
  /** False when its group doesn't use star ratings. */
  ratings: boolean;
  album: Album;
  /** Your own review, including changes you haven't submitted yet. Everyone else sees only what you last submitted. */
  mine: Review;
  /** True when `mine` has changes the group can't see yet (the Submit button is waiting). */
  unsent: boolean;
  commentCount: number;
  unreadComments: number;
  /** What it's wrapped in while they haven't opened it, else null. Nothing on screen may give the album away until then. */
  wrapped: Wrap | null;
}

export interface TodayGroup {
  group: Pick<Group, 'id' | 'name' | 'mode' | 'cadence' | 'weeklyDay' | 'shares' | 'paused' | 'color'>;
  members: Person[];
  /** Today's pick. Where everyone gets their own, it's the earlier unheard one that's holding the next back, when there is one. */
  today: Delivery | null;
  /** Where everyone gets the same pick, recent ones not listened to yet, oldest first. Empty anywhere else. */
  earlier: Delivery[];
  /** How many albums are lined up for them in this group, and from whom (never which ones). */
  waiting: { from: Person; count: number }[];
  /** In an album club, how many of their own picks are lined up and will go out (not one held for one person); 0 anywhere else. */
  myLinedUp: number;
  /** Whether the group gets an album today at all (a weekdays group doesn't on Saturday). */
  dropToday: boolean;
  /** The next album day after today, for "the next one comes Monday". */
  nextDropDay: string;
  /** In an album club: today is an album day, nothing is lined up, no pick was made and it isn't too late for anyone, so a pick from them goes out today. */
  openToday: boolean;
  /** In an album club, today's pick when it's theirs: who has it so far and who has listened. */
  myPick: { recId: string; album: Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links' | 'coverColors'>; delivered: number; listened: number; members: number } | null;
}

export interface TodayView {
  dayKey: string;
  dropHour: number;
  streak: number;
  groups: TodayGroup[];
  /** Earlier albums they haven't marked as listened to. */
  backlog: Delivery[];
  /** New reviews and comments on albums they sent or received, since they last looked. */
  activity: Activity[];
}

export interface Activity {
  kind: 'review' | 'comment';
  recId: string;
  album: Pick<Album, 'title' | 'artist' | 'artworkUrl'>;
  who: Person;
  rating: number | null;
  text: string;
  at: string;
}

/** An album someone has lined up, as the sender sees it in their queue. */
export interface QueuedRec {
  id: string;
  groupId: string;
  album: Album;
  note: string;
  meaning: string;
  favoriteTracks: string[];
  to: Person | null;
  /** Picked for `to` before everyone in the club got the same pick: it stays here until its sender sends it to everyone. Missing (false) from a server older than the app. */
  held?: boolean;
  position: number;
  createdAt: string;
  /** For an album sent to everyone: who has it already. */
  deliveredTo: Person[];
}

/** Everything about one sent album: who got it when, what they thought, and the conversation. */
export interface RecDetail {
  id: string;
  groupId: string;
  groupName: string;
  from: Person;
  to: Person | null;
  note: string;
  meaning: string;
  /** The sender's favorite tracks (`trackKey`s). */
  favoriteTracks: string[];
  /** A line the sender loves from some of those tracks, by `trackKey`. */
  favoriteLines: Record<string, string>;
  album: Album;
  /** What the sender wrapped it in. */
  wrap: Wrap;
  createdAt: string;
  withdrawn: boolean;
  /** An album club's pick (or one waiting for its turn in a club). */
  club: boolean;
  /** Picked for `to` before everyone in the club got the same pick (QueuedRec.held). */
  held?: boolean;
  /** False when its group doesn't use star ratings. */
  ratings: boolean;
  /** The reader's own delivery, when it was sent to them. */
  myDelivery: Delivery | null;
  reviews: Review[];
  /**
   * In an album club, how many others have reviewed it while the reader hasn't rated it (or, with
   * ratings off, listened to it): their reviews stay hidden until then (reviewsHiddenFrom in
   * server/src/views.ts).
   */
  hiddenReviews: number;
  /** Members it hasn't reached yet (only shown to the sender). */
  waitingFor: Person[];
  /** False once the reader is no longer in its club: they can read it, but not comment, submit or edit. Missing (true) from a server older than the app. */
  canPost?: boolean;
  comments: Comment[];
}

/** What one person said about an album, as a shelf tile's popup shows it. Track titles, not keys. */
export interface ShelfReview {
  listenedAt: string | null;
  reviewedAt: string | null;
  note: string;
  favoriteTracks: string[];
}

export interface HistoryItem {
  recId: string;
  direction: 'received' | 'sent';
  dayKey: string | null;
  groupId: string;
  groupName: string;
  album: Pick<Album, 'id' | 'kind' | 'title' | 'artist' | 'artworkUrl' | 'year'>;
  from: Person;
  to: Person | null;
  /** For received: their own rating. For sent: the ratings it got. */
  ratings: { who: Person; rating: number | null; listened: boolean; review: ShelfReview }[];
  /**
   * For received: what the others it went to gave it (reviewsHiddenFrom decides when you may see
   * them). Always empty for sent, whose `ratings` are already everyone else's.
   */
  otherRatings: { who: Person; rating: number; review: ShelfReview }[];
  /** False when the group doesn't use star ratings: every rating above is null, which isn't "not rated yet". */
  ratingsOn: boolean;
  /** For received: how many others have reviewed it while reviewsHiddenFrom keeps theirs from you. */
  hiddenReviews: number;
  commentCount: number;
}

/**
 * The most picks someone can have lined up in a group at once (not yet gone out to anyone). Two:
 * one for tomorrow and one in reserve for a busy week, but never so many that the picking stops
 * being a choice made for that person, that week.
 */
export const QUEUE_MAX = 2;

export const NOTE_MAX = 1000;
export const REC_NOTE_MAX = 280;
export const REC_MEANING_MAX = 500;
export const COMMENT_MAX = 1000;
/** The longest line a sender can attach to one of their favorite tracks. */
export const FAVORITE_LINE_MAX = 200;
export const NAME_MAX = 40;
export const GROUP_NAME_MAX = 40;
export const GROUP_MEMBERS_MAX = 12;
export const REPORT_DETAILS_MAX = 500;

/** Why someone reports a comment, a note, an album or a person. The label is what the report sheet shows. */
export const REPORT_REASONS = [
  { value: 'harassment', label: 'Harassment or hate' },
  { value: 'inappropriate', label: 'Inappropriate or explicit' },
  { value: 'spam', label: 'Spam' },
  { value: 'other', label: 'Something else' },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]['value'];
/** What can be reported: a comment, one person's note on an album, an album someone sent, or a person. */
export const REPORT_KINDS = ['comment', 'review', 'rec', 'person'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/** The most reports one person can send in a day. Each is an email for someone to read. */
export const REPORTS_PER_DAY = 20;

/** A report an admin sees for their group. Who reported it is left out on purpose. */
export interface GroupReport {
  id: string;
  kind: ReportKind;
  reason: ReportReason;
  /** What the person reporting it told us; empty while `waitsFor` holds back what it's about. */
  details: string;
  /** What was written, copied when it was reported; empty while `waitsFor` holds it back. */
  excerpt: string;
  /**
   * What this admin can't see in the club yet, so can't read here either: an album that hasn't reached
   * them or that they haven't opened, or others' notes until they've rated it (or listened, in a club without ratings).
   */
  waitsFor: 'album' | 'opening' | 'rating' | 'listening' | null;
  /** The person it's about; null when they've since left the app. */
  about: Person | null;
  createdAt: string;
  recId: string | null;
}

/** What another app (dundundun) reads from GET /status: today's listening and picks owed, per group. */
export interface StatusView {
  dayKey: string;
  groups: StatusGroup[];
}

export interface StatusGroup {
  id: string;
  name: string;
  /** Today's album when one has reached them, else null. Albums lined up for them never appear, and one they haven't opened isn't named. */
  today: {
    kind: Album['kind'];
    title: string;
    artist: string;
    from: string;
    /** Opens it in their own app (their music service or podcast app), or a search there when no exact match is known. Empty while it's wrapped. */
    url: string;
    /** True once they've rated it (in a group that uses ratings) or written a note. */
    done: boolean;
  } | null;
  /** Set when a pick is theirs to line up for the next album day and nothing is lined up yet. */
  pick: { forName: string | null; club: boolean; dayKey: string } | null;
}

// ==== Profiles ====

/** One pick on a profile or a group's page, with what the ratings it got average to (when the viewer may see them). */
export interface ProfilePick {
  recId: string;
  groupId: string;
  groupName: string;
  album: Pick<Album, 'id' | 'kind' | 'title' | 'artist' | 'artworkUrl' | 'year'>;
  /** Null when nobody has rated it, the group has ratings off, or the viewer can't see the ratings yet. */
  average: number | null;
}

/**
 * What one person has sent, as the reader may see it: only picks that have reached the reader (or
 * the person, on their own profile), in groups the reader is in. Nothing lined up ever appears.
 */
export interface PersonProfile {
  person: Person;
  isMe: boolean;
  /** The month they joined the first group the two share (YYYY-MM-DD). */
  since: string | null;
  /** The groups the reader and this person are both in. */
  groups: { id: string; name: string }[];
  /** Picks that have reached the reader (everything they've sent, on one's own profile). */
  sent: number;
  /** The average of the ratings those picks got, or null. */
  average: number | null;
  /** The picks the reader sent them. Null on one's own profile. */
  sentToThem: number | null;
  /** The reader's own average rating of this person's picks. Null on one's own profile or with none rated. */
  myAverage: number | null;
  /** The genres they send most, most first. */
  genres: string[];
  /** Newest first. */
  picks: ProfilePick[];
}

/** A group's page for one of its members: the picks the member can see. */
export interface GroupProfile {
  albums: number;
  average: number | null;
  /** The best rated picks, best first. */
  topPicks: ProfilePick[];
}

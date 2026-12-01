/** The shapes the API sends and the app reads. The server builds them in server/src/views.ts. */
import type { AlbumLinks, Service } from './links.ts';

export interface Track {
  disc: number;
  number: number;
  title: string;
  ms: number | null;
}

export interface Album {
  id: string;
  title: string;
  artist: string;
  year: number | null;
  genre: string | null;
  artworkUrl: string | null;
  trackCount: number | null;
  links: AlbumLinks;
  tracks: Track[];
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

export interface Person {
  id: string;
  name: string;
}

export interface Me extends Person {
  email: string;
  service: Service;
  timeZone: string;
  dropHour: number;
  pushDrops: boolean;
  pushActivity: boolean;
  emailDrops: boolean;
  /** True until they've picked a name: the app shows the welcome screen first. */
  needsSetup: boolean;
}

export interface Group {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  members: Person[];
}

export interface Review {
  userId: string;
  name: string;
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
  body: string;
  createdAt: string;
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
  /** True when it was sent to the whole group rather than only to them. */
  toEveryone: boolean;
  album: Album;
  mine: Review;
  commentCount: number;
  unreadComments: number;
}

export interface TodayGroup {
  group: Pick<Group, 'id' | 'name'>;
  members: Person[];
  today: Delivery | null;
  /** How many albums are lined up for them in this group, and from whom (never which ones). */
  waiting: { from: Person; count: number }[];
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
  to: Person | null;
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
  album: Album;
  createdAt: string;
  withdrawn: boolean;
  /** The reader's own delivery, when it was sent to them. */
  myDelivery: Delivery | null;
  reviews: Review[];
  /** Members it hasn't reached yet (only shown to the sender). */
  waitingFor: Person[];
  comments: Comment[];
}

export interface HistoryItem {
  recId: string;
  direction: 'received' | 'sent';
  dayKey: string | null;
  groupId: string;
  groupName: string;
  album: Pick<Album, 'id' | 'title' | 'artist' | 'artworkUrl' | 'year'>;
  from: Person;
  to: Person | null;
  /** For received: their own rating. For sent: the ratings it got. */
  ratings: { who: Person; rating: number | null; listened: boolean }[];
  commentCount: number;
}

export const NOTE_MAX = 1000;
export const REC_NOTE_MAX = 280;
export const COMMENT_MAX = 1000;
export const NAME_MAX = 40;
export const GROUP_NAME_MAX = 40;
export const GROUP_MEMBERS_MAX = 12;

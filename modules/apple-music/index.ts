import { requireOptionalNativeModule } from 'expo';

/** What iOS has been told about Apple Music for this app. */
export type AppleMusicStatus = 'authorized' | 'denied' | 'restricted' | 'notDetermined';

const mod = requireOptionalNativeModule<{
  status(): AppleMusicStatus;
  authorize(): Promise<AppleMusicStatus>;
  fetch(path: string): Promise<string>;
  playAlbum(albumId: string, index: number, at: number): Promise<void>;
  /** What it goes on to after the album that's on, in order. Answers with the ones it will play. Missing in a build made before it was added. */
  setNext?(albumIds: string[]): Promise<string[]>;
  resume(): Promise<void>;
  skip(by: 1 | -1): Promise<void>;
  pause(): void;
  stop(): void;
  seek(seconds: number): void;
  playerState(): AppleMusicPlayerState;
}>('AppleMusic');

/** Where the app's player is. `albumId` is '' when nothing is queued. */
export interface AppleMusicPlayerState {
  albumId: string;
  playing: boolean;
  /** Seconds into the current song. */
  position: number;
  /** Seconds, 0 when unknown. */
  duration: number;
  /** The current song's title. */
  title: string;
}

/**
 * The phone's side of Apple Music (ios/AppleMusicModule.swift). All of it is null in a build made
 * before the module was added, and on the web, where there is no MusicKit: callers treat null as
 * "not available here" (src/lib/appleMusic.ts).
 */
export const appleMusicNative = mod;

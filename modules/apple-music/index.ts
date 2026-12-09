import { requireOptionalNativeModule } from 'expo';

/** What iOS has been told about Apple Music for this app. */
export type AppleMusicStatus = 'authorized' | 'denied' | 'restricted' | 'notDetermined';

const mod = requireOptionalNativeModule<{
  status(): AppleMusicStatus;
  authorize(): Promise<AppleMusicStatus>;
  fetch(path: string): Promise<string>;
}>('AppleMusic');

/**
 * The phone's side of Apple Music (ios/AppleMusicModule.swift). All of it is null in a build made
 * before the module was added, and on the web, where there is no MusicKit: callers treat null as
 * "not available here" (src/lib/appleMusic.ts).
 */
export const appleMusicNative = mod;

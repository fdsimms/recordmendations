/**
 * Apple Music sometimes takes a new album and then plays nothing, with no error, most often just
 * after another album was on. Starting it again gets it going, so a start is checked and repeated
 * (playAppleAlbum in src/lib/appleMusic.ts). No dependencies, so it can be tested.
 */

/** How long a start is given to make sound. */
const PATIENCE_MS = 3000;
const LOOK_MS = 250;
const TRIES = 3;

export interface Starting {
  /** Puts the album on and plays it. */
  start: () => Promise<void>;
  /** Where the player is. `playing` is about the album being started. */
  read: () => { playing: boolean; position: number };
  /** False once someone has paused, stopped or started something else: then this start is dropped. */
  wanted: () => boolean;
  wait: (ms: number) => Promise<void>;
}

/** Starts it, and again if the song's clock doesn't move. It gives up quietly after a few tries: the player's own buttons still work. */
export async function startPlaying({ start, read, wanted, wait }: Starting): Promise<void> {
  for (let i = 0; i < TRIES; i++) {
    await start();
    let first: number | null = null;
    for (let waited = 0; waited < PATIENCE_MS; waited += LOOK_MS) {
      await wait(LOOK_MS);
      if (!wanted()) return;
      const { playing, position } = read();
      // Saying it's playing isn't enough: it can say so with the clock stopped.
      if (!playing) continue;
      if (first === null) first = position;
      else if (position > first) return;
    }
  }
}

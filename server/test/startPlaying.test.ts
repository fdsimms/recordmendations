import { describe, expect, it } from 'vitest';
import { startPlaying } from '../../shared/startPlaying.ts';

/** A player that starts making sound on the given attempt. */
function player(worksOn: number, { claims = false } = {}) {
  let starts = 0;
  let position = 0;
  let wanted = true;
  return {
    starts: () => starts,
    drop: () => (wanted = false),
    start: async () => {
      starts++;
      position = 0;
    },
    read: () => ({ playing: claims || starts >= worksOn, position }),
    wanted: () => wanted,
    wait: async (ms: number) => {
      if (starts >= worksOn) position += ms / 1000;
    },
  };
}

describe('startPlaying', () => {
  it('starts once when the music moves', async () => {
    const p = player(1);
    await startPlaying(p);
    expect(p.starts()).toBe(1);
  });

  it('starts again when nothing plays', async () => {
    const p = player(2);
    await startPlaying(p);
    expect(p.starts()).toBe(2);
  });

  it('starts again when it says it is playing but the clock is stopped', async () => {
    const p = player(2, { claims: true });
    await startPlaying(p);
    expect(p.starts()).toBe(2);
  });

  it('gives up after three tries', async () => {
    const p = player(99);
    await startPlaying(p);
    expect(p.starts()).toBe(3);
  });

  it('leaves it alone once someone has paused or moved on', async () => {
    const p = player(99);
    const wait = async () => void p.drop();
    await startPlaying({ ...p, wait });
    expect(p.starts()).toBe(1);
  });
});

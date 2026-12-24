/** Where the tape deck and the TV say they are: where the player is, except while a hand is moving it and until the player has caught up. shared/tape.ts has the rule. */
import { useEffect, useRef, useState } from 'react';
import { caughtUp } from '../../shared/tape';

export interface Place {
  t: number;
  /** A hand is moving it: show it there. */
  move: (t: number) => void;
  /** The player has been told to go there. */
  ask: (t: number) => void;
}

export function usePlace(t: number, playing: boolean): Place {
  const [at, setAt] = useState<number | null>(null);
  const asked = useRef<{ t: number; since: number } | null>(null);
  useEffect(() => {
    const a = asked.current;
    if (!a || !caughtUp(a.t, { t, playing }, (Date.now() - a.since) / 1000)) return;
    asked.current = null;
    setAt(null);
  }, [t, playing, at]);
  return {
    t: at ?? t,
    move: (to) => {
      asked.current = null;
      setAt(to);
    },
    ask: (to) => {
      asked.current = { t: to, since: Date.now() };
      setAt(to);
    },
  };
}

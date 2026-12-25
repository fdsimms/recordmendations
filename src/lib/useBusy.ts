/**
 * Whether something is on its way to the server, for a button's spinner. `run` does the work and
 * `busy` is true until it's finished. A tap while it's still going does nothing. Ask any question
 * (`confirm`) before calling `run`, so the button doesn't spin behind it.
 */
import { useCallback, useRef, useState } from 'react';

export function useBusy(): [busy: boolean, run: (work: () => Promise<unknown>) => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const going = useRef(false);
  const run = useCallback(async (work: () => Promise<unknown>) => {
    if (going.current) return;
    going.current = true;
    setBusy(true);
    try {
      await work();
    } finally {
      going.current = false;
      setBusy(false);
    }
  }, []);
  return [busy, run];
}

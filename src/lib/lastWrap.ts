/** The wrapping they chose last time, on this device, so the next pick starts with it. */
import { useEffect, useState } from 'react';
import { DEFAULT_WRAP, isWrap, type Wrap } from '../../shared/wrap';
import { storage } from './storage';

/** The share sheet starts with it too (targets/share/SharedSession.swift). */
const KEY = 'rec.wrap';

export function useLastWrap(): [Wrap, (w: Wrap) => void] {
  const [wrap, setWrap] = useState<Wrap>(DEFAULT_WRAP);
  useEffect(() => {
    void storage
      .get(KEY)
      .then((saved) => isWrap(saved) && setWrap(saved))
      .catch(() => undefined);
  }, []);
  return [
    wrap,
    (w) => {
      setWrap(w);
      void storage.set(KEY, w).catch(() => undefined);
    },
  ];
}

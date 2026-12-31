import { post } from './api';
import { invalidate } from './useApi';

/** Marks the pick as listened, if it's one they were sent. A failure is let go: they can still mark it by hand. */
export function markPlayed(recId: string) {
  void post<{ marked: boolean }>(`/recs/${recId}/played`)
    .then((r) => r.marked && invalidate())
    .catch(() => undefined);
}

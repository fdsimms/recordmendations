/**
 * Who sends today's album. Each member gets at most one album a day in each group. When more than
 * one person has something lined up for them, the senders take turns: whoever's album reached them
 * least recently goes first (someone who has never sent them one, first of all), ties broken by
 * who joined the group first. From that sender, the album at the top of their queue goes.
 */

export interface PendingRec {
  recId: string;
  senderId: string;
  /** The sender's own queue order: lower goes first. */
  position: number;
  createdAt: string;
}

export function pickNextRec(
  pending: readonly PendingRec[],
  /** When each sender's album last reached this person in this group (ISO), if ever. */
  lastDeliveredFrom: ReadonlyMap<string, string>,
  /** Member ids in the order they joined. */
  memberOrder: readonly string[],
): PendingRec | null {
  if (pending.length === 0) return null;
  const senders = [...new Set(pending.map((p) => p.senderId))];
  const joinIndex = (id: string) => {
    const i = memberOrder.indexOf(id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  senders.sort((a, b) => {
    const la = lastDeliveredFrom.get(a) ?? '';
    const lb = lastDeliveredFrom.get(b) ?? '';
    if (la !== lb) return la < lb ? -1 : 1;
    return joinIndex(a) - joinIndex(b);
  });
  const sender = senders[0];
  const theirs = pending
    .filter((p) => p.senderId === sender)
    .sort((a, b) => a.position - b.position || (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
  return theirs[0];
}

/** A position between two neighbors in a queue (either may be missing), for moving one item. */
export function positionBetween(before: number | null, after: number | null): number {
  if (before === null && after === null) return 1;
  if (before === null) return (after as number) - 1;
  if (after === null) return before + 1;
  return (before + after) / 2;
}

import type { QueuedRec } from '../../shared/types';

/** Picks lined up in a group that haven't gone out to anyone yet: what QUEUE_MAX limits, and what a new pick can replace (linedUpRecs on the server). */
export const linedUpIn = (queue: QueuedRec[], groupId: string) => queue.filter((r) => r.groupId === groupId && r.deliveredTo.length === 0);

/** The pick that goes out next: the first one that isn't held back for one person. */
export const nextUpIn = (queue: QueuedRec[], groupId: string) => queue.find((r) => r.groupId === groupId && !r.held)?.id;

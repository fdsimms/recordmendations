/** Which picks are still wrapped, and opening one. */
import type { Delivery } from '../../shared/types';
import type { Wrap } from '../../shared/wrap';
import { post } from './api';
import { invalidate } from './useApi';

/** The ones opened here, so a page loaded just before, or a phone that couldn't reach the server, doesn't wrap one up again. */
const opened = new Set<string>();

/** What a pick is still wrapped in, or null once it's open. */
export const wrapOn = (d: Pick<Delivery, 'id' | 'wrapped'>): Wrap | null => (opened.has(d.id) ? null : d.wrapped);

/** They opened it. Never stops for the server: the album is on screen either way, and if this doesn't get through it's only wrapped again the next time the app starts. */
export async function open(d: Pick<Delivery, 'id'>) {
  opened.add(d.id);
  await post(`/deliveries/${d.id}/open`).catch(() => undefined);
  invalidate();
}

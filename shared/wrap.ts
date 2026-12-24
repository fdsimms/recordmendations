/**
 * How a pick arrives: wrapped, so its cover is a surprise until whoever got it opens it. The sender
 * chooses what it's wrapped in. Imported by the app and the server.
 */
export const WRAPS = ['paper', 'mailer'] as const;
export type Wrap = (typeof WRAPS)[number];

export const WRAP_NAMES: Record<Wrap, string> = { paper: 'Wrapping paper', mailer: 'Record mailer' };

/** What a pick comes in when its sender didn't say (an app from before there was a choice). */
export const DEFAULT_WRAP: Wrap = 'paper';

export const isWrap = (v: unknown): v is Wrap => WRAPS.includes(v as Wrap);

/**
 * The album day. Each person's new album arrives at their own drop hour (7 AM by default), in their
 * own time zone, so the day a delivery belongs to is the local date of (now minus the drop hour):
 * at 6:59 AM it is still yesterday's album. Everything that decides "today" goes through
 * `albumDayKey`; never cut a day out of `toISOString()`, which is UTC.
 */

export const DEFAULT_DROP_HOUR = 7;
export const DEFAULT_TIME_ZONE = 'America/New_York';

interface Parts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

/** The wall-clock date and time of `at` in `timeZone`. An unknown zone falls back to the default. */
export function wallClock(at: Date, timeZone: string): Parts {
  let f = formatters.get(timeZone);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', {
        timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return wallClock(at, DEFAULT_TIME_ZONE);
    }
    formatters.set(timeZone, f);
  }
  const out: Record<string, number> = {};
  for (const p of f.formatToParts(at)) if (p.type !== 'literal') out[p.type] = Number(p.value);
  return { year: out.year, month: out.month, day: out.day, hour: out.hour % 24, minute: out.minute };
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Calendar arithmetic on a YYYY-MM-DD key, with no time zone involved. */
export function addDaysToKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The album day `at` belongs to for someone in `timeZone` whose album arrives at `dropHour`. */
export function albumDayKey(at: Date, timeZone: string, dropHour: number): string {
  const w = wallClock(at, timeZone);
  const key = `${w.year}-${pad(w.month)}-${pad(w.day)}`;
  return w.hour < dropHour ? addDaysToKey(key, -1) : key;
}

/** Whole days from `from` to `to`, both YYYY-MM-DD. */
export function daysBetween(from: string, to: string): number {
  const ms = (k: string) => {
    const [y, m, d] = k.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

/** "7 AM", "12 PM", "9 PM": how a drop hour is written in the app. */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return '12 AM';
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Today", "Yesterday", "Saturday" (within a week) or "Mar 4" / "Mar 4, 2024" for an album day. */
export function dayLabel(key: string, todayKey: string): string {
  const diff = daysBetween(key, todayKey);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const [y, m, d] = key.split('-').map(Number);
  if (diff > 1 && diff < 7) return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const [ty] = todayKey.split('-').map(Number);
  return y === ty ? `${MONTHS[m - 1]} ${d}` : `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "Dec 1, 2026": an album day written out where there's no "today" to compare it with. */
export function shortDate(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/**
 * How many days in a row, ending today or yesterday, have a listened album. Today not being
 * listened to yet doesn't break the streak: the day isn't over.
 */
export function listeningStreak(listenedDays: Iterable<string>, todayKey: string): number {
  const set = new Set(listenedDays);
  let day = set.has(todayKey) ? todayKey : addDaysToKey(todayKey, -1);
  let n = 0;
  while (set.has(day)) {
    n++;
    day = addDaysToKey(day, -1);
  }
  return n;
}

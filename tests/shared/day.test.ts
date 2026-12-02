import { describe, expect, it } from 'vitest';
import { addDaysToKey, albumDayKey, dayLabel, hourLabel, isDropDay, listeningStreak, nextDropDay, shortDate, upcomingDayLabel, wallClock, weekdayOf } from '../../shared/day.ts';

describe('albumDayKey', () => {
  it('is still yesterday before the drop hour, in the person’s own zone', () => {
    // 11:30 UTC is 6:30 AM in New York (EST, December).
    expect(albumDayKey(new Date('2026-12-01T11:30:00Z'), 'America/New_York', 7)).toBe('2026-11-30');
    expect(albumDayKey(new Date('2026-12-01T12:00:00Z'), 'America/New_York', 7)).toBe('2026-12-01');
  });

  it('uses each person’s zone, so one instant can be two different days', () => {
    const at = new Date('2026-12-01T20:00:00Z');
    expect(albumDayKey(at, 'America/Los_Angeles', 7)).toBe('2026-12-01');
    expect(albumDayKey(at, 'Pacific/Kiritimati', 7)).toBe('2026-12-02');
  });

  it('handles a half-hour zone and a midnight drop', () => {
    // 03:00 UTC is 11:30 PM the day before in St. John's (UTC-3:30).
    expect(albumDayKey(new Date('2026-12-02T03:00:00Z'), 'America/St_Johns', 0)).toBe('2026-12-01');
  });

  it('falls back to the default zone for an unknown one', () => {
    expect(wallClock(new Date('2026-12-01T12:00:00Z'), 'Not/AZone').hour).toBe(7);
  });

  it('crosses the DST change on the wall clock, not by 24-hour steps', () => {
    // March 8, 2026: New York springs forward at 2 AM. 7 AM EDT is 11:00 UTC.
    expect(albumDayKey(new Date('2026-03-08T10:59:00Z'), 'America/New_York', 7)).toBe('2026-03-07');
    expect(albumDayKey(new Date('2026-03-08T11:00:00Z'), 'America/New_York', 7)).toBe('2026-03-08');
  });
});

describe('day helpers', () => {
  it('adds days across months and leap years', () => {
    expect(addDaysToKey('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDaysToKey('2026-01-01', -1)).toBe('2025-12-31');
  });

  it('labels days the way the app talks', () => {
    expect(dayLabel('2026-12-01', '2026-12-01')).toBe('Today');
    expect(dayLabel('2026-11-30', '2026-12-01')).toBe('Yesterday');
    expect(dayLabel('2026-11-28', '2026-12-01')).toBe('Saturday');
    expect(dayLabel('2026-03-04', '2026-12-01')).toBe('Mar 4');
    expect(dayLabel('2025-03-04', '2026-12-01')).toBe('Mar 4, 2025');
    expect(shortDate('2026-12-01')).toBe('Dec 1, 2026');
  });

  it('writes hours as a clock does', () => {
    expect([0, 7, 12, 21].map(hourLabel)).toEqual(['12 AM', '7 AM', '12 PM', '9 PM']);
  });

  it('counts a run of listened albums that today hasn’t broken yet', () => {
    const a = (dayKey: string, listened: boolean) => ({ dayKey, listened });
    expect(listeningStreak([a('2026-11-29', true), a('2026-11-30', true), a('2026-12-01', false)], '2026-12-01')).toBe(2);
    expect(listeningStreak([a('2026-11-29', true), a('2026-11-30', true), a('2026-12-01', true)], '2026-12-01')).toBe(3);
    expect(listeningStreak([a('2026-11-29', true), a('2026-11-30', false)], '2026-12-01')).toBe(0);
    // Counted in albums, so a weekly group's quiet days don't break it.
    expect(listeningStreak([a('2026-11-16', true), a('2026-11-23', true), a('2026-11-30', true)], '2026-12-01')).toBe(3);
  });
});

describe('cadence', () => {
  it('knows which album days a group gets an album on', () => {
    // Dec 5, 2026 is a Saturday.
    expect(weekdayOf('2026-12-05')).toBe(6);
    expect(isDropDay('2026-12-05', 'daily', 1)).toBe(true);
    expect(isDropDay('2026-12-05', 'weekdays', 1)).toBe(false);
    expect(isDropDay('2026-12-07', 'weekdays', 1)).toBe(true);
    expect(isDropDay('2026-12-07', 'weekly', 1)).toBe(true);
    expect(isDropDay('2026-12-08', 'weekly', 1)).toBe(false);
  });

  it('finds the next album day and says it plainly', () => {
    expect(nextDropDay('2026-12-04', 'weekdays', 1)).toBe('2026-12-07');
    expect(nextDropDay('2026-12-01', 'weekly', 5)).toBe('2026-12-04');
    expect(nextDropDay('2026-12-07', 'weekly', 1)).toBe('2026-12-14');
    expect(upcomingDayLabel('2026-12-02', '2026-12-01')).toBe('tomorrow');
    expect(upcomingDayLabel('2026-12-07', '2026-12-04')).toBe('Monday');
    expect(upcomingDayLabel('2026-12-14', '2026-12-01')).toBe('Dec 14');
  });
});

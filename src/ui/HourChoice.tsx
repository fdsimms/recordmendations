import React, { useState } from 'react';
import { hourLabel } from '../../shared/day';
import { Choice } from './kit';

/** The usual times to offer first; "Other" opens every hour of the day. */
export const DROP_HOURS = [5, 6, 7, 8, 9, 10, 12, 17];
export const ALL_HOURS = Array.from({ length: 24 }, (_, h) => h);
const OTHER = 'other';

/** Picks the hour an album arrives: a few common times, or any hour through "Other". */
export function HourChoice({ value, onChange }: { value: number; onChange: (hour: number) => void }) {
  // A saved hour that isn't one of the usual ones starts with the full list open, so it shows as picked.
  const [open, setOpen] = useState(!DROP_HOURS.includes(value));
  const options: { value: number | typeof OTHER; label: string }[] = open
    ? ALL_HOURS.map((h) => ({ value: h, label: hourLabel(h) }))
    : [...DROP_HOURS.map((h) => ({ value: h, label: hourLabel(h) })), { value: OTHER, label: 'Other' }];
  return (
    <Choice
      options={options}
      value={value}
      onChange={(v) => {
        if (v === OTHER) setOpen(true);
        else onChange(v);
      }}
    />
  );
}

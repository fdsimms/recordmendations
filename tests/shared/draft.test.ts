import { describe, expect, it } from 'vitest';
import { draftNote } from '../../shared/draft.ts';

describe('a note being written', () => {
  it('follows what is saved until something is typed', () => {
    expect(draftNote(null, 'Loud')).toEqual({ note: 'Loud', typedSince: false });
    // The page opened with an older copy, and the newer one has arrived since.
    expect(draftNote(null, 'Loud, and it grows on you')).toEqual({ note: 'Loud, and it grows on you', typedSince: false });
  });
  it('keeps what was typed, and knows when it has been saved', () => {
    expect(draftNote('Quiet', 'Loud')).toEqual({ note: 'Quiet', typedSince: true });
    expect(draftNote('Quiet ', 'Quiet')).toEqual({ note: 'Quiet ', typedSince: false });
    expect(draftNote('', 'Loud')).toEqual({ note: '', typedSince: true });
  });
});

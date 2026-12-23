import React from 'react';
import { Row, T } from './kit';
import { space } from './theme';

/**
 * Small facts side by side as plain text (an album's year, genre and length; the genres someone sends), with
 * room between them rather than a dot or an outline: outlined they looked like buttons. A narrow phone wraps
 * between facts, never inside one.
 */
export function Facts({ facts }: { facts: string[] }) {
  if (facts.length === 0) return null;
  return (
    <Row wrap style={{ columnGap: space.lg, rowGap: space.xs }}>
      {facts.map((fact) => (
        <T key={fact} v="small" soft>
          {fact}
        </T>
      ))}
    </Row>
  );
}

import React from 'react';
import { Row, T } from './kit';
import { space, useColors } from './theme';

/**
 * Small facts side by side as plain text (an album's year, genre and length; the genres someone sends), with
 * room between them rather than a dot or an outline: outlined they looked like buttons. A narrow phone wraps
 * between facts, never inside one. `onArt` is for facts high up on `ArtGlow`, where the soft color is too faint over a bright cover.
 */
export function Facts({ facts, onArt }: { facts: string[]; onArt?: boolean }) {
  const c = useColors();
  if (facts.length === 0) return null;
  return (
    <Row wrap style={{ columnGap: space.lg, rowGap: space.xs }}>
      {facts.map((fact) => (
        <T key={fact} v="small" color={onArt ? c.ink : c.inkSoft}>
          {fact}
        </T>
      ))}
    </Row>
  );
}

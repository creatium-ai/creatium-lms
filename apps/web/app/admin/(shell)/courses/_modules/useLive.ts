import { useState } from 'react';
import type { SaveEnd } from './save-edit';

/** Whether learners see what is saved right away: from the start, or as a refused save told. */
export function useLive(atFirst: boolean) {
  const [isFound, setFound] = useState(false);
  const learn = (end: SaveEnd) => {
    if (end.kind === 'refused' && end.failure.kind === 'published_meanwhile') {
      setFound(true);
    }
  };
  return { isLive: atFirst || isFound, learn };
}

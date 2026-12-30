'use client';

import { useEffect, useState } from 'react';
import type { Counts } from '../_course/draft-counts';

const NONE: Counts = new Map();

/**
 * The numbers once they are here. Those known before stay until then, so a card that is on the next
 * page of the list too does not lose them for a moment. None when they cannot be read.
 */
export function useCounts(asked: Promise<Counts> | undefined): Counts {
  const [known, setKnown] = useState(NONE);
  // The server can omit counts while the same list stays mounted.
  if (asked === undefined && known !== NONE) {
    setKnown(NONE);
  }
  useEffect(() => {
    let isWanted = asked !== undefined;
    const take = (found: Counts = NONE) => (isWanted ? setKnown(found) : undefined);
    void Promise.resolve(asked).then(take, () => take());
    return () => {
      isWanted = false;
    };
  }, [asked]);
  return asked === undefined ? NONE : known;
}

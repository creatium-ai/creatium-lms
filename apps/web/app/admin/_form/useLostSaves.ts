'use client';

import { useState } from 'react';

/** The saves of one form that got no answer, with all the form had in it. */
export function useLostSaves<T>() {
  const [lost, setLost] = useState<readonly T[]>([]);
  return {
    lost,
    lose: (sent: T) => setLost((before) => [...before, sent]),
    forget: () => setLost([]),
  };
}

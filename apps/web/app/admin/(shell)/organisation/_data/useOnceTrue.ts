'use client';

import { useState } from 'react';

/** Stays true once it was: a search box must not go away because of what it found. */
export function useOnceTrue(now: boolean): boolean {
  const [was, setWas] = useState(now);
  if (now && !was) {
    setWas(true);
  }
  return was || now;
}

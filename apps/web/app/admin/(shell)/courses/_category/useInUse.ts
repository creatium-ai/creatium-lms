'use client';

import { useEffect, useState } from 'react';
import { categoriesInUseAction } from './actions';
import type { CategoryInUse } from './rename';

/**
 * Every category with its courses, as the server counts them now: null until it did, or when it
 * could not. What a refused save brings goes in its place.
 */
export function useInUse() {
  const [inUse, setInUse] = useState<CategoryInUse[] | null>(null);
  useEffect(() => {
    let isLeft = false;
    const ask = async () => {
      const found = await categoriesInUseAction().catch(() => null);
      if (!isLeft) {
        setInUse((newer) => newer ?? found);
      }
    };
    void ask();
    return () => {
      isLeft = true;
    };
  }, []);
  return [inUse, setInUse] as const;
}

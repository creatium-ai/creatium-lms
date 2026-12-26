'use client';

import { useEffect, useState } from 'react';
import type { ConnectWay } from './shell-model';

/** Null until it is known: nobody waits for a line of the shell. */
export function useWay(coming: Promise<ConnectWay | null> | undefined): ConnectWay | null {
  const [way, setWay] = useState<ConnectWay | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void coming?.then((known) => isCurrent && setWay(known));
    return () => {
      isCurrent = false;
    };
  }, [coming]);
  return way;
}

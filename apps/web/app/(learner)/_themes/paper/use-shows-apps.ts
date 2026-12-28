import { useState } from 'react';

/**
 * Whether Settings has a card for apps. With none there is no card, but one that was there stays
 * for this visit: it still has to say that the last account was disconnected.
 */
export function useShowsApps(count: number): boolean {
  const [hadSome, setHadSome] = useState(count > 0);
  if (count > 0 && !hadSome) {
    setHadSome(true);
  }
  return count > 0 || hadSome;
}

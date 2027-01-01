import { useState } from 'react';
import type { Failure } from '../_actions/outcome';

/**
 * Whether learners see what is saved right away, as the person was told: when the page was opened,
 * or by a refused save. The page can be read again under an open dialog. What that finds is not
 * taken over: nobody has read it, so the next save has to ask.
 */
export function useLive(atFirst: boolean) {
  const [isLive, setLive] = useState(atFirst);
  const learn = (end: { kind: string; failure?: Pick<Failure, 'kind'> }) => {
    if (end.failure?.kind === 'published_meanwhile') {
      setLive(true);
    }
  };
  return { isLive, learn, onPublished: () => setLive(true), reset: () => setLive(atFirst) };
}

import { useRef } from 'react';
import type { BrandView } from '../../../../_api/brand';
import type { Part, Seen } from './brand-parts';
import type { BrandResult } from './change';

/** What was sent without an answer. It may be live, and then it is no change of someone else. */
export function useLostAnswers() {
  const lost = useRef<readonly Part[]>([]);
  const track = (part: Part): Part => ({
    ...part,
    send: async (...args) => {
      // A call that never left throws, and has no answer either.
      const result = await part.send(...args).catch((): BrandResult => ({ kind: 'unreachable' }));
      if (result.kind === 'done') {
        lost.current = lost.current.filter(({ of }) => of !== part.of);
      } else if (result.kind === 'unreachable') {
        lost.current = [...lost.current, part];
      }
      return result;
    },
  });
  /** What this page knows, so what may be saved over. */
  const seen = (live: BrandView): Seen => ({
    looks: [live.look, ...lost.current.flatMap(({ colors }) => colors ?? [])],
    themes: [live.theme, ...lost.current.flatMap(({ theme }) => theme ?? [])],
  });
  return { track, seen };
}

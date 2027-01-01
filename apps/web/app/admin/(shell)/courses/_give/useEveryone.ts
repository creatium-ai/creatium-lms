import { useRef, useState } from 'react';
import { unlessOld } from '../../../../_update/old-page';
import { findEveryoneAction } from './actions';
import { everyoneFailed, GIVE_COPY as C } from './copy';
import type { From, Named } from './everyone';

/** Everyone of a list, a group or a team, asked for when it is needed. */
export function useEveryone(onFound: (people: Named[]) => void) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const running = useRef(false);
  const ask = async (from: From): Promise<void> => {
    if (running.current) {
      return;
    }
    running.current = true;
    setBusy(true);
    const answer = await unlessOld(findEveryoneAction(from), { kind: 'unreachable' });
    running.current = false;
    setBusy(false);
    if (answer?.kind === 'people') {
      onFound(answer.people);
    } else if (answer !== null) {
      setProblem(answer.kind === 'too_many' ? C.tooMany : everyoneFailed(answer));
    }
  };
  return { busy, problem, ask: (from: From) => void ask(from), forget: () => setProblem(null) };
}

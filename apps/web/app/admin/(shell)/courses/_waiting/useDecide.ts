'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { Decision } from '../../../../_api/waiting-changes';
import { decideOnWaitingAction } from '../_actions/actions';
import type { DecideResult } from '../_actions/waiting';
import { failureText } from '../_copy/reasons';
import { DECIDED, DECIDED_BY_OTHER, WAITING_COPY as C } from './waiting-copy';

const ASKED = { apply: 'applied', discard: 'discarded' } as const;

export interface Deciding {
  /** Which of the two is on its way. */
  busy: Decision | null;
  /** Why nothing was decided. */
  refused: string | null;
  /** What became of the last one, for the page once the dialog is closed. */
  done: string | null;
  decide: (changeId: string, decision: Decision) => Promise<void>;
  /** Another change is opened: what was said about the last one is over. */
  begin: () => void;
}

/** Applies or discards changes of one course, one at a time. */
export function useDecide(courseId: string, onDecided: () => void): Deciding {
  const router = useRouter();
  const [busy, setBusy] = useState<Decision | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const sending = useRef(false);

  const begin = () => {
    setRefused(null);
    setDone(null);
  };
  const decide = async (changeId: string, decision: Decision) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(decision);
    setRefused(null);
    const result = await decideOnWaitingAction(courseId, changeId, decision).catch(
      (): DecideResult => ({ kind: 'unreachable' }),
    );
    sending.current = false;
    setBusy(null);
    if (result.kind === 'applied' || result.kind === 'discarded') {
      setDone((result.kind === ASKED[decision] ? DECIDED : DECIDED_BY_OTHER)[result.kind]);
      onDecided();
    } else {
      setRefused(failureText(result, C.refused));
    }
    router.refresh();
  };
  return { busy, refused, done, decide, begin };
}

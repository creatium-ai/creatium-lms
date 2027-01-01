'use client';

import type { MyHandIns, PeerReviewContent } from '@open-lms/contracts';
import { useRef, useState } from 'react';
import { sendPeerReview, takePeerWork } from '../_client/hand-ins';
import type { ClientResult } from '../_client/learner-api';
import type { LivePlayable } from '../_course/use-course';
import type { PeerTrouble } from './peer-copy';
import { checkAnswers, type ReviewDraft, type ReviewErrors } from './review-draft';
import type { HandIns } from './use-hand-ins';

interface Calling {
  live: LivePlayable;
  work: Pick<HandIns, 'show' | 'read'>;
  /** Reads the questions again: their author may have changed them. */
  readTask: () => void;
}

/** One call at a time, and what came of it. */
function useCall({ live, work, readTask }: Calling) {
  const [trouble, setTrouble] = useState<PeerTrouble | null>(null);
  const [isBusy, setBusy] = useState(false);
  const busy = useRef(false);
  /** `otherwise`: what to say when no answer came. True once it is done. */
  const run = async (
    call: () => Promise<ClientResult<MyHandIns>>,
    otherwise: PeerTrouble,
  ): Promise<boolean> => {
    if (busy.current) {
      return false;
    }
    busy.current = true;
    setBusy(true);
    setTrouble(null);
    const answer = await call();
    if (answer.ok) {
      work.show(answer);
      await live.refresh();
    } else if (answer.failure.code === 'conflict') {
      setTrouble('changed');
      readTask();
      await work.read();
    } else if (!work.show(answer)) {
      setTrouble(otherwise);
    }
    busy.current = false;
    setBusy(false);
    return answer.ok;
  };
  return { trouble, isBusy, run };
}

interface Reviewing extends Calling {
  attemptId: string;
  questions: PeerReviewContent['questions'];
}

/** Taking the work of somebody else, and sending what the learner says of it. */
export function usePeerReview({ attemptId, questions, ...calling }: Reviewing) {
  const [draft, setDraft] = useState<ReviewDraft>({});
  const [errors, setErrors] = useState<ReviewErrors>({});
  const { run, trouble, isBusy } = useCall(calling);
  const change = (at: number, text: string) => {
    setErrors({});
    setDraft((now) => ({ ...now, [at]: text }));
  };
  const take = () => run(() => takePeerWork(attemptId), 'not_taken');
  const send = async (reviewId: string): Promise<void> => {
    const checked = checkAnswers(questions, draft);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok) {
      return;
    }
    const { answers } = checked;
    if (await run(() => sendPeerReview(attemptId, reviewId, { answers }), 'failed')) {
      setDraft({});
    }
  };
  return { draft, errors, trouble, isBusy, change, take, send };
}

export type PeerReview = ReturnType<typeof usePeerReview>;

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
  /** `otherwise`: what to say when no answer came. */
  const run = async (
    call: () => Promise<ClientResult<MyHandIns>>,
    otherwise: PeerTrouble,
  ): Promise<void> => {
    if (busy.current) {
      return;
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
  };
  return { trouble, isBusy, run };
}

interface Reviewing extends Calling {
  attemptId: string;
  questions: PeerReviewContent['questions'];
  /** The review that is asked for now. */
  reviewId: string | undefined;
}

interface Typed {
  /** Of which review it is. */
  reviewId: string | undefined;
  draft: ReviewDraft;
  errors: ReviewErrors;
}

const EMPTY: Pick<Typed, 'draft' | 'errors'> = { draft: {}, errors: {} };

/** Taking the work of somebody else, and sending what the learner says of it. */
export function usePeerReview({ attemptId, questions, reviewId, ...calling }: Reviewing) {
  const [typed, setTyped] = useState<Typed>({ reviewId, draft: {}, errors: {} });
  // The next work never opens with what was typed about the last one.
  const { draft, errors } = typed.reviewId === reviewId ? typed : EMPTY;
  const { run, trouble, isBusy } = useCall(calling);
  const change = (at: number, text: string) => {
    setTyped({ reviewId, draft: { ...draft, [at]: text }, errors: {} });
  };
  const take = () => run(() => takePeerWork(attemptId), 'not_taken');
  const send = async (sending: string): Promise<void> => {
    const checked = checkAnswers(questions, draft);
    setTyped({ reviewId, draft, errors: checked.ok ? {} : checked.errors });
    if (!checked.ok) {
      return;
    }
    const { answers } = checked;
    await run(() => sendPeerReview(attemptId, sending, { answers }), 'failed');
  };
  return { draft, errors, trouble, isBusy, change, take, send };
}

export type PeerReview = ReturnType<typeof usePeerReview>;

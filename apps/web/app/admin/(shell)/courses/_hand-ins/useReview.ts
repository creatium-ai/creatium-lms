'use client';

import type { HandInForReview, HandInRow, ReviewHandInBody } from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText } from '../_copy/reasons';
import { answerHandIn, readHandIn, type ReviewOutcome } from './actions';
import { HAND_IN_COPY as C, learnerName, saidAccepted, saidRevise } from './copy';
import { checkReview, type ReviewDraft, type ReviewErrors } from './review-draft';

export interface ReviewProps {
  courseId: string;
  row: HandInRow;
  /** Told what to say once the answer is kept. */
  onSaved: (said: string) => void;
}

const whyNot = (outcome: Exclude<ReviewOutcome, { kind: 'saved' }>): string =>
  outcome.kind === 'gone' ? C.gone : failureText(outcome, C.changed);

/** The work, undefined while it loads and null when it is not there. */
function useWork(courseId: string, handInId: string) {
  const [work, setWork] = useState<HandInForReview | null>();
  const isHere = useRef(true);
  const read = useCallback(async () => {
    const found = await readHandIn({ courseId, handInId }).catch(() => null);
    if (isHere.current) {
      setWork(found);
    }
  }, [courseId, handInId]);
  useEffect(() => {
    isHere.current = true;
    void read();
    return () => {
      isHere.current = false;
    };
  }, [read]);
  return { work, read };
}

/** Reading one hand-in and answering it. What was typed stays when the answer is not kept. */
export function useReview({ courseId, row, onSaved }: ReviewProps) {
  const { work, read } = useWork(courseId, row.id);
  const [draft, setDraft] = useState<ReviewDraft>({ comment: '', score: '' });
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [sending, setSending] = useState<ReviewHandInBody['decision'] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const change = (next: Partial<ReviewDraft>) => {
    setErrors({});
    setDraft((now) => ({ ...now, ...next }));
  };
  const answer = async (decision: ReviewHandInBody['decision']): Promise<void> => {
    const checked = checkReview(draft, decision);
    setErrors(checked.ok ? {} : checked.errors);
    if (!checked.ok || sending !== null) {
      return;
    }
    setSending(decision);
    setProblem(null);
    const unsure = { kind: 'unreachable' } as const;
    const outcome = await answerHandIn({ courseId, handInId: row.id }, checked.body).catch(
      () => unsure,
    );
    if (outcome.kind === 'saved') {
      const said = decision === 'accept' ? saidAccepted : saidRevise;
      onSaved(said(learnerName(row.learner)));
      return;
    }
    setProblem(whyNot(outcome));
    if (outcome.kind === 'conflict') {
      await read();
    }
    setSending(null);
  };
  return { work, draft, errors, change, sending, problem, answer };
}

export type Reviewing = ReturnType<typeof useReview>;

'use client';

import type {
  HandInForReview,
  HandInRow,
  HandInState,
  ReviewHandInBody,
} from '@open-lms/contracts';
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

function whyNot(outcome: Exclude<ReviewOutcome, { kind: 'saved' }>): string {
  if (outcome.kind === 'not_published') {
    return C.unpublished;
  }
  return outcome.kind === 'gone' ? C.gone : failureText(outcome, C.changed);
}

function stateOf({ versions }: HandInForReview): HandInState {
  const decision = versions[0]?.review?.decision;
  return decision === 'accept' ? 'accepted' : (decision ?? 'waiting');
}

/** Whether what the list says of this work is no longer so. */
const isOutdated = (row: HandInRow, work: HandInForReview | null | undefined): boolean =>
  work === null ||
  (work !== undefined && (work.versions[0]?.id !== row.id || stateOf(work) !== row.state));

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

/** What the trainer typed, and what is wrong with it. */
function useDraft() {
  const [draft, setDraft] = useState<ReviewDraft>({ comment: '', score: '' });
  const [errors, setErrors] = useState<ReviewErrors>({});
  const change = (next: Partial<ReviewDraft>) => {
    setErrors({});
    setDraft((now) => ({ ...now, ...next }));
  };
  const check = (decision: ReviewHandInBody['decision']) => {
    const checked = checkReview(draft, decision);
    setErrors(checked.ok ? {} : checked.errors);
    return checked;
  };
  return { draft, errors, change, check };
}

/** Reading one hand-in and answering it. What was typed stays when the answer is not kept. */
export function useReview({ courseId, row, onSaved }: ReviewProps) {
  const { work, read } = useWork(courseId, row.id);
  const { check, ...typed } = useDraft();
  const [sending, setSending] = useState<ReviewHandInBody['decision'] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = async (decision: ReviewHandInBody['decision']): Promise<void> => {
    const checked = check(decision);
    if (!checked.ok || sending !== null) {
      return;
    }
    setSending(decision);
    setProblem(null);
    const unsure = { kind: 'unreachable' } as const;
    // The newest version as it is on screen: another can have come since the list was read.
    const handInId = work?.versions[0]?.id ?? row.id;
    const outcome = await answerHandIn({ courseId, handInId }, checked.body).catch(() => unsure);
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
  const { comment, score } = typed.draft;
  /** An answer is begun and can still be sent. */
  const isTyped = work?.canReview === true && `${comment}${score}`.trim() !== '';
  return { work, isOutdated: isOutdated(row, work), ...typed, isTyped, sending, problem, answer };
}

export type Reviewing = ReturnType<typeof useReview>;

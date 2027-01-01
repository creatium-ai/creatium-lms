'use client';

import type {
  HandInForReview,
  HandInRow,
  HandInState,
  ReviewHandInBody,
} from '@open-lms/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { failureText } from '../_copy/reasons';
import { answerHandIn, changePeers, readHandIn, type ReviewOutcome } from './actions';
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

/** Learners review what was handed in first. What comes after that is for the trainer. */
function isReviewedByLearners({ versions, peer }: HandInForReview): boolean {
  const sent = peer?.reviews.filter(({ sentAt, takenAway }) => sentAt !== null && !takenAway) ?? [];
  return peer !== undefined && versions.length === 1 && sent.length >= peer.asked;
}

function stateOf(work: HandInForReview): HandInState {
  const decision = work.versions[0]?.review?.decision;
  if (decision) {
    return decision === 'accept' ? 'accepted' : 'revise';
  }
  return isReviewedByLearners(work) ? 'reviewed' : 'waiting';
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
  return { work, read, show: setWork };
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

/** The reviews of learners: one is taken away, or one more person is asked. */
function usePeers({ courseId, row }: ReviewProps, show: (work: HandInForReview) => void) {
  /** The id of the review that is taken away, or `give`. */
  const [changing, setChanging] = useState<string | null>(null);
  const [hasChanged, setHasChanged] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const change = async (reviewId?: string): Promise<void> => {
    if (changing !== null) {
      return;
    }
    setChanging(reviewId ?? 'give');
    setTrouble(null);
    const unsure = { kind: 'unreachable' } as const;
    const asked = { courseId, handInId: row.id, ...(reviewId && { reviewId }) };
    const outcome = await changePeers(asked).catch(() => unsure);
    if (outcome.kind === 'changed') {
      show(outcome.work);
      setHasChanged(true);
    } else {
      setTrouble(outcome.kind === 'nobody' ? C.nobody : failureText(outcome, C.changed));
    }
    setChanging(null);
  };
  return { changing, hasChanged, trouble, change };
}

/** An answer is begun and can still be sent. */
const isBegun = (work: HandInForReview | null | undefined, { comment, score }: ReviewDraft) =>
  work?.canReview === true && `${comment}${score}`.trim() !== '';

/** Reading one hand-in and answering it. What was typed stays when the answer is not kept. */
export function useReview(props: ReviewProps) {
  const { courseId, row, onSaved } = props;
  const { work, read, show } = useWork(courseId, row.id);
  const peers = usePeers(props, show);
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
  return {
    work,
    isOutdated: peers.hasChanged || isOutdated(row, work),
    ...typed,
    isTyped: isBegun(work, typed.draft),
    sending,
    problem,
    answer,
    peers,
  };
}

export type Reviewing = ReturnType<typeof useReview>;

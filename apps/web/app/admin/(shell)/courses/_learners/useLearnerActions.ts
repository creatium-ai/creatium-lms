'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, type RefObject } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { useFocusKept } from '../../../_ui/useFocusKept';
import { enrolRoundAction, removeLearnerAction } from '../_actions/actions';
import { failureText } from '../_copy/reasons';
import { outcomeText } from '../_enrol/enrol-copy';
import { useMarks, type Markable } from '../_mark/useMarks';
import { LEARNERS_COPY } from './learners-copy';
import type { LearnerRow } from './model';

export interface LearnerMessage {
  text: string;
  /** False when the change did not happen. */
  ok: boolean;
}

const UNREACHABLE: LearnerMessage = { ok: false, text: failureText({ kind: 'unreachable' }, '') };

async function removed(courseId: string, row: LearnerRow): Promise<LearnerMessage> {
  const result = await removeLearnerAction(courseId, row.userId);
  if (result.kind === 'done') {
    return { ok: true, text: `${row.name} was removed. What they did is kept.` };
  }
  if (result.kind === 'kept') {
    return { ok: false, text: `${row.name} is still enrolled. ${LEARNERS_COPY.keptByRule}` };
  }
  const text =
    result.kind === 'gone'
      ? LEARNERS_COPY.alreadyRemoved
      : failureText(result, `${row.name} is still enrolled. ${LEARNERS_COPY.notRemoved}`);
  return { ok: false, text };
}

async function enrolledAgain(courseId: string, row: LearnerRow): Promise<LearnerMessage> {
  const [answer] = await enrolRoundAction(courseId, [row.userId]);
  const outcome = answer?.outcome ?? 'failed';
  return outcome === 'enrolled'
    ? { ok: true, text: `${row.name} is enrolled again, with the progress they had.` }
    : { ok: false, text: `${row.name} was not enrolled: ${outcomeText(outcome)}` };
}

export interface LearnersShown {
  /** The learners the page has now. */
  view: unknown;
  /** Where they are listed. */
  list: RefObject<HTMLElement | null>;
}

/** Who is asked about, and whose dates are open. Once either is done the row may leave the list. */
function useOpened({ view, list }: LearnersShown) {
  const [asking, setAsking] = useState<LearnerRow | null>(null);
  const [dating, setDating] = useState<LearnerRow | null>(null);
  const [marking, mark] = useState<Markable | null>(null);
  const [undoing, undo] = useState<Markable | null>(null);
  const rowMayLeave = useFocusKept({
    shown: view,
    asking: [asking, dating, marking, undoing].some((who) => who !== null),
    list: useCallback(() => list.current, [list]),
  });
  const answered = () => {
    rowMayLeave();
    setAsking(null);
  };
  const datesSaved = () => {
    rowMayLeave();
    setDating(null);
  };
  const close = () => {
    rowMayLeave();
    mark(null);
    undo(null);
  };
  const dialogs = { marking, undoing, mark, undo, close };
  return { asking, setAsking, answered, dating, setDating, datesSaved, dialogs };
}

/** Removing a learner (asked first) and enrolling them again, one change at a time. */
export function useLearnerActions(courseId: string, shown: LearnersShown) {
  const router = useRouter();
  const { asking, setAsking, answered, dating, setDating, datesSaved, dialogs } = useOpened(shown);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<LearnerMessage | null>(null);
  const sending = useRef(false);
  const marks = useMarks(courseId, setMessage, dialogs);

  const run = async (change: typeof removed, row: LearnerRow) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setMessage(null);
    setMessage(await change(courseId, row).catch(() => UNREACHABLE));
    sending.current = false;
    setBusy(false);
    answered();
    refreshAfterChange(router);
  };

  return {
    asking,
    /** Whose due date is being changed. */
    dating,
    changeDue: setDating,
    marks,
    datesSaved,
    say: (text: string) => setMessage({ ok: true, text }),
    busy,
    message,
    cancel: () => setAsking(null),
    remove: () => (asking ? run(removed, asking) : Promise.resolve()),
    /** The row's one button: asks before removing, enrols a removed person straight away. */
    start: (row: LearnerRow) => {
      if (row.removed) {
        void run(enrolledAgain, row);
      } else if (!sending.current) {
        setAsking(row);
      }
    },
  };
}

export type LearnerActions = ReturnType<typeof useLearnerActions>;

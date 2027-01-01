'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useRef, useState, type RefObject } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { useFocusKept } from '../../../_ui/useFocusKept';
import { enrolRoundAction, removeLearnerAction } from '../_actions/actions';
import { failureText } from '../_copy/reasons';
import { outcomeText } from '../_enrol/enrol-copy';
import { isUnconfirmed } from '../_enrol/rounds';
import { useMarks, type Markable } from '../_mark/useMarks';
import { LEARNERS_COPY } from './learners-copy';
import type { LearnerRow } from './model';
import { useLearnerMessage, type LearnerMessage } from './useLearnerMessage';

const UNREACHABLE: LearnerMessage = { ok: false, text: failureText({ kind: 'unreachable' }, '') };

async function removed(courseId: string, row: LearnerRow): Promise<LearnerMessage> {
  const reviewAgain = { ok: false, text: LEARNERS_COPY.removeReview };
  if (row.removalReview === undefined) {
    return reviewAgain;
  }
  const result = await removeLearnerAction(courseId, row.userId, row.removalReview);
  if (result.kind === 'review_changed') {
    return reviewAgain;
  }
  if (result.kind === 'done') {
    const text = `${row.name} was removed. What they did is kept.`;
    return { ok: true, text, removed: row.userId };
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
  if (isUnconfirmed(outcome)) {
    return { ok: false, text: `Enrollment not confirmed for ${row.name}: ${outcomeText(outcome)}` };
  }
  return outcome === 'enrolled'
    ? { ok: true, text: `${row.name} is enrolled again, with the progress they had.` }
    : { ok: false, text: `${row.name} was not enrolled: ${outcomeText(outcome)}` };
}

export interface LearnersShown {
  /** The learners the page has now. */
  view: unknown;
  rows?: readonly LearnerRow[];
  /** Where they are listed. */
  list: RefObject<HTMLElement | null>;
}

/** Who each dialog about a learner is open for. */
function useOpened({ view, list }: LearnersShown) {
  const [asking, ask] = useState<LearnerRow | null>(null);
  const [dating, changeDue] = useState<LearnerRow | null>(null);
  const [marking, mark] = useState<Markable | null>(null);
  const [undoing, undo] = useState<Markable | null>(null);
  const rowMayLeave = useFocusKept({
    shown: view,
    asking: [asking, dating, marking, undoing].some((who) => who !== null),
    list: useCallback(() => list.current, [list]),
  });
  /** Also when nothing is known to be saved: a change whose answer was lost can take the row out. */
  const closing =
    (...dialogs: ((nobody: null) => void)[]) =>
    () => {
      rowMayLeave();
      dialogs.forEach((open) => open(null));
    };
  const marks = { marking, undoing, mark, undo, close: closing(mark, undo) };
  return {
    asking,
    ask,
    answered: closing(ask),
    dating,
    changeDue,
    closeDates: closing(changeDue),
    marks,
  };
}

/** Removing a learner (asked first) and enrolling them again, one change at a time. */
export function useLearnerActions(courseId: string, shown: LearnersShown) {
  const router = useRouter();
  const { asking, ask, answered, dating, changeDue, closeDates, ...opened } = useOpened(shown);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useLearnerMessage(shown.rows);
  const sending = useRef(false);
  const marks = useMarks(courseId, setMessage, opened.marks);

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
    changeDue,
    closeDates,
    marks,
    cancel: answered,
    say: (text: string) => setMessage({ ok: true, text }),
    busy,
    message,
    remove: () => (asking ? run(removed, asking) : Promise.resolve()),
    /** The row's one button: asks before removing, enrols a removed person straight away. */
    start: (row: LearnerRow) => {
      if (row.removed) {
        void run(enrolledAgain, row);
      } else if (!sending.current) {
        ask(row);
      }
    },
  };
}

export type LearnerActions = ReturnType<typeof useLearnerActions>;

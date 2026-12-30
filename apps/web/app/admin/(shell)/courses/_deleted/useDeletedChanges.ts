'use client';

import type { RestorableCourse } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { isFocusLost } from '../../../_ui/focus-lost';
import type { Failure } from '../_actions/outcome';
import type { SectionMessage } from '../_course/section-parts';
import { deleteForGoodAction, restoreDeletedAction } from './actions';
import { deletedAgainText, goneText, notDoneText, notRestoredText, restoredText } from './copy';
import type { DeletedView } from './load';

const UNREACHABLE = { kind: 'unreachable' } as const;

export interface DeletedSaid extends SectionMessage {
  /** The course that is back, to open it. */
  restoredId?: string;
  /** The row it was about leaves the list, or is that of a newer deletion now. */
  hasLeft: boolean;
}

/** A row leaves the list, and focus with it: what is said gets it, unless a question has it. */
function useFocusKept(view: DeletedView, asked: RestorableCourse | null, said: DeletedSaid | null) {
  const left = useRef<Pick<RestorableCourse, 'id' | 'deletion'> | null>(null);
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (asked !== null) {
      left.current = null;
      return;
    }
    const course = left.current;
    if (course === null || said === null) {
      return;
    }
    if (
      view.kind === 'rows' &&
      view.rows.some((row) => row.id === course.id && row.deletion === course.deletion)
    ) {
      return;
    }
    left.current = null;
    if (isFocusLost()) {
      message.current?.focus({ preventScroll: true });
    }
  }, [view, asked, said]);
  return { left, message };
}

const notDone = (failure: Failure): DeletedSaid => ({
  ok: false,
  text: notDoneText(failure),
  hasLeft: failure.kind === 'gone',
});

async function restored({ id, deletion, title }: RestorableCourse): Promise<DeletedSaid> {
  const result = await restoreDeletedAction(id, deletion).catch(() => UNREACHABLE);
  if (result.kind === 'deleted_again') {
    return { ok: false, text: notRestoredText(title), hasLeft: true };
  }
  return result.kind === 'restored'
    ? { ok: true, text: restoredText(title, result), restoredId: id, hasLeft: true }
    : notDone(result);
}

async function deletedForGood({ id, deletion, title }: RestorableCourse): Promise<DeletedSaid> {
  const result = await deleteForGoodAction(id, deletion).catch(() => UNREACHABLE);
  if (result.kind === 'deleted_again') {
    return { ok: false, text: deletedAgainText(title), hasLeft: true };
  }
  return result.kind === 'gone_for_good'
    ? { ok: true, text: goneText(title), hasLeft: true }
    : notDone(result);
}

/** Restoring at once, deleting after a question; one at a time, and what is said of it. */
export function useDeletedChanges(view: DeletedView) {
  const [said, setSaid] = useState<DeletedSaid | null>(null);
  const [asked, setAsked] = useState<RestorableCourse | null>(null);
  /** The id of the course that is being changed. */
  const [busy, setBusy] = useState<string | null>(null);
  const sending = useRef(false);
  const { left, message } = useFocusKept(view, asked, said);

  const run = async (
    course: RestorableCourse,
    change: (course: RestorableCourse) => Promise<DeletedSaid>,
  ): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    left.current = null;
    setSaid(null);
    setBusy(course.id);
    const answer = await change(course);
    sending.current = false;
    left.current = answer.hasLeft ? course : null;
    setBusy(null);
    // Another course can have been asked about meanwhile: that question stays.
    setAsked((now) => (now?.id === course.id ? null : now));
    setSaid(answer);
  };

  return {
    /** Where the message stands. */
    message,
    said,
    asked,
    busy,
    restore: (course: RestorableCourse) => void run(course, restored),
    ask: (course: RestorableCourse) => {
      setSaid(null);
      setAsked(course);
    },
    close: () => setAsked(null),
    deleteNow: (course: RestorableCourse) => void run(course, deletedForGood),
  };
}

export type DeletedChanges = ReturnType<typeof useDeletedChanges>;

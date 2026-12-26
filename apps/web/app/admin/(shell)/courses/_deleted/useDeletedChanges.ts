'use client';

import type { RestorableCourse } from '@open-lms/contracts';
import { useEffect, useRef, useState } from 'react';
import { isFocusLost } from '../../../_ui/focus-lost';
import type { SectionMessage } from '../_course/section-parts';
import { deleteForGoodAction, restoreDeletedAction } from './actions';
import { goneText, notDoneText, restoredText } from './copy';
import type { DeletedView } from './load';

const UNREACHABLE = { kind: 'unreachable' } as const;

export interface DeletedSaid extends SectionMessage {
  /** The course that is back, to open it. */
  restoredId?: string;
}

/** A row that was restored or deleted leaves the list, and focus with it: what is said gets it. */
function useFocusKept(view: DeletedView, asked: RestorableCourse | null) {
  const left = useRef(false);
  const message = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (left.current && asked === null && isFocusLost()) {
      left.current = false;
      message.current?.focus({ preventScroll: true });
    }
  }, [view, asked]);
  return { left, message };
}

async function restored({ id, title }: RestorableCourse): Promise<DeletedSaid> {
  const result = await restoreDeletedAction(id).catch(() => UNREACHABLE);
  return result.kind === 'restored'
    ? { ok: true, text: restoredText(title, result.lost), restoredId: id }
    : { ok: false, text: notDoneText(result) };
}

async function deletedForGood({ id, title }: RestorableCourse): Promise<DeletedSaid> {
  const result = await deleteForGoodAction(id).catch(() => UNREACHABLE);
  return result.kind === 'gone_for_good'
    ? { ok: true, text: goneText(title) }
    : { ok: false, text: notDoneText(result) };
}

/** Restoring at once, deleting after a question; one at a time, and what is said of it. */
export function useDeletedChanges(view: DeletedView) {
  const [said, setSaid] = useState<DeletedSaid | null>(null);
  const [asked, setAsked] = useState<RestorableCourse | null>(null);
  /** The id of the course that is being changed. */
  const [busy, setBusy] = useState<string | null>(null);
  const sending = useRef(false);
  const { left, message } = useFocusKept(view, asked);

  const run = async (
    course: RestorableCourse,
    change: (course: RestorableCourse) => Promise<DeletedSaid>,
  ): Promise<void> => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setSaid(null);
    setBusy(course.id);
    const answer = await change(course);
    sending.current = false;
    left.current = answer.ok;
    setBusy(null);
    setAsked(null);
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

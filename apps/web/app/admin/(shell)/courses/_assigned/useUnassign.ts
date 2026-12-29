'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { refreshAfterChange } from '../../../../_update/old-page';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { isFocusLost } from '../../../_ui/focus-lost';
import { unassignCourseAction } from '../_actions/actions';
import type { SectionMessage } from '../_course/section-parts';
import { removedText, removeFailed } from './assign-copy';
import type { AssignedRow } from './model';

const UNREACHABLE = { kind: 'unreachable' } as const;

/** The Remove button goes with its row, and focus with it. Focus then moves to the list. */
function useFocusKept(rows: readonly AssignedRow[], asking: AssignedRow | null) {
  const list = useRef<HTMLDivElement>(null);
  const removed = useRef(false);
  useEffect(() => {
    if (removed.current && asking === null && isFocusLost()) {
      removed.current = false;
      list.current?.focus();
    }
  }, [rows, asking]);
  return { list, removed };
}

/** Taking the course from whoever a rule gives it to: asks first, then says what came of it. */
export function useUnassign(courseId: string, rows: readonly AssignedRow[]) {
  const router = useRouter();
  const [asking, setAsking] = useState<AssignedRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<SectionMessage | null>(null);
  const sending = useRef(false);
  const { list, removed } = useFocusKept(rows, asking);
  const leaveStale = useFreshAfterLeaving();

  const remove = async (): Promise<void> => {
    if (asking === null || sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setMessage(null);
    const { id, due } = asking;
    const result = await unassignCourseAction(courseId, id, due).catch(() => UNREACHABLE);
    const ok = result.kind === 'done';
    sending.current = false;
    removed.current = ok || result.kind === 'gone';
    setMessage({ ok, text: result.kind === 'done' ? removedText(asking) : removeFailed(result) });
    setBusy(false);
    setAsking(null);
    // After no answer it may still be removed later. Reading the page again while the LMS is down
    // would take this message away, and the message says to check.
    if (removed.current || result.kind === 'due_moved') {
      refreshAfterChange(router);
    } else if (result.kind === 'unreachable') {
      leaveStale();
    }
  };

  return {
    asking,
    busy,
    message,
    list,
    ask: setAsking,
    cancel: () => setAsking(null),
    remove,
    say: (text: string) => setMessage({ ok: true, text }),
  };
}

export type Unassign = ReturnType<typeof useUnassign>;

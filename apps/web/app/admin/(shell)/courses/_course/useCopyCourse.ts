'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { newId } from '../../../../_ui/new-id';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { useHasLeft } from '../../../../_ui/useHasLeft';
import { copyCourseAction } from '../_actions/actions';
import type { CopyResult } from '../_actions/copy';
import { COPY_COURSE as C } from '../_copy/copy';
import { failureText } from '../_copy/reasons';
import { defaultPhotoOf } from '../_cover/picture';
import { coursePath } from './model';

export interface Copying {
  busy: boolean;
  /** Why there is no copy. */
  refused: string | null;
  start: () => Promise<void>;
}

function whyNot(result: Exclude<CopyResult, { kind: 'copied' }>): string {
  if (result.kind === 'copy_deleted') {
    return C.deleted;
  }
  return result.kind === 'no_room' ? result.why : failureText(result, C.refused);
}

/** Copies one course, then opens the copy, which is a draft. */
export function useCopyCourse({ id, title }: Pick<Course, 'id' | 'title'>): Copying {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const hasLeft = useHasLeft();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const sending = useRef(false);
  // Kept until a copy answers: a press after a lost answer then makes no second one.
  const key = useRef<string | null>(null);
  // Whatever fails here ends as no answer: the button must not stay busy.
  const askForCopy = async (): Promise<CopyResult> => {
    try {
      key.current ??= newId();
      return await copyCourseAction(id, defaultPhotoOf(title)?.name, key.current);
    } catch {
      return { kind: 'unreachable' };
    }
  };
  const start = async () => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setRefused(null);
    const result = await askForCopy();
    if (result.kind === 'copied' || result.kind === 'copy_deleted') {
      key.current = null;
    }
    if (result.kind === 'copied') {
      // Busy until the copy is there: pressed again, it would make another one.
      if (!hasLeft.current) {
        router.push(`${coursePath(result.id)}?copied=1`);
      }
      return;
    }
    sending.current = false;
    setBusy(false);
    setRefused(whyNot(result));
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  return { busy, refused, start };
}

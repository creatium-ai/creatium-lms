'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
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

type Copied = Pick<Course, 'id' | 'title' | 'updatedAt'>;

/**
 * Kept until a copy answers: a press after a lost answer then makes no second one. Not once the
 * course is another, or may be: the API would answer with the copy made before that change.
 */
function useKey({ updatedAt }: Copied, isChanging: boolean) {
  const key = useRef<string | null>(null);
  useEffect(() => {
    key.current = null;
  }, [updatedAt, isChanging]);
  return key;
}

function useAskForCopy(course: Copied, isChanging: boolean): () => Promise<CopyResult> {
  const { id, title } = course;
  const key = useKey(course, isChanging);
  return async () => {
    try {
      key.current ??= newId();
      const result = await copyCourseAction(id, defaultPhotoOf(title)?.name, key.current);
      if (result.kind === 'copied' || result.kind === 'copy_deleted') {
        key.current = null;
      }
      return result;
    } catch {
      // Whatever fails here ends as no answer: the button must not stay busy.
      return { kind: 'unreachable' };
    }
  };
}

/**
 * Copies one course, then opens the copy, which is a draft. `isChanging` while something else on
 * the page is changing the course: that can be saved without the page being told.
 */
export function useCopyCourse(course: Copied, isChanging: boolean): Copying {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const hasLeft = useHasLeft();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const sending = useRef(false);
  const askForCopy = useAskForCopy(course, isChanging);
  const start = async () => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setRefused(null);
    const result = await askForCopy();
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

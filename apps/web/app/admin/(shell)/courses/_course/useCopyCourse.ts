'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { newId } from '../../../../_ui/new-id';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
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
  /** The course may be another from now on, so the next press asks for a new copy. */
  startAnew: () => void;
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
 * course is another: the API would answer with the copy made before that change.
 */
function useKey({ updatedAt }: Copied) {
  const key = useRef<string | null>(null);
  useEffect(() => {
    key.current = null;
  }, [updatedAt]);
  return key;
}

// Whatever fails here ends as no answer: the button must not stay busy.
async function askForCopy(
  { id, title }: Copied,
  key: RefObject<string | null>,
): Promise<CopyResult> {
  try {
    key.current ??= newId();
    return await copyCourseAction(id, defaultPhotoOf(title)?.name, key.current);
  } catch {
    return { kind: 'unreachable' };
  }
}

/** Copies one course, then opens the copy, which is a draft. */
export function useCopyCourse(course: Copied): Copying {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const sending = useRef(false);
  const key = useKey(course);
  const start = async () => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setRefused(null);
    const result = await askForCopy(course, key);
    if (result.kind === 'copied' || result.kind === 'copy_deleted') {
      key.current = null;
    }
    if (result.kind === 'copied') {
      // Busy until the copy is there: pressed again, it would make another one.
      router.push(`${coursePath(result.id)}?copied=1`);
      return;
    }
    sending.current = false;
    setBusy(false);
    setRefused(whyNot(result));
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  const startAnew = () => {
    key.current = null;
  };
  return { busy, refused, start, startAnew };
}

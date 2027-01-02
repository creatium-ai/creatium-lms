'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { newId } from '../../../../_ui/new-id';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { copyCourseAction, startAgainAction } from '../_actions/actions';
import type { CopyResult } from '../_actions/copy';
import { COPY_COURSE as C } from '../_copy/copy';
import { failureText } from '../_copy/reasons';
import { defaultPhotoOf } from '../_cover/picture';
import { coursePath } from './model';
import { useDeparture } from './useDeparture';

export interface StartAgain {
  endJoining: boolean;
}

export interface Copying {
  busy: boolean;
  /** Why there is no copy. */
  refused: string | null;
  /** `again`: the copy is for new people, and whether the first course ends its joining. */
  start: (again?: StartAgain) => Promise<void>;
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

function useAskForCopy(course: Copied) {
  const { id, title } = course;
  const key = useKey(course);
  const ask = async (again?: StartAgain): Promise<CopyResult> => {
    try {
      key.current ??= newId();
      const shownPhoto = defaultPhotoOf(title)?.name;
      const result = await (again
        ? startAgainAction(id, { shownPhoto, key: key.current }, again.endJoining)
        : copyCourseAction(id, shownPhoto, key.current));
      if (result.kind === 'copied' || result.kind === 'copy_deleted') {
        key.current = null;
      }
      return result;
    } catch {
      // Whatever fails here ends as no answer: the button must not stay busy.
      return { kind: 'unreachable' };
    }
  };
  const startAnew = () => {
    key.current = null;
  };
  return { ask, startAnew };
}

/** What the page of the copy says first. */
function markOf({ stillOffered }: { stillOffered?: true }, again?: StartAgain): string {
  if (stillOffered) {
    return 'offered';
  }
  return again ? 'again' : 'copied';
}

/** Copies one course, then opens the copy, which is a draft. */
export function useCopyCourse(course: Copied): Copying {
  const router = useRouter();
  const leaveStale = useFreshAfterLeaving();
  const watchDeparture = useDeparture();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const sending = useRef(false);
  const { ask, startAnew } = useAskForCopy(course);
  const start = async (again?: StartAgain) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setRefused(null);
    const hasLeft = watchDeparture();
    const result = await ask(again);
    if (result.kind === 'copied') {
      // Busy until the copy is there: pressed again, it would make another one.
      if (!hasLeft()) {
        router.push(`${coursePath(result.id)}?${markOf(result, again)}=1`);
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
  return { busy, refused, start, startAnew };
}

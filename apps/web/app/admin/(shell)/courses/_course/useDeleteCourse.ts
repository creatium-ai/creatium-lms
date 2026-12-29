'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { useFreshAfterLeaving } from '../../../../_ui/useFreshAfterLeaving';
import { deleteCourseAction } from '../_actions/actions';
import type { DeleteResult } from '../_actions/delete';
import { DELETE_COPY as C } from '../_copy/delete';
import { failureText } from '../_copy/reasons';
import { COURSES_PATH, OWN_PATH } from '../_list/list-state';
import { useDeparture } from './useDeparture';

/** The list a course is in: one that opens a single thing of its own has another. */
const listOf = ({ content, moduleCounts }: Course): string =>
  content !== null && moduleCounts === undefined ? OWN_PATH : COURSES_PATH;
const UNREACHABLE: DeleteResult = { kind: 'unreachable' };

export interface Deleting {
  /** Whether the course is published, as far as the page knows. */
  published: boolean;
  busy: boolean;
  /** Why it was not deleted. Null again once the course is published or unpublished. */
  refused: string | null;
  /** `wasPublished`: whether it was when the person was asked. */
  confirm: (wasPublished: boolean) => Promise<void>;
}

/** The course as the page has it, but published once a refusal told so before the page did. */
function useToldPublished(shown: Course) {
  const [isTold, setIsTold] = useState(false);
  if (shown.published && isTold) {
    // The page has caught up. From here on it says so itself, also when that changes again.
    setIsTold(false);
  }
  const course = { ...shown, published: shown.published || isTold };
  return { course, learn: () => setIsTold(true) };
}

/** Opens the list the course was in, unless the person went elsewhere meanwhile. */
function useBackToList(course: Course): () => () => void {
  const router = useRouter();
  const watchDeparture = useDeparture();
  return () => {
    const hasLeft = watchDeparture();
    return () => {
      if (!hasLeft()) {
        router.push(`${listOf(course)}?deleted=1`);
      }
    };
  };
}

/**
 * Deletes one course, then goes back to its list. `onLeaving` is told from the moment the delete is
 * sent: the page may then find no course before it leaves.
 */
export function useDeleteCourse(shown: Course, onLeaving: (leaving: boolean) => void): Deleting {
  const { course, learn } = useToldPublished(shown);
  const watchBeforeReturning = useBackToList(course);
  const leaveStale = useFreshAfterLeaving();
  const { id, published } = course;
  const [busy, setBusy] = useState(false);
  const [refusal, setRefusal] = useState<{ text: string; published: boolean } | null>(null);
  const sending = useRef(false);
  const confirm = async (wasPublished: boolean) => {
    if (sending.current) {
      return;
    }
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    onLeaving(true);
    const goBackToList = watchBeforeReturning();
    const result = await deleteCourseAction(id, wasPublished).catch(() => UNREACHABLE);
    if (result.kind === 'deleted') {
      // Busy until the list is there.
      goBackToList();
      return;
    }
    sending.current = false;
    setBusy(false);
    onLeaving(false);
    if (result.kind === 'published_meanwhile') {
      learn();
      setRefusal({ text: C.published, published: true });
      return;
    }
    const conflict = published ? C.keptPublished : C.keptDraft;
    setRefusal({ text: failureText(result, conflict), published });
    if (result.kind === 'unreachable') {
      leaveStale();
    }
  };
  const refused = refusal?.published === published ? refusal.text : null;
  return { published, busy, refused, confirm };
}

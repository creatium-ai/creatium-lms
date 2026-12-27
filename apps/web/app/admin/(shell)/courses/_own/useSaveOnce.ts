'use client';

import { useRef } from 'react';
import { addCourseAction, changeCourseAction, findUnansweredAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { FoundResult } from '../_actions/modules';
import { withPhoto } from '../_cover/picture';
import type { FormValues } from '../_form/course-form';
import { isRefusal } from '../_new/save-course';

export const NEW_FILE_RULES = { contentFixed: true } as const;

/** A save that may have made the course: its answer never came. */
interface Earlier {
  title: string;
  at: number;
  id: string | null;
}

const LOST = { kind: 'unreachable' } as const;

async function courseOf({ id, title, at }: Earlier) {
  if (id !== null) {
    return id;
  }
  const result = await findUnansweredAction(title, Date.now() - at).catch((): FoundResult => LOST);
  return result.kind === 'found' ? result.id : result;
}

/**
 * Makes the course the file is uploaded to. Sent again after a lost answer, it takes the course the
 * first try made, with what the form holds by now.
 */
export function useSaveOnce(): (values: FormValues) => Promise<SaveResult> {
  const earlier = useRef<Earlier | null>(null);
  return async (values) => {
    const sent = earlier.current;
    const before = sent && (await courseOf(sent));
    if (sent && typeof before === 'string') {
      sent.id = before;
      const input = { values: withPhoto(values, values.title), rules: NEW_FILE_RULES };
      const changed = await changeCourseAction(before, input);
      // Deleted since: nothing is there to take, so the next press makes a new one.
      if (changed.kind === 'gone') {
        earlier.current = null;
      }
      return changed;
    }
    if (before) {
      return before as SaveResult;
    }
    earlier.current = { title: values.title.trim(), at: Date.now(), id: null };
    const result = await addCourseAction(values).catch((): SaveResult => LOST);
    if (isRefusal(result)) {
      earlier.current = null;
    }
    return result;
  };
}

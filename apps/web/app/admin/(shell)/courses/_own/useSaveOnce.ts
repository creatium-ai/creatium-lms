'use client';

import { useRef, useState } from 'react';
import { newId } from '../../../../_ui/new-id';
import { addCourseAction, changeCourseAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { FormValues } from '../_form/course-form';
import { changeOfMet, shownOfMet } from '../_form/course-met';
import type { SeenForm } from '../_form/seen-form';
import type { TheirChanges } from '../_form/their-changes';

const RULES = { contentFixed: true } as const;

/**
 * Makes the course the file is uploaded to. Every try carries the same key, so one whose answer was
 * lost leaves no second course behind. A deleted one ends the try. One that somebody else has
 * changed meanwhile is shown, and from then on it is changed.
 */
export function useSaveOnce() {
  const key = useRef<string | null>(null);
  const met = useRef<SeenForm | null>(null);
  const [theirs, setTheirs] = useState<TheirChanges | null>(null);
  const shown = useRef<FormValues | null>(null);

  const send = (values: FormValues): Promise<SaveResult> => {
    if (met.current) {
      const change = { ...changeOfMet(values, met.current), rules: RULES };
      return changeCourseAction(met.current.course.id, change);
    }
    key.current ??= newId();
    return addCourseAction(values, key.current);
  };

  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await send(values);
    if (result.kind === 'gone') {
      key.current = null;
      met.current = null;
    } else if (result.kind === 'changed_meanwhile' && result.now) {
      const found = shownOfMet(values, result.now);
      met.current = result.now;
      shown.current = found.values;
      setTheirs(found);
    }
    return result;
  };

  /** What the form takes over of a course found changed. */
  const taken = (): Partial<FormValues> => shown.current ?? {};

  return { save, theirs, taken };
}

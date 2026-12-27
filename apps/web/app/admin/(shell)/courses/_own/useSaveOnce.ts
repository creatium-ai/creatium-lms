'use client';

import { useRef, useState } from 'react';
import { newId } from '../../../../_ui/new-id';
import { addCourseAction, changeCourseAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { FormValues } from '../_form/course-form';
import { changeOfMet, shownOfMet } from '../_form/course-met';
import type { SeenForm } from '../_form/seen-form';
import type { TheirChanges } from '../_form/their-changes';
import { MOST_TRIES } from '../_library/tries';

const RULES = { contentFixed: true } as const;

/**
 * Makes the course the file is uploaded to. Every try carries the same key, so one whose answer was
 * lost leaves no second course behind. A deleted one ends the try. One that somebody else has
 * changed meanwhile is shown, and from then on it is changed.
 */
export function useSaveOnce() {
  const key = useRef<string | null>(null);
  const tries = useRef<FormValues[]>([]);
  const met = useRef<SeenForm | null>(null);
  const [theirs, setTheirs] = useState<TheirChanges | null>(null);
  const shown = useRef<FormValues | null>(null);

  const send = (values: FormValues): Promise<SaveResult> => {
    const earlier = tries.current;
    // Kept before it is sent: a try without an answer may have arrived all the same.
    tries.current = [...earlier, values].slice(-MOST_TRIES);
    if (met.current) {
      const change = { ...changeOfMet(values, met.current), rules: RULES };
      return changeCourseAction(met.current.course.id, change);
    }
    key.current ??= newId();
    return addCourseAction(values, key.current, earlier);
  };

  /** Keeps what the answer says of the course, for the next try. */
  const hear = (result: SaveResult, typed: FormValues): void => {
    if (result.kind === 'saved' || result.kind === 'invalid') {
      return;
    }
    // Nothing else is known of what is stored: the next try asks for the course and compares.
    met.current = null;
    setTheirs(null);
    if (result.kind === 'gone') {
      key.current = null;
      tries.current = [];
    } else if (result.kind === 'changed_meanwhile' && result.now) {
      const found = shownOfMet(typed, result.now);
      met.current = result.now;
      shown.current = found.values;
      setTheirs(found);
    }
  };

  const save = async (values: FormValues): Promise<SaveResult> => {
    const result = await send(values).catch((): SaveResult => ({ kind: 'unreachable' }));
    hear(result, values);
    return result;
  };

  /** What the form takes over of a course found changed. */
  const taken = (): Partial<FormValues> => shown.current ?? {};

  return { save, theirs, taken };
}

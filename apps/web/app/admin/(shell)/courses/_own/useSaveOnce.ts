'use client';

import { useRef } from 'react';
import { newId } from '../../../../_ui/new-id';
import { addCourseAction } from '../_actions/actions';
import type { SaveResult } from '../_actions/change';
import type { FormValues } from '../_form/course-form';

/**
 * Makes the course the file is uploaded to. Every try carries the same key, so one whose answer was
 * lost leaves no second course behind. A deleted one ends the try.
 */
export function useSaveOnce(): (values: FormValues) => Promise<SaveResult> {
  const key = useRef<string | null>(null);
  return async (values) => {
    key.current ??= newId();
    const result = await addCourseAction(values, key.current);
    if (result.kind === 'gone') {
      key.current = null;
    }
    return result;
  };
}

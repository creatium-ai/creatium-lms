'use client';

import { Notice } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { isUntouched } from '../_modules/draft';
import { ModulesEditor } from '../_modules/ModulesEditor';
import { FirstLesson } from './FirstLesson';
import { SaveAlert } from './NotSaved';
import type { NewCourseState } from './useNewCourse';
import type { useSaveCourse } from './useSaveCourse';

export interface ContentStepProps {
  course: Pick<NewCourseState, 'edit' | 'apply' | 'needsRequired'>;
  saved: ReturnType<typeof useSaveCourse>;
}

/** The second step: the modules of the course and what is in them. It can be left for later. */
export function ContentStep({ course, saved }: ContentStepProps): JSX.Element {
  const { failed, saving, packages } = saved;
  const { draft, base } = course.edit;
  return (
    <>
      <SaveAlert failed={failed} />
      {course.needsRequired && (
        <Notice tone="warning">Mark at least one lesson as required.</Notice>
      )}
      <ModulesEditor
        draft={draft}
        stored={base}
        apply={course.apply}
        packages={packages}
        busy={saving !== null}
        first={
          isUntouched(draft) ? (add, busy) => <FirstLesson busy={busy} onAdd={add} /> : undefined
        }
      />
    </>
  );
}

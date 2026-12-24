'use client';

import type { JSX } from 'react';
import { ModulesEditor } from '../_modules/ModulesEditor';
import { SaveAlert } from './NotSaved';
import type { NewCourseState } from './useNewCourse';
import type { useSaveCourse } from './useSaveCourse';

export interface ContentStepProps {
  course: Pick<NewCourseState, 'edit' | 'apply'>;
  saved: ReturnType<typeof useSaveCourse>;
}

/** The second step: the modules of the course and what is in them. It can be left for later. */
export function ContentStep({ course, saved }: ContentStepProps): JSX.Element {
  const { failed, saving, packages } = saved;
  return (
    <>
      <SaveAlert failed={failed} />
      <ModulesEditor
        draft={course.edit.draft}
        apply={course.apply}
        packages={packages}
        busy={saving !== null}
      />
    </>
  );
}

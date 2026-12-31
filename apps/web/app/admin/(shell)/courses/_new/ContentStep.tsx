'use client';

import { Notice } from '@open-lms/maker-ui';
import { useEffect, useRef, type JSX } from 'react';
import { Alert } from '../_modules/content-styles';
import { isUntouched } from '../_modules/draft';
import { ModulesEditor } from '../_modules/ModulesEditor';
import { FirstLesson } from './FirstLesson';
import { SaveAlert } from './NotSaved';
import type { NewCourseState } from './useNewCourse';
import type { useSaveCourse } from './useSaveCourse';

/** The next step says nothing else when it stays closed, so the button that was pressed leads here. */
function RequiredAlert({ blocked }: Pick<NewCourseState, 'blocked'>): JSX.Element {
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (blocked) {
      alert.current?.focus();
    }
  }, [blocked]);
  return (
    <Alert role="alert" ref={alert} tabIndex={-1}>
      <Notice tone="warning">Mark at least one lesson as required.</Notice>
    </Alert>
  );
}

export interface ContentStepProps {
  course: Pick<NewCourseState, 'edit' | 'apply' | 'needsRequired' | 'blocked'>;
  saved: ReturnType<typeof useSaveCourse>;
}

/** The second step: the modules of the course and what is in them. It can be left for later. */
export function ContentStep({ course, saved }: ContentStepProps): JSX.Element {
  const { failed, saving, packages } = saved;
  const { draft, base } = course.edit;
  return (
    <>
      <SaveAlert failed={failed} />
      {course.needsRequired && <RequiredAlert blocked={course.blocked} />}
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

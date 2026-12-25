'use client';

import { RemoteSearchSelect } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { CoursePick } from '../_actions/find-courses';
import { ASSIGN_COPY as C } from './assign-copy';
import { useCoursePages } from './useCoursePages';

export interface CoursePickerProps {
  picked: { id: string; title: string } | null;
  disabled: boolean;
  onPick: (course: CoursePick) => void;
}

/** Find one course by part of its name. */
export function CoursePicker({ picked, disabled, onPick }: CoursePickerProps): JSX.Element {
  const search = useCoursePages();
  return (
    <RemoteSearchSelect
      label={C.courseField}
      hint={C.hint}
      placeholder={C.chooseCourse}
      searchLabel={C.searchCourses}
      value={picked?.id ?? null}
      valueLabel={picked?.title}
      disabled={disabled}
      loadPage={search.loadPage}
      errorText={() => C.coursesFailed}
      onChange={(id) => {
        const course = search.found(id);
        if (course) {
          onPick(course);
        }
      }}
    />
  );
}

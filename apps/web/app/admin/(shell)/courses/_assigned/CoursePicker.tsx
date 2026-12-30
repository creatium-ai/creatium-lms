'use client';

import { RemoteSearchSelect } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import type { CoursePick } from '../_actions/find-courses';
import { ASSIGN_COPY as C } from './assign-copy';
import { useCoursePages } from './useCoursePages';

export interface CoursePickerProps {
  picked: { id: string; title: string } | null;
  disabled: boolean;
  label?: string;
  distinguishTitles?: boolean;
  /** The id of a course that makes no sense here. */
  not?: string;
  onPick: (course: CoursePick) => void;
}

/** Find one course by part of its name. */
export function CoursePicker(props: CoursePickerProps): JSX.Element {
  const { picked, disabled, label = C.courseField, not, onPick } = props;
  const search = useCoursePages(not, props.distinguishTitles);
  return (
    <RemoteSearchSelect
      label={label}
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

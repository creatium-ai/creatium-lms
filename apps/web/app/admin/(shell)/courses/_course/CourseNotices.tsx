'use client';

import { Breadcrumbs, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { ActionLink, ShellLink } from '../../../_ui/parts';
import { notDownloaded } from '../_copy/course-file';
import { STATE_COPY } from '../_copy/courses';
import { HIDDEN_COPY, hiddenText } from '../_copy/hidden';
import { COURSES_PATH } from '../_list/list-state';
import { canPublish, publishPath, type CourseState, type LearnerCounts } from './model';
import * as S from './styles';

/** The browser asked for a file and got this page. */
export function RefusedFile({ code }: { code: string | null }): JSX.Element | null {
  return code === null ? null : (
    <div role="alert">
      <Notice tone="warning">{notDownloaded(code)}</Notice>
    </div>
  );
}

export const Trail = ({ current }: { current: string }): JSX.Element => (
  <Breadcrumbs
    items={[{ label: 'Courses', href: COURSES_PATH }, { label: current }]}
    linkComponent={ShellLink}
  />
);

export interface CourseNoticesProps {
  course: Course;
  state: CourseState;
  /** How many learners it has. Null or left out when that is not known. */
  counts?: LearnerCounts | null;
  /** What was just done. */
  children?: ReactNode;
}

/** Who does not see the course, and what is in the way of publishing it. Usually nothing. */
function Standing({ course, state, counts }: CourseNoticesProps): JSX.Element | null {
  const hidden = hiddenText({ state, counts });
  const missing = state === 'needs_length' || state === 'no_content';
  if (hidden === null && !missing) {
    return null;
  }
  const publish = canPublish(state) ? (
    <ActionLink href={publishPath(course.id)}>{HIDDEN_COPY.publish}</ActionLink>
  ) : undefined;
  return (
    <Notice tone="info" action={publish}>
      {hidden === null ? null : <b>{hidden}. </b>}
      {missing ? STATE_COPY[state].meaning : HIDDEN_COPY.next}
    </Notice>
  );
}

/** What is in the way, and what was just done. */
export function CourseNotices(props: CourseNoticesProps): JSX.Element {
  return (
    <S.TopMessages>
      <Standing {...props} />
      {props.children}
    </S.TopMessages>
  );
}

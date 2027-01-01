'use client';

import { Breadcrumbs, Notice } from '@open-lms/maker-ui';
import type { JSX, ReactNode } from 'react';
import type { Course } from '../../../../_api/course-shape';
import { ActionLink, ShellLink } from '../../../_ui/parts';
import { COPY_COURSE, START_AGAIN } from '../_copy/copy';
import { notDownloaded } from '../_copy/course-file';
import { MARK_COPY, STATE_COPY } from '../_copy/courses';
import { HIDDEN_COPY, hiddenText } from '../_copy/hidden';
import { COURSES_PATH } from '../_list/list-state';
import { AI_KINDS } from '../_mayread/copy';
import { canPublish, publishPath, type CourseState, type LearnerCounts } from './model';
import * as S from './styles';

/** Why the page was opened: after saving, or to enrol people straight away. */
export type Mark = 'added' | 'changed' | 'copied' | 'again' | 'offered' | 'enrol' | null;

const isAi = ({ content }: Course): boolean => AI_KINDS.some((kind) => kind === content?.kind);

const COPIES: readonly Mark[] = ['copied', 'again', 'offered'];
const DONE = { ...MARK_COPY, again: START_AGAIN.again, offered: START_AGAIN.offered };

/** A press after a lost answer opens the copy as it is by now, which can be published. */
const doneText = (mark: keyof typeof DONE, published: boolean): string =>
  published && (mark === 'copied' || mark === 'again') ? DONE.copiedLive : DONE[mark];

/** What was just done. A copied coach starts without what the first one may read of a learner. */
export function MarkNotice({ mark, course }: { mark: Mark; course: Course }): JSX.Element | null {
  if (mark === 'added' && course.published) {
    return <Notice tone="info">{MARK_COPY.addedLive}</Notice>;
  }
  if (mark === null || mark === 'enrol') {
    return null;
  }
  return (
    <Notice tone={mark === 'offered' ? 'warning' : 'info'}>
      {doneText(mark, course.published)}
      {COPIES.includes(mark) && isAi(course) ? ` ${COPY_COURSE.readsNothing}` : null}
    </Notice>
  );
}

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

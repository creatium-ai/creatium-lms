'use client';

import { Button, Notice } from '@open-lms/maker-ui';
import Link from 'next/link';
import { COURSES_PATH } from '../_list/list-state';
import type { JSX, ReactNode, RefObject } from 'react';
import * as F from './frame-styles';
import { NEW_COPY as C } from './new-copy';
import type { KeptCourseState } from './useKeptCourse';
import type { NewCourseState } from './useNewCourse';

interface RestoredNoticeProps {
  course: Pick<KeptCourseState, 'restored' | 'sent' | 'courseId' | 'startAgain'> &
    Pick<NewCourseState, 'isPictureLost'>;
  /** The step's heading: focus goes there when the button it was on is gone. */
  heading: RefObject<HTMLElement | null>;
  /** While the course is being saved, what was sent stays as it is. */
  saving: boolean;
  isLive: boolean;
}

/** Says that what this tab kept was put back, and offers an empty form instead. */
function RestoredNotice(props: RestoredNoticeProps): JSX.Element | null {
  const { course, heading, saving, isLive } = props;
  // While it is being saved, or right after that failed, the step itself says how it stands.
  const uncertain = course.sent !== null && course.courseId === null && !saving;
  const isThere = course.courseId !== null;
  const saved = isLive ? C.restored : C.halfSaved;
  if (!course.restored && !uncertain) {
    return null;
  }
  const startAgain = () => {
    course.startAgain();
    heading.current?.focus();
  };
  const again = (
    <Button size="sm" variant="secondary" disabled={saving} onClick={startAgain}>
      {C.startAgain}
    </Button>
  );
  return (
    <Notice role="status" action={again}>
      {uncertain || isThere ? (
        <>
          {uncertain ? C.possiblySaved : saved} <Link href={COURSES_PATH}>{C.viewCourses}</Link>
        </>
      ) : (
        C.restored
      )}
      {course.isPictureLost ? ` ${C.pictureLost}` : null}
    </Notice>
  );
}

/** The body of a step, under that notice when a kept course was put back. */
export function NoticedBody(props: RestoredNoticeProps & { children: ReactNode }): JSX.Element {
  const { children, ...notice } = props;
  return (
    <F.Body>
      <RestoredNotice {...notice} />
      {children}
    </F.Body>
  );
}

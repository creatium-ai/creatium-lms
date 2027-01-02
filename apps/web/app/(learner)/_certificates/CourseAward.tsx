'use client';

import { useContext, type JSX } from 'react';
import type { Course } from '../_learning/model';
import { EarnedBadges } from './EarnedBadges';
import { EarnedCertificate } from './EarnedCertificate';
import { Earns } from './earns';

/**
 * On the page of a course: once it is finished, and while its certificate is renewed. An author who
 * looks at a course earns nothing there, so nothing of their own is shown or begun.
 */
export function CourseAward({ course }: { course: Course }): JSX.Element | null {
  const { id, finishedOn, renewing, access } = course;
  const earns = useContext(Earns);
  return earns && (finishedOn !== null || renewing) ? (
    <>
      <EarnedCertificate courseId={id} renewing={renewing} opens={!access?.ended} />
      <EarnedBadges courseId={id} />
    </>
  ) : null;
}

import type { JSX } from 'react';
import type { Course } from '../_learning/model';
import { EarnedCertificate } from './EarnedCertificate';

/** On the page of a course: once it is finished, and while its certificate is renewed. */
export function CourseAward({ course }: { course: Course }): JSX.Element | null {
  const { id, finishedOn, renewing, access } = course;
  return finishedOn !== null || renewing ? (
    <EarnedCertificate courseId={id} renewing={renewing} opens={!access?.ended} />
  ) : null;
}

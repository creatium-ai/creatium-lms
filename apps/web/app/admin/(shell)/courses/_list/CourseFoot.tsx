import { Lozenge } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { STATE_COPY } from '../_copy/courses';
import type { CourseCard, LearnerCounts } from '../_course/model';
import { courseFoot } from './course-foot';
import * as S from './card-styles';

export interface CourseFootProps {
  course: CourseCard;
  counts: LearnerCounts | undefined;
}

/** What the course is on the left; how far people are, or that it is a draft, on the right. */
export function CourseFoot({ course, counts }: CourseFootProps): JSX.Element {
  const { facts, done, isDraft } = courseFoot(course, counts);
  const { label, tone } = STATE_COPY[course.state];
  return (
    <S.Foot>
      <span>{facts}</span> {isDraft ? <Lozenge tone={tone}>{label}</Lozenge> : null}
      {done === null ? null : <S.Done>{done}</S.Done>}
    </S.Foot>
  );
}

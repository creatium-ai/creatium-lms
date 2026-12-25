import type { JSX } from 'react';
import { LocalDate } from '../../_courses/LocalDate';
import type { PathStep } from '../../_courses/path-groups';
import { CourseStatus } from './course-status';
import { CourseCard } from './CourseCard';
import type { StepProps } from './list-parts';

function StepStatus({ step: { row, completedAt } }: { step: PathStep }): JSX.Element | null {
  if (row !== null) {
    return <CourseStatus row={row} />;
  }
  return completedAt === null ? null : (
    <span>
      Completed <LocalDate iso={completedAt} />
    </span>
  );
}

/** A course in a learning path. */
export const PathCourse = ({ step, ...activity }: StepProps): JSX.Element => (
  <CourseCard {...step} {...activity}>
    <StepStatus step={step} />
  </CourseCard>
);

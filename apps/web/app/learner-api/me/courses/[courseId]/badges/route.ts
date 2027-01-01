import { readCourseBadges } from '../../../../../_badges/my-badges';
import { learnerRoute } from '../../../../learner-route';

/** The badges that finishing this course gave the person. None for most courses. */
export const GET = learnerRoute<unknown, { courseId: string }>(({ params }) =>
  readCourseBadges(params.courseId),
);

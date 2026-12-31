import type { MyCourseList } from '../../_api/my-course';
import type { CourseOffer } from './offers';

/** True when the whole page is the small "No courses yet" card. */
export const hasNoCourses = (first: MyCourseList, offers: readonly CourseOffer[] = []): boolean =>
  first.items.length + offers.length === 0;

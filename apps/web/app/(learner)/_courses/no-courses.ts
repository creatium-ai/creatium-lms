import type { MyCourseList } from '../../_api/my-course';
import { NO_OFFERS, type OfferList } from './offers';

/** True when the whole page is the small "No courses yet" card. */
export const hasNoCourses = (first: MyCourseList, offers: OfferList = NO_OFFERS): boolean =>
  first.items.length + offers.items.length === 0;

/** On a home without a course, when there are some to join. */
export const CAN_JOIN = 'There are courses you can join.';
export const SEE_COURSES = 'See courses';

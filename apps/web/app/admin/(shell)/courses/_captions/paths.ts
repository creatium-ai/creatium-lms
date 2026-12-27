import { coursePath } from '../_course/model';

/** The page with the captions of a course's uploaded video. */
export const captionsPath = (courseId: string): string => `${coursePath(courseId)}/captions`;

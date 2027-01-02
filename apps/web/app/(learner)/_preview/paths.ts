import { coursePath } from '../_ui/routes';

/** A course as its learners see it, for its author. */
export const previewPath = (courseId: string): string => `${coursePath(courseId)}/preview`;

export const previewItemPath = (courseId: string, itemId: string): string =>
  `${previewPath(courseId)}/items/${itemId}`;

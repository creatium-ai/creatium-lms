import type { VideoUpload } from '@open-lms/contracts';

/** Where an uploaded video goes: a course that plays only it, a module as a new lesson, or a lesson. */
export type VideoPlace = Pick<VideoUpload, 'courseId' | 'moduleId' | 'itemId'>;

/** Whether an upload is for the course as a whole, and not for one of its modules or lessons. */
export const isWhole = ({ moduleId, itemId }: Omit<VideoPlace, 'courseId'>): boolean =>
  moduleId === undefined && itemId === undefined;

export const isSamePlace = (one: VideoPlace, other: VideoPlace): boolean =>
  one.courseId === other.courseId && one.moduleId === other.moduleId && one.itemId === other.itemId;

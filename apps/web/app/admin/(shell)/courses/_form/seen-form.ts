import type { VideoFile } from '@open-lms/contracts';
import type { Course } from '../../../../_api/course-shape';
import { rulesOf, valuesOf, type FormRules, type FormValues } from './course-form';
import type { SavedCourse } from './useSavedCover';

/** Of the saves that got no answer, the newest are enough to look for. */
export const MOST_UNANSWERED = 9;

/** The uploaded video a course plays. Nobody types it, so it is no value of the form. */
export type SeenFile = Pick<VideoFile, 'videoId' | 'fileName'>;

/** A course as its form shows it: what a change to it is made from. */
export interface SeenForm {
  course: SavedCourse;
  rules: FormRules;
  initial: FormValues;
  file: SeenFile | null;
  published?: true;
}

/** The file in a form with these values: an address or a link takes its place. */
export const fileIn = <File>({ kind, url }: FormValues, file: File | null): File | null =>
  kind === 'video' && url.trim() === '' ? file : null;

const fileOf = ({ content }: Course): SeenFile | null =>
  content?.kind === 'video' && content.file
    ? { videoId: content.file.videoId, fileName: content.file.fileName }
    : null;

export const seenFormOf = (course: Course): SeenForm => ({
  course: {
    id: course.id,
    updatedAt: course.updatedAt,
    title: course.title,
    thumbnailUrl: course.thumbnailUrl,
    coverPhoto: course.coverPhoto,
    coverVersion: course.coverVersion,
  },
  rules: rulesOf(course),
  initial: valuesOf(course),
  file: fileOf(course),
  ...(course.published ? { published: true } : {}),
});

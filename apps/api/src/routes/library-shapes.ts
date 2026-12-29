import { LibraryContent, type LibraryItem, type LibraryListQuery } from '@open-lms/contracts';
import { type LibraryItemRecord, type UploadedVideo } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { iso, isoOrNull, toContent } from './course-shapes.js';

const toLibraryItem = (item: LibraryItemRecord): LibraryItem => ({
  id: item.id,
  title: item.title,
  description: item.description,
  content: LibraryContent.parse(toContent(item, undefined, item.file ?? undefined)),
  thumbnailUrl: item.thumbnailUrl,
  usedInCourses: item.usedInCourses,
  archivedAt: isoOrNull(item.archivedAt),
  createdAt: iso(item.createdAt),
  updatedAt: iso(item.updatedAt),
});

/** The library keeps no row for it: its id is that of its course. */
const toUploadedItem = ({ course, video, usedInCourses }: UploadedVideo): LibraryItem => ({
  id: course.id,
  courseId: course.id,
  title: course.title,
  description: course.description,
  content: LibraryContent.parse(toContent(course, video)),
  thumbnailUrl: course.thumbnailUrl,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
  usedInCourses,
  archivedAt: null,
  createdAt: iso(course.createdAt),
  updatedAt: iso(course.updatedAt),
});

/** An item of the library, or a course that is one uploaded video. */
export const toEntry = (entry: LibraryItemRecord | UploadedVideo): LibraryItem =>
  'video' in entry ? toUploadedItem(entry) : toLibraryItem(entry);

export function found(item: LibraryItemRecord | undefined): LibraryItem {
  if (!item) {
    throw new ApiError('not_found', 'There is no such library item');
  }
  return toLibraryItem(item);
}

/** An uploaded video cannot be put away. */
export const holdsUploads = ({ kind, archived }: LibraryListQuery): boolean =>
  !archived && (kind === undefined || kind === 'video');

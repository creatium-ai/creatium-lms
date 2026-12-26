import { LibraryContent, type LibraryItem } from '@open-lms/contracts';
import {
  type Database,
  type LessonFileRow,
  lessonFilesById,
  type LibraryItemRecord,
  type UploadedVideo,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { iso, isoOrNull, toContent } from './course-shapes.js';

const toLibraryItem = (item: LibraryItemRecord, file?: LessonFileRow): LibraryItem => ({
  id: item.id,
  title: item.title,
  description: item.description,
  content: LibraryContent.parse(toContent(item, undefined, file)),
  thumbnailUrl: item.thumbnailUrl,
  usedInCourses: item.usedInCourses,
  archivedAt: isoOrNull(item.archivedAt),
  createdAt: iso(item.createdAt),
  updatedAt: iso(item.updatedAt),
});

/** The library keeps no row for it: its id is that of its course. */
const toUploadedItem = ({ course, video }: UploadedVideo): LibraryItem => ({
  id: course.id,
  courseId: course.id,
  title: course.title,
  description: course.description,
  content: LibraryContent.parse(toContent(course, video)),
  thumbnailUrl: course.thumbnailUrl,
  coverPhoto: course.coverPhoto,
  coverVersion: course.coverVersion,
  usedInCourses: 0,
  archivedAt: null,
  createdAt: iso(course.createdAt),
  updatedAt: iso(course.updatedAt),
});

/** Items of the library, and courses that are one uploaded video, looking their files up at once. */
export async function toLibraryItems(
  db: Database,
  organisationId: string,
  entries: readonly (LibraryItemRecord | UploadedVideo)[],
): Promise<LibraryItem[]> {
  const fileIds = entries.flatMap((entry) => ('video' in entry ? [] : (entry.fileId ?? [])));
  const files = await lessonFilesById(db, organisationId, fileIds);
  return entries.map((entry) =>
    'video' in entry ? toUploadedItem(entry) : toLibraryItem(entry, files.get(entry.fileId ?? '')),
  );
}

export async function found(
  db: Database,
  item: LibraryItemRecord | undefined,
): Promise<LibraryItem> {
  if (!item) {
    throw new ApiError('not_found', 'There is no such library item');
  }
  const [shown] = await toLibraryItems(db, item.organisationId, [item]);
  return shown;
}

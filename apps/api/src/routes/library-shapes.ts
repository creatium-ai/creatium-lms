import { LibraryContent, type LibraryContentInput, type LibraryItem } from '@open-lms/contracts';
import {
  type LibraryContentValues,
  type LibraryItemRecord,
  type UploadedVideo,
} from '@open-lms/db';
import { ApiError } from '../errors.js';
import { iso, isoOrNull, toContent, toContentValues } from './course-shapes.js';
import { linkShown } from './link-shown.js';
import { toPageValues } from './page-values.js';

export function libraryValues(content: LibraryContentInput): LibraryContentValues {
  if (content.kind === 'page') {
    return toPageValues(content);
  }
  const { kind, url: contentUrl } = content;
  if (kind === 'coach' || kind === 'roleplay') {
    return { kind, contentUrl, completionRule: 'on_result', launchTargetId: content.targetId };
  }
  // A tool without an address takes that of the tool.
  return {
    ...toContentValues(content),
    ...linkShown(content),
    kind,
    contentUrl: contentUrl ?? '',
  };
}

export const toLibraryItem = (item: LibraryItemRecord): LibraryItem => ({
  id: item.id,
  title: item.title,
  description: item.description,
  content: LibraryContent.parse(toContent(item)),
  thumbnailUrl: item.thumbnailUrl,
  usedInCourses: item.usedInCourses,
  archivedAt: isoOrNull(item.archivedAt),
  createdAt: iso(item.createdAt),
  updatedAt: iso(item.updatedAt),
});

/** The library keeps no row for it: its id is that of its course. */
export const toUploadedItem = ({ course, video }: UploadedVideo): LibraryItem => ({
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

export function found(item: LibraryItemRecord | undefined): LibraryItem {
  if (!item) {
    throw new ApiError('not_found', 'There is no such library item');
  }
  return toLibraryItem(item);
}

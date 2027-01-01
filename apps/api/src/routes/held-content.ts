import { type CourseContent } from '@open-lms/contracts';
import { type CourseKindName, type LessonFileRow } from '@open-lms/db';
import { toLessonFile } from '../lesson-files/shape.js';
import { toCollection } from './collection-values.js';

interface HeldColumns {
  kind: CourseKindName | null;
  pageId?: string | null;
  collection?: string | null;
}

/** What the LMS holds itself: a page written here, an uploaded file, or a form to fill in. */
const HELD = ['page', 'file', 'collection'] as const;
export const isHeld = (kind: CourseKindName | null): kind is (typeof HELD)[number] =>
  (HELD as readonly (string | null)[]).includes(kind);

export function heldContent(
  { kind, pageId, collection }: HeldColumns,
  file?: LessonFileRow,
): CourseContent | null {
  if (kind === 'page') {
    return pageId ? { kind, pageId } : null;
  }
  if (kind === 'collection') {
    return toCollection(collection);
  }
  return file ? { kind: 'file', file: toLessonFile(file) } : null;
}

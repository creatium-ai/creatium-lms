import { z } from 'zod';
import { CourseKind } from './content.js';
import { MAX_SEARCH_LENGTH, NO_CONTROL, oneLine } from './course.js';
import { MAX_CURSOR_LENGTH, pageOf } from './paging.js';

export const MIN_LESSON_SEARCH_LENGTH = 2;
export const LESSONS_FOUND_AT_ONCE = 10;

export const LessonSearchQuery = z.object({
  /** A lesson is found when it has every one of these words, or longer ones that start so. */
  q: z
    .string()
    .trim()
    .min(MIN_LESSON_SEARCH_LENGTH)
    .max(MAX_SEARCH_LENGTH)
    .refine(oneLine, NO_CONTROL),
  cursor: z.string().min(1).max(MAX_CURSOR_LENGTH).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(LESSONS_FOUND_AT_ONCE),
});
export type LessonSearchQuery = z.infer<typeof LessonSearchQuery>;

/** Plain text around a match. A page marks the words itself, so no HTML is ever sent. */
export const FoundPiece = z.object({
  text: z.string(),
  /** Where the words that were looked for are in `text`: from this character, up to that one. */
  marks: z.array(z.tuple([z.int().min(0), z.int().min(1)])),
});
export type FoundPiece = z.infer<typeof FoundPiece>;

export const FoundLesson = z.object({
  courseId: z.guid(),
  courseTitle: z.string(),
  /** Null for a course that was never divided: it is one lesson, at the address of the course. */
  itemId: z.guid().nullable(),
  kind: CourseKind,
  title: z.string(),
  /** Null when the words are in the title alone. */
  piece: FoundPiece.nullable(),
});
export type FoundLesson = z.infer<typeof FoundLesson>;

/** Best first: words in the title, then in the description, then in what is written in a page. */
export const FoundLessons = pageOf(FoundLesson);
export type FoundLessons = z.infer<typeof FoundLessons>;

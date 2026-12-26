import { contentColumns, type CourseContentValues, type CourseRow } from './content-values.js';

const TEXTS = ['title', 'description', 'objectives'] as const;
type TextField = (typeof TEXTS)[number];
export type ComparedField = TextField | 'content';

/** What an author saw in a course before changing it. A field left out is not compared. */
export type CourseSeen = Partial<Pick<CourseRow, TextField>> & {
  /** Null: it opened nothing yet. */
  content?: CourseContentValues | null;
};

type Text = CourseRow[TextField];

/** A text as a save would store it, so spaces, or an empty text for none, are no difference. */
const plain = (value: Text): string =>
  JSON.stringify(
    Array.isArray(value)
      ? value.map((line) => line.trim()).filter((line) => line !== '')
      : value?.trim() || null,
  );

const isSame = (one: Text, other: Text): boolean => plain(one) === plain(other);

/** Whether it opens just that: an address belongs to its type, its length and how it is done. */
function opens(stored: CourseRow, content: CourseContentValues | null): boolean {
  if (content === null) {
    return stored.kind === null;
  }
  const isFile = content.contentUrl === undefined;
  const columns = Object.entries(contentColumns(content));
  return (
    (!isFile || stored.videoId !== null) &&
    columns.every(([column, value]) => stored[column as keyof CourseRow] === value)
  );
}

const isIn = (stored: CourseRow, field: ComparedField, seen: CourseSeen): boolean =>
  field === 'content'
    ? opens(stored, seen.content ?? null)
    : isSame(stored[field], seen[field] ?? null);

/**
 * The fields to change that someone else changed since they were seen. One that has the new value
 * already is not among them: the same save may have been made before, and its answer lost.
 */
export const changedMeanwhile = (
  stored: CourseRow,
  changes: CourseSeen,
  was: CourseSeen,
): ComparedField[] =>
  ([...TEXTS, 'content'] as const).filter((field) => {
    const isCompared = changes[field] !== undefined && was[field] !== undefined;
    return isCompared && !isIn(stored, field, was) && !isIn(stored, field, changes);
  });

import { type CourseRow } from './content-values.js';

const TEXTS = ['title', 'description', 'objectives', 'category'] as const;
type TextField = (typeof TEXTS)[number];
export type ComparedField = TextField;

/** What an author saw in a course before changing it. A field left out is not compared. */
export type CourseSeen = Partial<Pick<CourseRow, TextField>>;

type Text = CourseRow[TextField];

/** A text as a save would store it, so spaces, or an empty text for none, are no difference. */
const plain = (value: Text): string =>
  JSON.stringify(
    Array.isArray(value)
      ? value.map((line) => line.trim()).filter((line) => line !== '')
      : value?.trim() || null,
  );

const isSame = (one: Text, other: Text): boolean => plain(one) === plain(other);

/**
 * The fields to change that someone else changed since they were seen. One that has the new value
 * already is not among them: the same save may have been made before, and its answer lost.
 */
export const changedMeanwhile = (
  stored: CourseRow,
  changes: CourseSeen,
  was: CourseSeen,
): ComparedField[] =>
  TEXTS.filter((field) => {
    const [next, before] = [changes[field], was[field]];
    const isCompared = next !== undefined && before !== undefined;
    return isCompared && !isSame(stored[field], before) && !isSame(stored[field], next);
  });

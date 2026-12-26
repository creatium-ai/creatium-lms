import { contentColumns, type CourseContentValues, type CourseRow } from './content-values.js';

const TEXTS = ['title', 'description', 'objectives'] as const;
type TextField = (typeof TEXTS)[number];
export type ComparedField = TextField | 'content';

export interface CourseChanges {
  title?: string;
  description?: string | null;
  /** Replaces them all. */
  objectives?: string[];
  category?: string | null;
  content?: CourseContentValues;
  /** Null takes the picture away. Setting this or the photo replaces any other picture. */
  thumbnailUrl?: string | null;
  coverPhoto?: string | null;
  inOrder?: boolean;
}

/** What an author saw in a course before changing it. A field left out is not compared. */
export type CourseSeen = Partial<Pick<CourseRow, TextField>> & {
  /** Null: it opened nothing yet. */
  content?: ContentSeen | null;
};

/** `videoId`: which uploaded file it was. Left out, any file counts as that one. */
type ContentSeen = CourseContentValues & { videoId?: string };

type Text = CourseRow[TextField];

/** Lines as a form reads them back: one space for each run of any kind, and no empty ones. */
const plainLines = (lines: readonly string[]): string[] =>
  lines
    .join('\n')
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '');

/** A text without what a form does not keep, so spaces, or an empty text for none, are no difference. */
const plain = (value: Text): string =>
  JSON.stringify(
    Array.isArray(value) ? plainLines(value) : value?.replace(/\r\n?/g, '\n').trim() || null,
  );

const isSame = (one: Text, other: Text): boolean => plain(one) === plain(other);

const isFile = ({ contentUrl }: ContentSeen): boolean => contentUrl === undefined;
const hasFile = ({ videoId }: CourseRow, seen: string | undefined): boolean =>
  seen === undefined ? videoId !== null : videoId === seen;

/** An address the way it is written out for a save. A row can be older than that rule. */
const written = (value: unknown): unknown =>
  typeof value === 'string' && URL.canParse(value) ? new URL(value).href : value;

/** Whether it opens just that: an address belongs to its type, its length and how it is done. */
function opens(stored: CourseRow, content: ContentSeen | null): boolean {
  if (content === null) {
    return stored.kind === null;
  }
  const columns = Object.entries(contentColumns(content));
  return (
    (!isFile(content) || hasFile(stored, content.videoId)) &&
    columns.every(
      ([column, value]) => written(stored[column as keyof CourseRow]) === written(value),
    )
  );
}

/** A change that keeps the uploaded file means the one its author saw. */
const withFileOf = ({ content, ...texts }: CourseSeen, was: CourseSeen): CourseSeen => ({
  ...texts,
  content: content && isFile(content) ? { ...content, videoId: was.content?.videoId } : content,
});

const isIn = (stored: CourseRow, field: ComparedField, seen: CourseSeen): boolean =>
  field === 'content'
    ? opens(stored, seen.content ?? null)
    : isSame(stored[field], seen[field] ?? null);

/** Someone else changed these since the author saw them, so nothing was saved. */
export interface ChangedMeanwhile {
  status: 'changed_meanwhile';
  fields: ComparedField[];
}

/**
 * Refuses a change to fields that someone else changed since they were seen. One that has the new
 * value already is not among them: the same save may have been made before, and its answer lost.
 */
export function changedMeanwhile(
  stored: CourseRow,
  changes: CourseSeen,
  was: CourseSeen,
): ChangedMeanwhile | null {
  const mine = withFileOf(changes, was);
  const fields = ([...TEXTS, 'content'] as const).filter((field) => {
    const isCompared = changes[field] !== undefined && was[field] !== undefined;
    return isCompared && !isIn(stored, field, was) && !isIn(stored, field, mine);
  });
  return fields.length > 0 ? { status: 'changed_meanwhile', fields } : null;
}

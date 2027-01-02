import { contentColumns, type CourseContentValues, type CourseRow } from './content-values.js';
import { written } from './opens-another.js';

const TEXTS = ['title', 'description', 'objectives', 'category', 'outlineLayout'] as const;
type TextField = (typeof TEXTS)[number];
export type ComparedField = TextField | 'content' | 'coverVersion';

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
  outlineLayout?: CourseRow['outlineLayout'];
}

/** What an author saw in a course before changing it. A field left out is not compared. */
export type CourseSeen = Partial<Pick<CourseRow, TextField>> & {
  /** Null: it opened nothing yet. */
  content?: ContentSeen | null;
  /** Which uploaded picture it had. Null: none. */
  coverVersion?: string | null;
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

/** Letter case tells no two categories apart. */
const isSameCategory = (one: string | null, other: string | null): boolean =>
  (one ?? '').toLowerCase() === (other ?? '').toLowerCase();

const isFile = ({ contentUrl }: ContentSeen): boolean => contentUrl === undefined;
const hasFile = ({ videoId }: CourseRow, seen: string | undefined): boolean =>
  seen === undefined ? videoId !== null : videoId === seen;

/** Whether it opens just that: an address belongs to its type, its length and how it is done. */
function opens(stored: CourseRow, content: ContentSeen | null): boolean {
  if (content === null) {
    return stored.kind === null;
  }
  const columns = Object.entries(contentColumns(content)).filter(([key]) => key !== 'ltiParams');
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

function isIn(stored: CourseRow, field: TextField | 'content', seen: CourseSeen): boolean {
  if (field === 'content') {
    return opens(stored, seen.content ?? null);
  }
  return field === 'category'
    ? isSameCategory(stored.category, seen.category ?? null)
    : isSame(stored[field], seen[field] ?? null);
}

type Changes = CourseSeen & Pick<CourseChanges, 'thumbnailUrl' | 'coverPhoto'>;

/** Another picture was chosen, and would delete an uploaded one that its author did not see. */
const hidesUnseen = (
  stored: CourseRow,
  { thumbnailUrl, coverPhoto }: Changes,
  { coverVersion }: CourseSeen,
): boolean =>
  Boolean(thumbnailUrl ?? coverPhoto) &&
  coverVersion !== undefined &&
  stored.coverVersion !== null &&
  stored.coverVersion !== coverVersion;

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
  changes: Changes,
  was: CourseSeen,
): ChangedMeanwhile | null {
  const mine = withFileOf(changes, was);
  const fields: ComparedField[] = ([...TEXTS, 'content'] as const).filter((field) => {
    const isCompared = changes[field] !== undefined && was[field] !== undefined;
    return isCompared && !isIn(stored, field, was) && !isIn(stored, field, mine);
  });
  if (hidesUnseen(stored, changes, was)) {
    fields.push('coverVersion');
  }
  return fields.length > 0 ? { status: 'changed_meanwhile', fields } : null;
}

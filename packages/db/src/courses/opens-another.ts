import { type Transaction } from '../audit.js';
import { endUploadsOf } from '../videos/end-uploads.js';
import { type CourseContentValues, type CourseRow } from './content-values.js';

const OPENED = [
  'kind',
  'contentUrl',
  'videoId',
  'ltiToolId',
  'ltiParams',
  'launchTargetId',
] as const;

type Opened = Pick<CourseRow, (typeof OPENED)[number]>;

/** An address the way it is written out for a save. A row can be older than that rule. */
export const written = (value: unknown): unknown =>
  typeof value === 'string' && URL.canParse(value) ? new URL(value).href : value;

// Every version of a package reads the same in the course, so one that is put in is always another.
const isPackage = ({ kind }: CourseContentValues): boolean => kind === 'scorm' || kind === 'cmi5';

/**
 * Whether what was stored as `content` made the course open something else. How it is done, how much
 * of it to watch and its length are no part of that.
 */
const opensAnother = (before: Opened, after: Opened, content: CourseContentValues): boolean =>
  isPackage(content) || OPENED.some((column) => written(before[column]) !== written(after[column]));

/**
 * After `content` was stored, by whoever holds the course: an upload that is not finished was for
 * what it opened before, and would take the place of what it opens now.
 */
export async function endUploadsFor(
  tx: Transaction,
  before: Opened,
  after: Opened & Pick<CourseRow, 'id'>,
  content: CourseContentValues | undefined,
): Promise<void> {
  if (content && opensAnother(before, after, content)) {
    await endUploadsOf(tx, after.id);
  }
}

import { type AuditActor, recordAudit, type Transaction } from '../audit.js';
import { COURSE_FIELDS, type CourseField } from '../audit-courses.js';
import { CONTENT_COLUMNS, type CourseRow } from './content-values.js';

const COLUMNS: Record<CourseField, readonly (keyof CourseRow)[]> = {
  title: ['title'],
  description: ['description'],
  objectives: ['objectives'],
  category: ['category'],
  // Its picture, wherever that comes from: an address, a photo of ours or an upload.
  thumbnailUrl: ['thumbnailUrl', 'coverPhoto', 'coverVersion'],
  content: CONTENT_COLUMNS,
  inOrder: ['inOrder'],
  outlineLayout: ['outlineLayout'],
};

// A list is read anew each time, so two of them are the same when their lines are.
const isSame = (before: CourseRow, after: CourseRow, column: keyof CourseRow): boolean =>
  column === 'objectives'
    ? JSON.stringify(before.objectives) === JSON.stringify(after.objectives)
    : before[column] === after[column];

/**
 * Keeps a record of the fields a save changed. One that leaves the course as it was has none.
 * Answers whether there was anything to record.
 */
export async function recordChange(
  tx: Transaction,
  actor: AuditActor,
  before: CourseRow,
  after: CourseRow,
): Promise<boolean> {
  const changed = COURSE_FIELDS.filter((field) =>
    COLUMNS[field].some((column) => !isSame(before, after, column)),
  );
  if (changed.length > 0) {
    const details = { changed };
    await recordAudit(tx, actor, { action: 'course.updated', targetId: after.id, details });
  }
  return changed.length > 0;
}

/** Keeps a record when the course, or this item of it, had an uploaded video, which is now let go. */
export async function recordDetached(
  tx: Transaction,
  actor: AuditActor,
  id: string,
  video: string | null,
  itemId?: string,
): Promise<void> {
  if (video !== null) {
    const details = { videoId: video, ...(itemId !== undefined && { itemId }) };
    await recordAudit(tx, actor, { action: 'course.video_detached', targetId: id, details });
  }
}

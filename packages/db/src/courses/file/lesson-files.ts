import { and, eq, inArray } from 'drizzle-orm';
import { type AuditActor, type Transaction } from '../../audit.js';
import { filesOfItem } from '../../lesson-files/of-item.js';
import { type LessonFileTypeName } from '../../lesson-files/upload.js';
import { lessonFiles } from '../../schema.js';
import { type CourseItemRow } from '../modules/values.js';

/** A PDF, Word file or slide deck that is in storage. */
export interface FileOfLesson {
  id: string;
  storageKey: string;
  fileName: string;
  byteSize: number;
  contentType: LessonFileTypeName;
}

/**
 * The files that these items are, in their order. One that several are is in it once. An item keeps
 * its file from the clean-up, so one that is not ready is a fault, and never left out in silence.
 */
export async function lessonFilesOf(
  tx: Transaction,
  organisationId: string,
  items: readonly Pick<CourseItemRow, 'fileId' | 'moreFileIds'>[],
): Promise<FileOfLesson[]> {
  const ids = [...new Set(items.flatMap(filesOfItem))];
  if (ids.length === 0) {
    return [];
  }
  const rows = await tx
    .select()
    .from(lessonFiles)
    .where(
      and(
        inArray(lessonFiles.id, ids),
        eq(lessonFiles.organisationId, organisationId),
        eq(lessonFiles.state, 'ready'),
      ),
    );
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.map((id) => {
    const row = byId.get(id);
    if (!row?.contentType) {
      throw new Error(`lesson file ${id} is not there`);
    }
    const { storageKey, fileName, byteSize, contentType } = row;
    return { id, storageKey, fileName, byteSize, contentType };
  });
}

/** Before the lessons, which name them. */
export async function addLessonFiles(
  tx: Transaction,
  { organisationId, type, id }: AuditActor,
  files: readonly FileOfLesson[],
): Promise<void> {
  if (files.length === 0) {
    return;
  }
  const uploadedBy = type === 'scim_token' ? null : id;
  const about = { organisationId, uploadedBy, state: 'ready', readyAt: new Date() } as const;
  await tx.insert(lessonFiles).values(files.map((file) => ({ ...file, ...about })));
}

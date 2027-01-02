import { and, asc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import { openOrganisation } from '../company-access.js';
import { opensLater } from '../courses/items/in-order.js';
import { isShown } from '../courses/items/shown.js';
import { holdCourse, mayStart, type LaunchRequest } from '../courses/launch.js';
import { rowsOf } from '../courses/raw.js';
import { lessonFiles } from '../schema.js';
import { type Database } from '../sign-in.js';
import { fileCanBeFound } from './findable.js';
import { type LessonFileRow } from './upload.js';

/** Ones that are there to use: not those that only a deleted course has. */
const readyIn = (organisationId: string, ids: readonly string[]) =>
  and(
    eq(lessonFiles.organisationId, organisationId),
    eq(lessonFiles.state, 'ready'),
    inArray(lessonFiles.id, [...ids]),
    fileCanBeFound,
  );

/**
 * Which of these are not files of the organisation that are there to use. The others are held to
 * the end of the transaction, so the sweep cannot take one before the item that names it is saved.
 * They are wanted again: once their last lesson lets go of them, their day starts anew. Held for the
 * change at once, as two saves that share a file first could not both go on to it.
 */
export async function holdLessonFiles(
  tx: Transaction,
  organisationId: string,
  fileIds: readonly string[],
): Promise<string[]> {
  const ids = [...new Set(fileIds)];
  if (ids.length === 0) {
    return [];
  }
  const held = await tx
    .select({ id: lessonFiles.id })
    .from(lessonFiles)
    .where(readyIn(organisationId, ids))
    .orderBy(asc(lessonFiles.id))
    .for('no key update');
  await tx
    .update(lessonFiles)
    .set({ unusedSince: null })
    .where(
      and(
        inArray(
          lessonFiles.id,
          held.map(({ id }) => id),
        ),
        isNotNull(lessonFiles.unusedSince),
      ),
    );
  const there = new Set(held.map(({ id }) => id));
  return ids.filter((id) => !there.has(id));
}

/** These files by id, for answers that say what an item holds. */
export async function lessonFilesById(
  db: Database,
  organisationId: string,
  ids: readonly string[],
): Promise<Map<string, LessonFileRow>> {
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await db.select().from(lessonFiles).where(readyIn(organisationId, ids));
  return new Map(rows.map((row) => [row.id, row]));
}

/** What it takes to send a file. */
export type StoredLessonFile = Pick<
  LessonFileRow,
  'id' | 'storageKey' | 'byteSize' | 'contentType' | 'fileName'
>;

export interface LessonFileRequest extends LaunchRequest {
  itemId: string;
  /** Which one, of a lesson with several. */
  fileId?: string;
}

/**
 * The file that was asked for, or the first one of an item that does not have it. Only for someone
 * who may open that item right now: the rule of a launch, also of a lesson with a date and in a
 * course that opens in order. It starts nothing. Undefined for every reason why not. The course is
 * held as for a launch, so no lesson is taken out or moved between the questions.
 */
export const lessonFileFor = (
  db: Database,
  request: LessonFileRequest,
): Promise<StoredLessonFile | undefined> =>
  db.transaction(async (tx) =>
    (await holdCourse(tx, request)) ? findFile(tx, request) : undefined,
  );

async function findFile(
  tx: Transaction,
  request: LessonFileRequest,
): Promise<StoredLessonFile | undefined> {
  type Found = StoredLessonFile & { byteSize: number | string; isInOrder: boolean };
  const [found] = await rowsOf<Found>(
    tx,
    sql`select f.id::text as "id", f.storage_key as "storageKey", f.byte_size::float8 as "byteSize",
          f.content_type as "contentType", f.file_name as "fileName", c.in_order as "isInOrder"
        from enrolments e
        join courses c on c.id = e.course_id
        join users u on u.id = e.user_id and u.organisation_id = e.organisation_id
        join course_items i on i.course_id = c.id and ${isShown()}
        join lesson_files f on f.id = any(array_append(i.more_file_ids, i.file_id))
          and f.organisation_id = e.organisation_id
        where ${mayStart(request)} and i.id = ${request.itemId} and f.state = 'ready'
          and ${openOrganisation(sql`e.organisation_id`)}
        order by f.id is not distinct from ${request.fileId ?? null}::uuid desc,
          f.id = i.file_id desc
        limit 1`,
  );
  if (!found) {
    return undefined;
  }
  const { isInOrder, ...file } = found;
  return (await opensLater(tx, request, isInOrder))
    ? undefined
    : { ...file, byteSize: Number(file.byteSize) };
}

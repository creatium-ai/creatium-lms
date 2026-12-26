import { and, eq, inArray, sql } from 'drizzle-orm';
import { openOrganisation } from '../company-access.js';
import { rowsOf } from '../courses/raw.js';
import { lessonFiles } from '../schema.js';
import { type Database } from '../sign-in.js';
import { AWAITED_SINCE, NAMED } from './in-use.js';

export interface LessonFileGarbage {
  id: string;
  organisationId: string;
  storageKey: string;
}

/**
 * Keeps since when nothing names a file, and forgets it once something does. Saving a lesson writes
 * nothing here: a file that a save holds just now is passed over until the next sweep.
 */
const noteUnused = (db: Database) =>
  db.execute(
    sql`update lesson_files set unused_since = case when unused_since is null then now() end
        where id in (
          select f.id from lesson_files f
          where f.state = 'ready' and ${openOrganisation(sql`f.organisation_id`)}
            and (f.unused_since is null) <> ${NAMED}
          for no key update skip locked)`,
  );

/**
 * Marks up to `limit` files that are not wanted and returns them: ones nothing named for a day,
 * uploads that never ended, and ones an earlier sweep marked but could not finish. An upload that
 * storage may still finish waits its day too, or its bytes could appear after the row is gone.
 *
 * Ones that failed before come last and in no order, so a few that storage never lets go of do not
 * keep the others waiting.
 *
 * In two steps. The rows are locked first, which waits for nobody: a file that is being saved to a
 * lesson is held by that save, and is passed over. Only then is it asked, by a statement that sees
 * every save that has ended, whether something names them. A save that comes later waits for this
 * to end, and finds the file gone.
 */
export async function claimLessonFileGarbage(
  db: Database,
  limit = 50,
): Promise<LessonFileGarbage[]> {
  await noteUnused(db);
  return db.transaction(async (tx) => {
    const locked = await rowsOf<{ id: string }>(
      tx,
      sql`select f.id::text as "id" from lesson_files f
          where ${openOrganisation(sql`f.organisation_id`)}
            and ((f.state = 'deleting' and (f.unused_since is null or f.unused_since < ${AWAITED_SINCE}))
              or (f.state = 'storing' and f.created_at < ${AWAITED_SINCE})
              or (f.state = 'ready' and f.unused_since < ${AWAITED_SINCE} and not ${NAMED}))
          order by f.state = 'deleting', case when f.state = 'deleting' then random() end,
            f.created_at
          limit ${limit}
          for update skip locked`,
    );
    if (locked.length === 0) {
      return [];
    }
    const ids = sql.join(
      locked.map(({ id }) => sql`${id}::uuid`),
      sql`, `,
    );
    return rowsOf<LessonFileGarbage>(
      tx,
      sql`update lesson_files f set state = 'deleting'
          where f.id in (${ids}) and not ${NAMED}
          returning f.id::text as "id", f.organisation_id::text as "organisationId",
            f.storage_key as "storageKey"`,
    );
  });
}

/** After storage has let go of their files. A row no longer marked is left alone. */
export async function forgetLessonFiles(db: Database, ids: readonly string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  await db
    .delete(lessonFiles)
    .where(
      and(
        inArray(lessonFiles.id, [...ids]),
        eq(lessonFiles.state, 'deleting'),
        openOrganisation(lessonFiles.organisationId),
      ),
    );
}

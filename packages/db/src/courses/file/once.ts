import { and, eq, inArray } from 'drizzle-orm';
import { type AuditActor } from '../../audit.js';
import { courses, packageLeftovers } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type CourseRow } from '../content-values.js';
import { sameId } from '../../same-id.js';

/**
 * The id that the course of one press has. The company and the person are part of it, so a key sent
 * by anybody else finds nothing.
 */
export const fromFileId = ({ organisationId, id }: AuditActor, key: string): string =>
  sameId('course-from-file', organisationId, id ?? '', key);

/**
 * Whether the course was made although its making failed: the answer of the database can be lost
 * after it saved everything. A try that is still being saved is waited for, as it holds the notes
 * of its files. `made_before`: another try with its id made it, so the files of this one are of no
 * use, and their notes are still there. A deleted course is found, too: it can come back.
 */
export const courseAfterFailure = (
  db: Database,
  organisationId: string,
  { id, storagePrefixes }: { id: string; storagePrefixes: readonly string[] },
): Promise<{ status: 'made' | 'made_before'; course: CourseRow } | undefined> =>
  db.transaction(async (tx) => {
    const notes = await tx
      .select({ storagePrefix: packageLeftovers.storagePrefix })
      .from(packageLeftovers)
      .where(inArray(packageLeftovers.storagePrefix, [...storagePrefixes]))
      .for('update');
    const [course] = await tx
      .select()
      .from(courses)
      .where(and(eq(courses.id, id), eq(courses.organisationId, organisationId)));
    return course && { status: notes.length > 0 ? 'made_before' : 'made', course };
  });

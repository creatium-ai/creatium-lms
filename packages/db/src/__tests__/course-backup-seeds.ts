import { randomUUID } from 'node:crypto';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';

type NewBackup = typeof schema.courseBackups.$inferInsert;
type Values = Partial<NewBackup> & Pick<NewBackup, 'organisationId'>;

/** The row of a file that is there, unless the values say otherwise. */
export function aCourseBackup({ organisationId, ...values }: Values): NewBackup & { id: string } {
  const { id = randomUUID() } = values;
  return {
    organisationId,
    courseId: randomUUID(),
    title: 'Fire safety',
    storageKey: `course-backups/${organisationId}/${id}`,
    byteSize: 1000,
    digest: 'a'.repeat(64),
    readyAt: new Date(),
    ...values,
    id,
  };
}

export async function seedCourseBackup(db: Database, values: Values): Promise<string> {
  const row = aCourseBackup(values);
  await db.insert(schema.courseBackups).values(row);
  return row.id;
}

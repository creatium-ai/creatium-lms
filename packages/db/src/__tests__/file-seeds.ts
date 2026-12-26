import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';

type NewFile = typeof schema.lessonFiles.$inferInsert;

/** An item that is an uploaded file. It needs the `fileId` of one, too. */
export const FILE_ITEM = {
  kind: 'file',
  title: 'Read this file',
  contentUrl: null,
  completionRule: 'on_confirm',
} as const;

/** Longer ago than a file waits for a lesson. */
export const DAYS_AGO = sql`now() - interval '25 hours'`;

/** The row of a PDF that is there to use, unless the values say otherwise. */
export async function seedLessonFile(
  db: Database,
  organisationId: string,
  values: Partial<NewFile> = {},
): Promise<string> {
  const id = randomUUID();
  await db.insert(schema.lessonFiles).values({
    id,
    organisationId,
    storageKey: `lesson-files/${organisationId}/${id}`,
    fileName: 'Safety rules.pdf',
    byteSize: 1000,
    state: 'ready',
    contentType: 'application/pdf',
    readyAt: new Date(),
    ...values,
  });
  return id;
}

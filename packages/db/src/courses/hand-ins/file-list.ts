import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import { handInFiles } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type HandInRow } from './rows.js';

type FileRow = typeof handInFiles.$inferSelect;

/** What is shown of a file. Its bytes are read only to send them. */
export type HandInFile = Pick<FileRow, 'id' | 'name' | 'contentType'> & { size: number };

/** A file as it is sent. */
export type HandInFileBytes = Pick<FileRow, 'name' | 'contentType' | 'bytes'>;

export type WithFiles<T> = T & { files: HandInFile[] };

export const fileSize = sql<number>`octet_length(${handInFiles.bytes})`.mapWith(Number);

/** These versions, each with its files, and the files that wait to be handed in at this attempt. */
export async function withFiles<T extends HandInRow>(
  db: Database,
  { organisationId, attemptId }: Pick<HandInRow, 'organisationId' | 'attemptId'>,
  versions: readonly T[],
): Promise<{ versions: WithFiles<T>[]; files: HandInFile[] }> {
  const { id, name, contentType, handInId, attemptId: at } = handInFiles;
  const attempts = [...new Set([attemptId, ...versions.map((version) => version.attemptId)])];
  const rows = await db
    .select({ id, name, contentType, handInId, at, size: fileSize })
    .from(handInFiles)
    .where(
      and(eq(handInFiles.organisationId, organisationId), inArray(handInFiles.attemptId, attempts)),
    )
    .orderBy(asc(handInFiles.createdAt), asc(id));
  const of = (version: string | null, attempt: string) =>
    rows
      .filter((row) => row.handInId === version && row.at === attempt)
      .map(({ handInId: _with, at: _at, ...file }) => file);
  return {
    versions: versions.map((each) => ({ ...each, files: of(each.id, each.attemptId) })),
    files: of(null, attemptId),
  };
}

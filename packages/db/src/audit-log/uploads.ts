import { and, eq, inArray } from 'drizzle-orm';
import type { lessonFiles, videos } from '../schema.js';
import { type Lookup } from './lookup.js';

/** Videos and lesson files go by the name of the file that was uploaded. */
export const uploadsOf =
  (table: typeof videos | typeof lessonFiles): Lookup =>
  async (tx, organisationId, ids) => {
    const { id, fileName, state, organisationId: owner } = table;
    const rows = await tx
      .select({ id, fileName, state })
      .from(table)
      .where(and(eq(owner, organisationId), inArray(id, ids)));
    return rows.map((row) => [
      row.id,
      { name: row.fileName, status: row.state === 'deleting' ? 'deleted' : 'active' },
    ]);
  };

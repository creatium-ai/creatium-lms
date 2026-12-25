import { latestOwnRecords, type Database, type LatestRecord } from '@open-lms/db';
import { RECORD_RULES, type ContextRecords, type RecordField } from './packet-rules.js';
import { LONGEST_LINK } from './packet-size.js';

// A coach reads the first five of each kind, and refuses a whole packet whose context is over
// 4 KB. These leave room in it for the job role, the teams and the skills. `fitForCoach` measures
// the finished packet.
export const MOST_OF_A_KIND = 5;
export const TITLE_LENGTH = 120;
export const ROOM_FOR_TITLES = 2400;
// What is written around each title once it is packed.
const AROUND_TITLE = 12;

/** Gives the latest records of one field. */
export type FetchRecords = (field: RecordField) => Promise<LatestRecord[]>;

function shortened(title: string): string {
  const letters = Array.from(title);
  return letters.length > TITLE_LENGTH
    ? `${letters.slice(0, TITLE_LENGTH - 1).join('')}\u2026`
    : title;
}

const sizeOf = (title: string): number =>
  Buffer.byteLength(JSON.stringify(title), 'utf8') + AROUND_TITLE;

/** The latest of every field first, then the next of each, while there is room for the title. */
export function fitted(fetched: ReadonlyMap<RecordField, readonly LatestRecord[]>): ContextRecords {
  const chosen: ContextRecords = {};
  let room = ROOM_FOR_TITLES;
  for (let at = 0; at < MOST_OF_A_KIND; at += 1) {
    for (const [field, records] of fetched) {
      const record = records[at];
      const title = record && shortened(record.title);
      if (!title || sizeOf(title) > room) {
        continue;
      }
      room -= sizeOf(title);
      const { id, url } = record;
      (chosen[field] ??= []).push({
        id,
        title,
        ...(url && url.length <= LONGEST_LINK ? { url } : {}),
      });
    }
  }
  return chosen;
}

/** Reads one person's own records, in their own organisation. */
export const ownRecordsOf =
  (db: Database, { organisationId, userId }: { organisationId: string; userId: string }) =>
  async (field: RecordField): Promise<LatestRecord[]> => {
    const rule = RECORD_RULES.find((one) => one.field === field);
    return rule
      ? latestOwnRecords(db, { organisationId, userId, kind: rule.kind, limit: MOST_OF_A_KIND })
      : [];
  };

/** The records for the fields that may be sent. Nothing else is read. */
export async function recordsFor(
  fields: readonly RecordField[],
  fetchRecords: FetchRecords,
): Promise<ContextRecords> {
  const lists = await Promise.all(
    fields.map(async (field) => [field, await fetchRecords(field)] as const),
  );
  return fitted(new Map(lists));
}

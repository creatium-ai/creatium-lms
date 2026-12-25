import { sql, type SQL } from 'drizzle-orm';
import { type Database } from '../sign-in.js';
import { spentOnThis } from './played-file.js';
import { rowsOf } from './raw.js';

/** Parts of a video, each from and to in seconds, with no second in two of them. */
export interface SeenParts {
  stretches: [number, number][];
  /** How long they are together. */
  seconds: number;
}

/** Adds the parts a report tells of to those seen before, in a video of this length. */
export type AddSeen = (before: [number, number][], lengthSeconds: number) => SeenParts;

interface Before {
  stretches: [number, number][];
  lengthSeconds: number | null;
}

/**
 * What was seen of this attempt's video, with what the report adds. The caller holds the attempt,
 * so two reports at once follow one another. An attempt from before parts were kept counts as
 * seen from the start, for as long as this video was played.
 */
export async function seenWith(
  db: Database,
  { add, durationSeconds, from }: { add: AddSeen; durationSeconds: SQL; from: SQL },
): Promise<SeenParts | undefined> {
  const [before] = await rowsOf<Before>(
    db,
    sql`select coalesce(attempts.state->'seen',
                 jsonb_build_array(jsonb_build_array(0, ${spentOnThis(sql`attempts.time_spent_seconds`)}))) as "stretches",
               ${durationSeconds} as "lengthSeconds"
        ${from}`,
  );
  return before && add(before.stretches, before.lengthSeconds ?? 0);
}

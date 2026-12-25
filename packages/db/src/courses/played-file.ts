import { sql, type SQL } from 'drizzle-orm';

// The uploaded file an attempt plays, as its launch or the last address of its player left it.
const PLAYED = sql`attempts.state->>'videoId'`;

/**
 * What counts of `seconds`: nothing while the attempt plays a file its course no longer has. A
 * player that is open shows the old one until it asks for its next address.
 */
export const whilePlaying = (file: SQL, seconds: SQL): SQL => sql`(case
  when ${PLAYED} is not distinct from ${file} then ${seconds} else 0 end)`;

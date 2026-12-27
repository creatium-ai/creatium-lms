import { and, eq, or, sql } from 'drizzle-orm';
import { videos } from '../schema.js';

// On their own, for whoever ends uploads: a change of a course does, and an upload looks at courses.

export const OPEN_STATES = ['uploading', 'completing'] as const;
/** How long an upload waits for its next part before the sweep takes it away. */
export const UPLOAD_IDLE = sql`interval '24 hours'`;
/** How long completing may take. After it, the API that was at it is taken to have stopped. */
export const COMPLETING_LEASE = sql`interval '10 minutes'`;
// Completing starts the 24 hours again, so what is left of them says when it was claimed.
const COMPLETING_LAPSED = and(
  eq(videos.state, 'completing'),
  sql`${videos.expiresAt} < now() + ${UPLOAD_IDLE} - ${COMPLETING_LEASE}`,
);
/** Nobody is at work on it: it waits for parts, or whoever was completing it stopped. */
export const AT_REST = or(eq(videos.state, 'uploading'), COMPLETING_LAPSED);

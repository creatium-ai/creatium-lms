import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../audit.js';
import * as schema from '../schema.js';
import { type Database } from '../sign-in.js';

const { videoCaptions } = schema;

export interface CaptionsAsked {
  videoId: string;
  language: string;
  /** When the captions the sender saw were saved: null for none. Undefined: not said. */
  seen?: Date | null;
}

/** When the captions in each language of a video were last saved. */
export async function captionsSavedAt(
  db: Database | Transaction,
  videoId: string,
): Promise<Partial<Record<string, Date>>> {
  const { language, updatedAt } = videoCaptions;
  const rows = await db
    .select({ language, updatedAt })
    .from(videoCaptions)
    .where(eq(videoCaptions.videoId, videoId));
  return Object.fromEntries(rows.map((row) => [row.language, row.updatedAt]));
}

/**
 * Whether the captions are still what the sender saw. `done`: they are not, but already are what
 * is asked for (null to have none), as when a request comes again after its answer was lost. The
 * caller holds the video.
 */
export async function sinceSeen(
  tx: Transaction,
  { videoId, language, seen }: CaptionsAsked,
  wanted: string | null,
): Promise<'as_seen' | 'moved' | 'done'> {
  if (seen === undefined) {
    return 'as_seen';
  }
  const { vtt, updatedAt } = videoCaptions;
  const [now] = await tx
    .select({ vtt, updatedAt })
    .from(videoCaptions)
    .where(and(eq(videoCaptions.videoId, videoId), eq(videoCaptions.language, language)));
  if (now?.updatedAt.getTime() === seen?.getTime()) {
    return 'as_seen';
  }
  return (now?.vtt ?? null) === wanted ? 'done' : 'moved';
}

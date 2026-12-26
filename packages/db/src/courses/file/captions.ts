import { and, eq } from 'drizzle-orm';
import { videoCaptions } from '../../schema.js';
import { type Database } from '../../sign-in.js';
import { type VideoOf } from '../../videos/captions.js';

/** The captions of a video in one language, for the file of its course. */
export async function captionsIn(
  db: Database,
  { organisationId, videoId }: VideoOf,
  language: string,
): Promise<string | undefined> {
  const [found] = await db
    .select({ vtt: videoCaptions.vtt })
    .from(videoCaptions)
    .where(
      and(
        eq(videoCaptions.videoId, videoId),
        eq(videoCaptions.organisationId, organisationId),
        eq(videoCaptions.language, language),
      ),
    );
  return found?.vtt;
}

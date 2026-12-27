import { asc, inArray, sql } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import { videoCaptions, videos } from '../../schema.js';

export interface FileOfVideo {
  id: string;
  storageKey: string;
  fileName: string;
  byteSize: number;
  contentType: 'video/mp4' | 'video/webm';
  /** The languages of its captions, and the bytes of each. */
  captions: { language: string; bytes: number }[];
}

const bytes = sql<number>`octet_length(${videoCaptions.vtt})`.mapWith(Number);

async function captionsOf(tx: Transaction, ids: string[]) {
  const { videoId, language } = videoCaptions;
  return tx
    .select({ videoId, language, bytes })
    .from(videoCaptions)
    .where(inArray(videoId, ids))
    .orderBy(asc(language));
}

/** The uploaded videos that these play, in their order. One that several play is in it once. */
export async function videosOf(
  tx: Transaction,
  playing: readonly { videoId: string | null }[],
): Promise<FileOfVideo[]> {
  const ids = [...new Set(playing.flatMap(({ videoId }) => videoId ?? []))];
  if (ids.length === 0) {
    return [];
  }
  const rows = await tx.select().from(videos).where(inArray(videos.id, ids));
  const byId = new Map(rows.map((row) => [row.id, row]));
  const captions = await captionsOf(tx, ids);
  return ids.flatMap((id) => {
    const video = byId.get(id);
    if (!video?.contentType) {
      return [];
    }
    const { storageKey, fileName, byteSize, contentType } = video;
    const own = captions
      .filter(({ videoId }) => videoId === id)
      .map(({ language, bytes }) => ({ language, bytes }));
    return [{ id, storageKey, fileName, byteSize, contentType, captions: own }];
  });
}

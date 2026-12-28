import { and, eq } from 'drizzle-orm';
import { type Transaction } from '../../audit.js';
import * as schema from '../../schema.js';
import { videoFiles } from '../../videos/attach.js';
import { listCaptions } from '../../videos/captions.js';
import { type VideoRow } from '../../videos/uploads.js';
import { type CourseToPreview, previewItem } from './course.js';

const { videoCaptions } = schema;

export interface VideoToPreview extends CourseToPreview {
  itemId: string;
}

/** The uploaded file a lesson plays, and the languages it has captions in. */
export interface PreviewVideo {
  file: VideoRow;
  captions: string[];
}

export async function previewVideo(
  tx: Transaction,
  asked: VideoToPreview,
): Promise<PreviewVideo | undefined> {
  const { organisationId } = asked;
  const found = await previewItem(tx, asked);
  // A lesson in a module has no file of its own yet.
  const videoId = found.status === 'found' && found.item === null ? found.course.videoId : null;
  const file = videoId && (await videoFiles(tx, organisationId, [videoId])).get(videoId);
  if (!file || file.state !== 'ready') {
    return undefined;
  }
  return { file, captions: (await listCaptions(tx, { organisationId, videoId: file.id })) ?? [] };
}

/** The captions of that file in one language. */
export async function previewCaptions(
  tx: Transaction,
  { language, ...asked }: VideoToPreview & { language: string },
): Promise<string | undefined> {
  const video = await previewVideo(tx, asked);
  if (!video) {
    return undefined;
  }
  const isIt = and(eq(videoCaptions.videoId, video.file.id), eq(videoCaptions.language, language));
  const [found] = await tx.select({ vtt: videoCaptions.vtt }).from(videoCaptions).where(isIt);
  return found?.vtt;
}

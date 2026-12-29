import { type Database, readOnly, type UploadLimits } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { registerPreviewVideoRoutes } from '../routes/course-preview-video.js';
import { registerLessonFileRoutes, type LessonFileOptions } from '../routes/lesson-files.js';
import { registerPlaybackRoutes } from '../routes/playback.js';
import { registerVideoCaptionRoutes } from '../routes/video-captions.js';
import { registerVideoUploadRoutes } from '../routes/video-uploads.js';
import { storageUnavailable } from './storage-errors.js';
import { type MediaStore } from '../storage/media-store.js';
import { videoLimits as limitsFromEnv } from './settings.js';

export type { LessonFileOptions };

interface VideoOptions {
  media?: MediaStore;
  videoLimits?: UploadLimits;
}

/** Uploading a video and playing it. Without a store both answer `storage_unavailable`. */
function registerVideoRoutes(
  api: Api,
  db: () => Database,
  { media, videoLimits }: VideoOptions,
): void {
  const store = () => {
    if (!media) {
      throw storageUnavailable();
    }
    return media;
  };
  const video = { db, store, limits: videoLimits ?? limitsFromEnv() };
  registerVideoUploadRoutes(api, video);
  registerPlaybackRoutes(api, video);
  registerVideoCaptionRoutes(api, db);
  registerPreviewVideoRoutes(api, { read: readOnly(db), store });
}

/** Everything an author uploads for a lesson: videos, and PDFs, Word files and slide decks. */
export function registerUploadRoutes(
  api: Api,
  db: () => Database,
  options: VideoOptions & LessonFileOptions,
): void {
  registerVideoRoutes(api, db, options);
  registerLessonFileRoutes(api, db, options);
}

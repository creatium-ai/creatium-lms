import { type Database, readOnly, type UploadLimits } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { registerPreviewVideoRoutes } from '../routes/course-preview-video.js';
import { registerPlaybackRoutes } from '../routes/playback.js';
import { registerVideoCaptionRoutes } from '../routes/video-captions.js';
import { registerVideoUploadRoutes } from '../routes/video-uploads.js';
import { storageUnavailable } from './storage-errors.js';
import { type MediaStore } from '../storage/media-store.js';
import { videoLimits as limitsFromEnv } from './settings.js';

interface VideoOptions {
  media?: MediaStore;
  videoLimits?: UploadLimits;
}

/** Uploading a video and playing it. Without a store both answer `storage_unavailable`. */
export function registerVideoRoutes(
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

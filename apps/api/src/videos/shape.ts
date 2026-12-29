import { type VideoFile } from '@open-lms/contracts';
import { type VideoRow } from '@open-lms/db';

// Only a ready file is ever a course's, and a ready row has all of these.
export const toVideoFile = (video: VideoRow): VideoFile => ({
  videoId: video.id,
  fileName: video.fileName,
  byteSize: video.byteSize,
  contentType: video.contentType as VideoFile['contentType'],
  durationSeconds: video.durationSeconds as number,
  uploadedAt: (video.readyAt as Date).toISOString(),
});

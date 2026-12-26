import type { VideoFile } from '@open-lms/contracts';

/** An uploaded file: a real one minute WebM, whatever its id. */
export const uploadedFile = (videoId: string): VideoFile => ({
  videoId,
  fileName: 'using-a-ladder.webm',
  byteSize: 4940,
  contentType: 'video/webm',
  durationSeconds: 60,
  uploadedAt: '2026-12-01T09:00:00.000Z',
});

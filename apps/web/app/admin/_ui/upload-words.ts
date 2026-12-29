import { VIDEO_DID } from './video-words';

/** What was done to an uploaded file, of a lesson or a video. */
export const UPLOAD_DID: Readonly<Record<string, string>> = {
  ...VIDEO_DID,
  'lesson_file.uploaded': 'uploaded',
  'lesson_file.refused': 'could not upload',
};

/** After these there is no file, which the words say already. */
export const UPLOAD_ENDS = [
  'lesson_file.refused',
  'video_upload.cancelled',
  'video_upload.refused',
] as const;
